import { BadRequestException, Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlertReactionService } from '../alert-reaction/alert-reaction.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { AlertState } from '../spacecraft/entities/spacecraft.entity';
import { MOVEMENT_REACTIONS, type MovementReaction, type MovementReactionContext, type MovementReactionOutcome } from '../spacecraft/movement-reaction.port';
import { SpacecraftDestructionService } from '../spacecraft/spacecraft-destruction.service';
import { Layer } from '../starmap/entities/layer.entity';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere, returnedRows } from './hutten-daily-cleanup';
import { enemySideOf } from './hutten-daily-enemy';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { eligibleLocationsSql, sectorBounds } from './hutten-daily-salvage.service';
import { rollInt } from './hutten-daily.logic';
import { HUTTEN_DAILY_POOL, HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

/**
 * Szenario "Sabotage im Fraktionsraum" (Auftrag 07): Im Gegnerraum steht ein Korvetten-Scout (nur für den Spieler
 * sichtbar) mit 3 bis 5 Schutzjägern (für alle sichtbar), alle auf Alarmstufe Rot. Wird der Scout zerstört, bleibt ein
 * privates Wrack mit 1× Datenspeicher und den üblichen Modul-Teilen. Sobald der Spieler danach ein Feld weit geflogen ist,
 * kommen 2 bis 4 Verstärkungsjäger, greifen sofort an und verfolgen ihn Feld für Feld (die Alarmreaktion lässt sie
 * angreifen). Wer den Datenspeicher birgt, löst den Deal am Roost aus. Schutzjäger und Verstärkung zusammen bleiben unter 10.
 */
@Injectable()
export class HuttenDailySabotageService implements HuttenScenarioPort, MovementReaction, OnModuleInit {
  private readonly logger = new Logger(HuttenDailySabotageService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly npcFleet: NpcFleetService,
    private readonly roostDeal: HuttenDailyRoostDealService,
    private readonly alertReaction: AlertReactionService,
    private readonly destruction: SpacecraftDestructionService,
    @Inject(MOVEMENT_REACTIONS) private readonly reactions: MovementReaction[],
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
    this.destruction.registerPrivateShipDestroyedListener((info) => this.onScoutDestroyed(info.shipId, info.privateToUserId));
  }

  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'sabotage') return {};
    const sector = assignment.params.sector;
    if (!sector) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    const layer = await this.dataSource.getRepository(Layer).findOneBy({ id: sector.layerId });
    if (!layer) throw new BadRequestException('Die Ebene des Auftrags existiert nicht mehr');
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [assignment.userId]);
    const enemy = enemySideOf(users[0]?.faction);
    const b = sectorBounds(layer, sector.sectorX, sector.sectorY);
    const rows: Array<{ locationId: number }> = await this.dataSource.query(eligibleLocationsSql(true), [b.layerId, b.minX, b.maxX, b.minY, b.maxY, enemy.zone]);
    if (rows.length === 0) throw new BadRequestException('Im Sektor ist kein Platz für den Aufklärer');
    const locationId = rows[Math.min(rows.length - 1, Math.floor(this.random() * rows.length))].locationId;
    const commodityId = HUTTEN_GOOD_COMMODITY_IDS[scenario.good];
    const created: number[] = [];
    try {
      const scout = await this.npcFleet.spawnPrivateShip({
        owner: enemy.owner,
        hullKey: enemy.scoutHullKey,
        name: 'Aufklärer',
        locationId,
        visibleTo: assignment.userId,
        cargo: [{ commodityId, amount: 1 }],
        alert: AlertState.RED,
      });
      created.push(scout.id);
      const guards = rollInt(scenario.escortFighters.min, scenario.escortFighters.max, this.random);
      const guardIds: number[] = [];
      for (let i = 0; i < guards; i += 1) {
        const guard = await this.npcFleet.spawnPrivateShip({
          owner: enemy.owner,
          hullKey: enemy.fighterHullKey,
          name: 'Schutzjäger',
          locationId,
          visibleTo: null,
          alert: AlertState.RED,
        });
        guardIds.push(guard.id);
        created.push(guard.id);
      }
      return {
        sabotage: {
          scoutId: scout.id,
          locationId,
          commodityId,
          escortShipIds: guardIds,
          scoutDestroyed: false,
          destroyedLocationId: null,
          reinforcements: { size: rollInt(scenario.reinforcements.min, scenario.reinforcements.max, this.random), spawned: false, shipIds: [], followShipId: null },
          recovered: false,
          dealId: null,
        },
      };
    } catch (error) {
      for (const id of created.slice(1)) await this.npcFleet.removePublicNpcShip(id, enemy.owner);
      if (created[0] != null) await this.npcFleet.removePrivateShip(created[0], assignment.userId);
      throw error;
    }
  }

  /** Der Aufklärer wurde zerstört: das Wrack (privat) liegt auf dem Feld, die Verstärkung wird scharf. */
  async onScoutDestroyed(shipId: number, privateToUserId: number | null): Promise<void> {
    if (privateToUserId == null) return;
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND (params->'sabotage'->>'scoutId')::int = $2
         AND (params->'sabotage'->>'scoutDestroyed') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [privateToUserId, shipId],
    );
    if (!rows[0]) return;
    const wreck: Array<{ locationId: number }> = await this.dataSource.query(
      `SELECT "locationId" FROM spacecraft_wrecks WHERE "ownerUserId" = $1 ORDER BY id DESC LIMIT 1`,
      [privateToUserId],
    );
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const sabotage = assignment.params.sabotage!;
    assignment.params = { ...assignment.params, sabotage: { ...sabotage, scoutDestroyed: true, destroyedLocationId: wreck[0]?.locationId ?? sabotage.locationId } };
    await repo.save(assignment);
  }

  async afterTransition(context: MovementReactionContext): Promise<MovementReactionOutcome | void> {
    let outcome: MovementReactionOutcome | undefined;
    for (const participant of context.participants) {
      try {
        const result = await this.reinforce(participant.userId, participant.id, participant.locationId, context);
        if (result) outcome = result;
      } catch (error) {
        this.logger.error(`Verstärkung fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
      }
    }
    return outcome;
  }

  private async reinforce(userId: number, shipId: number, locationId: number, context: MovementReactionContext): Promise<MovementReactionOutcome | undefined> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND (params->'sabotage'->>'scoutDestroyed') = 'true'
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return undefined;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const sabotage = assignment.params.sabotage!;
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [userId]);
    const enemy = enemySideOf(users[0]?.faction);

    if (!sabotage.reinforcements.spawned) {
      // Erst ein Feld weit weg vom Wrack.
      if (locationId === sabotage.destroyedLocationId) return undefined;
      const claimed = returnedRows(
        await repo.query(
          `UPDATE hutten_daily_assignments SET params = jsonb_set(params, '{sabotage,reinforcements,spawned}', 'true'::jsonb)
           WHERE id = $1 AND (params->'sabotage'->'reinforcements'->>'spawned') = 'false' RETURNING id`,
          [assignment.id],
        ),
      );
      if (claimed.length === 0) return undefined;
      const created: number[] = [];
      for (let i = 0; i < sabotage.reinforcements.size; i += 1) {
        const ship = await this.npcFleet.spawnPrivateShip({
          owner: enemy.owner,
          hullKey: enemy.fighterHullKey,
          name: 'Verstärkungsjäger',
          locationId,
          visibleTo: null,
          alert: AlertState.RED,
        });
        created.push(ship.id);
      }
      const fresh = await repo.findOneByOrFail({ id: assignment.id });
      const s = fresh.params.sabotage!;
      fresh.params = { ...fresh.params, sabotage: { ...s, reinforcements: { ...s.reinforcements, spawned: true, shipIds: created, followShipId: shipId } } };
      await repo.save(fresh);
      return (await this.alertReaction.afterTransition(context)) ?? undefined;
    }
    // Die Verstärkung verfolgt das Schiff, das sie ausgelöst hat, und greift auf jedem neuen Feld an.
    if (sabotage.reinforcements.followShipId !== shipId || sabotage.reinforcements.shipIds.length === 0) return undefined;
    const alive: Array<{ id: number }> = await this.dataSource.query(`SELECT id FROM spacecraft WHERE id = ANY($1::int[])`, [sabotage.reinforcements.shipIds]);
    if (alive.length === 0) return undefined;
    await this.dataSource.query(`UPDATE spacecraft SET "locationId" = $2 WHERE id = ANY($1::int[])`, [alive.map((row) => row.id), locationId]);
    return (await this.alertReaction.afterTransition(context)) ?? undefined;
  }

  /** Der Datenspeicher wurde aus dem Wrack des Aufklärers geborgen: der Deal am Roost entsteht. */
  async onRecovered(info: { userId: number; wreckId: number; commodityId: number; amount: number }): Promise<void> {
    if (info.commodityId !== HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA) return;
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'sabotage' IS NOT NULL
         AND (params->'sabotage'->>'scoutDestroyed') = 'true' AND (params->'sabotage'->>'recovered') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [info.userId],
    );
    if (!rows[0]) return;
    const claimed = returnedRows(
      await repo.query(
        `UPDATE hutten_daily_assignments SET params = jsonb_set(params, '{sabotage,recovered}', 'true'::jsonb)
         WHERE id = $1 AND (params->'sabotage'->>'recovered') = 'false' RETURNING id`,
        [rows[0].id],
      ),
    );
    if (claimed.length === 0) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const dealId = await this.roostDeal.open(assignment, mission, assignment.params.sabotage!.commodityId);
    const fresh = await repo.findOneByOrFail({ id: assignment.id });
    fresh.params = { ...fresh.params, sabotage: { ...fresh.params.sabotage!, dealId } };
    await repo.save(fresh);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const sabotage = assignment.params.sabotage;
    if (!sabotage) return;
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [assignment.userId]);
    const enemy = enemySideOf(users[0]?.faction);
    await this.npcFleet.removePrivateShip(sabotage.scoutId, assignment.userId);
    for (const id of [...sabotage.escortShipIds, ...sabotage.reinforcements.shipIds]) await this.npcFleet.removePublicNpcShip(id, enemy.owner);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM spacecraft_wrecks WHERE "ownerUserId" = $1`, [assignment.userId]);
      if (sabotage.dealId != null)
        await manager.query(`DELETE FROM trade_deals WHERE id = $1 AND "forUserId" = $2`, [sabotage.dealId, assignment.userId]);
      await deleteWareEverywhere(manager, assignment.userId, sabotage.commodityId);
    });
    this.logger.log(`Sabotage von Spieler ${assignment.userId} aufgeräumt`);
  }
}
