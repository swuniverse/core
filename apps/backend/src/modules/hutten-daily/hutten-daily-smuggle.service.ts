import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlertReactionService } from '../alert-reaction/alert-reaction.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { AlertState } from '../spacecraft/entities/spacecraft.entity';
import { MOVEMENT_REACTIONS, type MovementReaction, type MovementReactionContext, type MovementReactionOutcome } from '../spacecraft/movement-reaction.port';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { enemySideOf } from './hutten-daily-enemy';
import { returnedRows } from './hutten-daily-cleanup';
import { eligibleLocationsSql, sectorBounds } from './hutten-daily-salvage.service';
import { planChaserWaves, rollInt } from './hutten-daily.logic';
import { HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';

/**
 * Spice-Schmuggel, Teil Gegnerraum und Verfolger (Auftrag 05): Der Treffpunkt liegt im Raum des Gegners. Sobald das
 * Schiff mit der Ware ein Feld weit geflogen ist, tauchen auf den nächsten Feldern in Wellen gegnerische Jäger
 * (frische Instanzen des Fraktions-NPC, für alle sichtbar) auf und greifen sofort an. Sie bleiben bis zur nächsten
 * Ziehung und werden dann entfernt.
 */
@Injectable()
export class HuttenDailySmuggleService implements MovementReaction, OnModuleInit {
  private readonly logger = new Logger(HuttenDailySmuggleService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly npcFleet: NpcFleetService,
    private readonly alertReaction: AlertReactionService,
    @Inject(MOVEMENT_REACTIONS) private readonly reactions: MovementReaction[],
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
  }

  /** Ein Sektor im Gegnerraum des Spielers, in dem noch Platz für das Treffen ist. */
  async pickSector(userId: number, mission: HuttenMissionDef): Promise<HuttenAssignmentParams['sector'] | null> {
    if (mission.scenario.type !== 'smuggle' && mission.scenario.type !== 'sabotage') return null;
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [userId]);
    const { zone } = enemySideOf(users[0]?.faction);
    const sectors: Array<{ layerId: number; sx: number; sy: number; width: number; height: number; sectorSize: number }> =
      await this.dataSource.query(
        `SELECT g."layerId" AS "layerId", FLOOR((g.cx - 1) / l."sectorSize")::int AS sx, FLOOR((g.cy - 1) / l."sectorSize")::int AS sy,
                l.width, l.height, l."sectorSize"
         FROM galaxy_fields g JOIN layers l ON l.id = g."layerId"
         WHERE l."isHidden" = false AND l."isNoobzone" = false AND g."factionZone" = $1
         GROUP BY g."layerId", sx, sy, l.width, l.height, l."sectorSize"`,
        [zone],
      );
    const shuffled = [...sectors].sort(() => this.random() - 0.5);
    for (const candidate of shuffled) {
      const b = sectorBounds({ id: candidate.layerId, width: candidate.width, height: candidate.height, sectorSize: candidate.sectorSize }, candidate.sx, candidate.sy);
      const rows: unknown[] = await this.dataSource.query(eligibleLocationsSql(true), [b.layerId, b.minX, b.maxX, b.minY, b.maxY, zone]);
      if (rows.length === 0) continue;
      const columns = Math.max(1, Math.ceil(candidate.width / candidate.sectorSize));
      return { layerId: candidate.layerId, sectorX: candidate.sx, sectorY: candidate.sy, number: candidate.sy * columns + candidate.sx + 1 };
    }
    return null;
  }

  /** Die Verfolger-Planung: Gesamtzahl 3 bis 10 in Wellen (höchstens `maxConcurrent` gleichzeitig). */
  start(_assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Partial<HuttenAssignmentParams> {
    const scenario = mission.scenario;
    if (scenario.type !== 'smuggle') return {};
    const total = rollInt(scenario.chasers.min, scenario.chasers.max, this.random);
    return { chase: { plan: planChaserWaves(total, scenario.chasers.maxConcurrent, this.random), spawned: 0, shipIds: [] } };
  }

  async afterTransition(context: MovementReactionContext): Promise<MovementReactionOutcome | void> {
    let outcome: MovementReactionOutcome | undefined;
    for (const participant of context.participants) {
      try {
        const result = await this.spawnWave(participant.userId, participant.id, participant.locationId, context);
        if (result) outcome = result;
      } catch (error) {
        this.logger.error(`Jäger-Welle fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
      }
    }
    return outcome;
  }

  private async spawnWave(
    userId: number,
    shipId: number,
    locationId: number,
    context: MovementReactionContext,
  ): Promise<MovementReactionOutcome | undefined> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'chase' IS NOT NULL
         AND (params->'courier'->>'handedOver') = 'true'
         AND (params->'chase'->>'spawned')::int < jsonb_array_length(params->'chase'->'plan')
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return undefined;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const courier = assignment.params.courier!;
    const chase = assignment.params.chase!;
    // Erst ein Feld weit weg vom Treffpunkt, und nur mit der Ware im Laderaum.
    if (locationId === courier.locationId) return undefined;
    const cargo: Array<{ amount: number }> = await this.dataSource.query(
      `SELECT amount FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2`,
      [shipId, courier.commodityId],
    );
    if (!cargo[0] || cargo[0].amount < 1) return undefined;
    // Jede Welle nur einmal: der erste Zugriff beansprucht sie.
    const claimed = returnedRows(
      await repo.query(
        `UPDATE hutten_daily_assignments
         SET params = jsonb_set(params, '{chase,spawned}', to_jsonb((params->'chase'->>'spawned')::int + 1))
         WHERE id = $1 AND (params->'chase'->>'spawned')::int = $2 RETURNING id`,
        [assignment.id, chase.spawned],
      ),
    );
    if (claimed.length === 0) return undefined;
    const size = chase.plan[chase.spawned];
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [userId]);
    const enemy = enemySideOf(users[0]?.faction);
    const created: number[] = [];
    for (let i = 0; i < size; i += 1) {
      const ship = await this.npcFleet.spawnPrivateShip({
        owner: enemy.owner,
        hullKey: enemy.fighterHullKey,
        name: 'Jäger der Gegenseite',
        locationId,
        visibleTo: null,
        alert: AlertState.RED,
      });
      created.push(ship.id);
    }
    const fresh = await repo.findOneByOrFail({ id: assignment.id });
    const freshChase = fresh.params.chase!;
    fresh.params = { ...fresh.params, chase: { ...freshChase, shipIds: [...freshChase.shipIds, ...created], targetShipId: shipId } };
    await repo.save(fresh);
    // Die Jäger greifen sofort an: dieselbe Alarmreaktion wie bei der Ankunft auf einem Feld mit gegnerischen Schiffen.
    const outcome = await this.alertReaction.afterTransition(context);
    return outcome ?? undefined;
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const chase = assignment.params.chase;
    if (!chase) return;
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [assignment.userId]);
    const enemy = enemySideOf(users[0]?.faction);
    for (const shipId of chase.shipIds) await this.npcFleet.removePublicNpcShip(shipId, enemy.owner);
    this.logger.log(`Verfolger von Spieler ${assignment.userId} aufgeräumt`);
  }

  /** Ziel-Ware der Verfolgung: die Spice-Lieferung. */
  static readonly COMMODITY_ID = HUTTEN_GOOD_COMMODITY_IDS.ZEIT_SPICE;
}
