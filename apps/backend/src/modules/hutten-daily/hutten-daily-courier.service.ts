import { BadRequestException, Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { NpcKey } from '../auth/npc-account.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { OrderBroadcastService } from '../order-broadcast/order-broadcast.service';
import { Layer } from '../starmap/entities/layer.entity';
import { MOVEMENT_REACTIONS, type MovementReaction, type MovementReactionContext } from '../spacecraft/movement-reaction.port';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere, returnedRows } from './hutten-daily-cleanup';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { HuttenDailySmuggleService } from './hutten-daily-smuggle.service';
import { enemySideOf } from './hutten-daily-enemy';
import { PIRATE_HULL_KEY, PIRATE_PLAN_HULL_KEY } from './hutten-daily-hunt.service';
import { ELIGIBLE_LOCATIONS_SQL, eligibleLocationsSql, sectorBounds } from './hutten-daily-salvage.service';
import { HUTTEN_DAILY_POOL, HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

/** Klasse des Kurierschiffs: YT-1300 Falcon Leichtfrachter. */
export const COURIER_HULL_KEY = 'NEUTRAL_FREIGHTER_YT1300';
export const COURIER_SHIP_NAME = 'Kurierschiff';

/**
 * Szenario "Der Datenkurier": Beim Annehmen erscheint im Sektor ein neutrales Kurierschiff (Alarmstufe Grün,
 * nur für den Spieler sichtbar). Es trägt 1× Datenspeicher und übergibt ihn, sobald ein Schiff des Spielers
 * dessen Feld erreicht. Wird der Kurier zerstört, bleibt ein privates Wrack mit der Ware; wer sie birgt,
 * löst ebenfalls den Deal am Roost aus.
 */
@Injectable()
export class HuttenDailyCourierService implements HuttenScenarioPort, MovementReaction, OnModuleInit {
  private readonly logger = new Logger(HuttenDailyCourierService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly npcFleet: NpcFleetService,
    private readonly roostDeal: HuttenDailyRoostDealService,
    private readonly smuggle: HuttenDailySmuggleService,
    private readonly orders: OrderBroadcastService,
    @Inject(MOVEMENT_REACTIONS) private readonly reactions: MovementReaction[],
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
  }

  /**
   * Der Kontakt im Sektor: beim Datenkurier ein YT-1300, beim Spice-Schmuggel eine K-52 des Hutten im Raum des
   * Gegners (Zonenfilter). Beide tragen die Ware und übergeben sie bei Ankunft.
   */
  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'courier' && scenario.type !== 'smuggle') return {};
    const sector = assignment.params.sector;
    if (!sector) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    const layer = await this.dataSource.getRepository(Layer).findOneBy({ id: sector.layerId });
    if (!layer) throw new BadRequestException('Die Ebene des Auftrags existiert nicht mehr');
    const b = sectorBounds(layer, sector.sectorX, sector.sectorY);
    let rows: Array<{ locationId: number }>;
    if (scenario.type === 'smuggle') {
      const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [assignment.userId]);
      rows = await this.dataSource.query(eligibleLocationsSql(true), [b.layerId, b.minX, b.maxX, b.minY, b.maxY, enemySideOf(users[0]?.faction).zone]);
    } else {
      rows = await this.dataSource.query(ELIGIBLE_LOCATIONS_SQL, [b.layerId, b.minX, b.maxX, b.minY, b.maxY]);
    }
    if (rows.length === 0) throw new BadRequestException('Im Sektor ist kein Platz für das Kurierschiff');
    const locationId = rows[Math.min(rows.length - 1, Math.floor(this.random() * rows.length))].locationId;
    const good = scenario.type === 'courier' ? scenario.good : scenario.handovers[0].give;
    const commodityId = HUTTEN_GOOD_COMMODITY_IDS[good];
    const ship = await this.npcFleet.spawnPrivateShip(
      scenario.type === 'courier'
        ? {
            owner: NpcKey.HUTT_CARTEL,
            hullKey: COURIER_HULL_KEY,
            name: COURIER_SHIP_NAME,
            locationId,
            visibleTo: assignment.userId,
            cargo: [{ commodityId, amount: 1 }],
          }
        : {
            owner: NpcKey.HUTT_CARTEL,
            hullKey: PIRATE_HULL_KEY,
            planHullKey: PIRATE_PLAN_HULL_KEY,
            name: 'Schmugglerschiff',
            locationId,
            visibleTo: assignment.userId,
            cargo: [{ commodityId, amount: 1 }],
          },
    );
    return { courier: { shipId: ship.id, locationId, commodityId, handedOver: false, dealId: null } };
  }

  /** Ein Schiff des Spielers hat ein Feld erreicht: liegt dort der Kurier, übergibt er die Ware. */
  async afterTransition(context: MovementReactionContext): Promise<void> {
    for (const participant of context.participants) {
      try {
        await this.tryHandover(participant.userId, participant.id);
        await this.trySwap(participant.userId, participant.id);
      } catch (error) {
        this.logger.error(`Übergabe des Kuriers fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
      }
    }
  }

  private async tryHandover(userId: number, shipId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'courier' IS NOT NULL
         AND (params->'courier'->>'handedOver') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const courier = assignment.params.courier!;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const handed = await this.dataSource.transaction(async (manager) => {
      const same: unknown[] = await manager.query(
        `SELECT 1 FROM spacecraft c JOIN spacecraft p ON p."locationId" = c."locationId"
         WHERE c.id = $1 AND p.id = $2 AND p."userId" = $3`,
        [courier.shipId, shipId, userId],
      );
      if (same.length === 0) return false;
      const cargo: Array<{ amount: number }> = await manager.query(
        `SELECT amount FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2 FOR UPDATE`,
        [courier.shipId, courier.commodityId],
      );
      if (!cargo[0] || cargo[0].amount < 1) return false;
      const space: Array<{ free: number }> = await manager.query(
        `SELECT "cargoMax" - "cargoUsed" AS free FROM spacecraft WHERE id = $1 FOR UPDATE`,
        [shipId],
      );
      if (!space[0] || space[0].free < 1) return false; // kein Laderaum: die Ware bleibt beim Kurier
      // Nur einmal pro Auftrag: wer die Übergabe zuerst beansprucht, bekommt die Ware (auch bei gleichzeitigen Ankünften).
      if (!(await this.claimHandover(manager, assignment.id))) return false;
      await manager.query(`UPDATE cargo_items SET amount = amount - 1 WHERE "spacecraftId" = $1 AND "commodityId" = $2`, [
        courier.shipId, courier.commodityId,
      ]);
      await manager.query(`DELETE FROM cargo_items WHERE "spacecraftId" = $1 AND amount <= 0`, [courier.shipId]);
      await manager.query(`UPDATE spacecraft SET "cargoUsed" = GREATEST(0, "cargoUsed" - 1) WHERE id = $1`, [courier.shipId]);
      const existing: Array<{ id: number }> = await manager.query(
        `SELECT id FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2`,
        [shipId, courier.commodityId],
      );
      if (existing[0]) await manager.query(`UPDATE cargo_items SET amount = amount + 1 WHERE id = $1`, [existing[0].id]);
      else await manager.query(`INSERT INTO cargo_items ("spacecraftId", "commodityId", amount) VALUES ($1, $2, 1)`, [shipId, courier.commodityId]);
      await manager.query(`UPDATE spacecraft SET "cargoUsed" = "cargoUsed" + 1 WHERE id = $1`, [shipId]);
      return true;
    });
    if (!handed) return;
    if (mission.scenario.type === 'smuggle' && mission.scenario.handovers.length > 1) {
      // Zweistufiger Schmuggel: erst kommt Teil 2, der Deal am Roost erst nach dem Tausch.
      await this.startLeg2(assignment.id, mission, userId);
    } else {
      await this.markHandedOver(assignment.id, mission);
    }
    // Der Kurier hat seine Aufgabe erfüllt und fliegt weiter: er bleibt nicht stehen und gibt nichts ein zweites Mal ab.
    await this.npcFleet.removePrivateShip(courier.shipId, userId);
  }

  /**
   * Teil 2 des Schmuggels: ein zweites Schmugglerschiff mit dem guten Spice in einem anderen Sektor des Gegnerraums.
   * Der Hutten nennt den Sektor per Order 66.
   */
  private async startLeg2(assignmentId: number, mission: HuttenMissionDef, userId: number): Promise<void> {
    const scenario = mission.scenario;
    if (scenario.type !== 'smuggle') return;
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const assignment = await repo.findOneByOrFail({ id: assignmentId });
    const first = assignment.params.sector;
    const users: Array<{ faction: string | null }> = await this.dataSource.query(`SELECT faction FROM users WHERE id = $1`, [userId]);
    const zone = enemySideOf(users[0]?.faction).zone;
    const layer = first ? await this.dataSource.getRepository(Layer).findOneBy({ id: first.layerId }) : null;
    if (!first || !layer) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    let place: { sector: NonNullable<HuttenAssignmentParams['sector']>; locationId: number } | null = null;
    for (let attempt = 0; attempt < 12 && !place; attempt += 1) {
      const sector = await this.smuggle.pickSector(userId, mission);
      if (!sector || sector.number === first.number) continue;
      const b = sectorBounds(layer.id === sector.layerId ? layer : { ...layer, id: sector.layerId }, sector.sectorX, sector.sectorY);
      const rows: Array<{ locationId: number }> = await this.dataSource.query(eligibleLocationsSql(true), [b.layerId, b.minX, b.maxX, b.minY, b.maxY, zone]);
      if (rows.length > 0) place = { sector, locationId: rows[Math.min(rows.length - 1, Math.floor(this.random() * rows.length))].locationId };
    }
    if (!place) throw new BadRequestException('Es gibt keinen zweiten Sektor im Gegnerraum');
    const take = HUTTEN_GOOD_COMMODITY_IDS[scenario.handovers[1].take ?? scenario.handovers[0].give];
    const give = HUTTEN_GOOD_COMMODITY_IDS[scenario.handovers[1].give];
    const ship = await this.npcFleet.spawnPrivateShip({
      owner: NpcKey.HUTT_CARTEL,
      hullKey: PIRATE_HULL_KEY,
      planHullKey: PIRATE_PLAN_HULL_KEY,
      name: 'Schmugglerschiff',
      locationId: place.locationId,
      visibleTo: userId,
      cargo: [{ commodityId: give, amount: 1 }],
    });
    const fresh = await repo.findOneByOrFail({ id: assignmentId });
    fresh.params = {
      ...fresh.params,
      leg2: { shipId: ship.id, locationId: place.locationId, sectorNumber: place.sector.number, takeCommodityId: take, giveCommodityId: give, swapped: false },
    };
    await repo.save(fresh);
    await this.orders.send(
      `Hier hast du das Rohgewürz. Aber die Hutten verlangen das gute Zeug! Bring diese Lieferung zu Sektor ${place.sector.number} - dort können sie dir helfen.`,
      userId,
      null,
      'HUTT_CARTEL',
    );
  }

  /** Das Schiff mit dem Rohspice erreicht die zweite Station: Rohspice gegen Spice, dann der Deal am Roost und neue Verfolger. */
  private async trySwap(userId: number, shipId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'leg2' IS NOT NULL AND (params->'leg2'->>'swapped') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const leg2 = assignment.params.leg2!;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const swapped = await this.dataSource.transaction(async (manager) => {
      const same: unknown[] = await manager.query(
        `SELECT 1 FROM spacecraft c JOIN spacecraft p ON p."locationId" = c."locationId"
         WHERE c.id = $1 AND p.id = $2 AND p."userId" = $3`,
        [leg2.shipId, shipId, userId],
      );
      if (same.length === 0) return false;
      const carried: Array<{ id: number; amount: number }> = await manager.query(
        `SELECT id, amount FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2 FOR UPDATE`,
        [shipId, leg2.takeCommodityId],
      );
      if (!carried[0] || carried[0].amount < 1) return false; // ohne das Rohspice gibt es keinen Tausch
      const offered: Array<{ amount: number }> = await manager.query(
        `SELECT amount FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2 FOR UPDATE`,
        [leg2.shipId, leg2.giveCommodityId],
      );
      if (!offered[0] || offered[0].amount < 1) return false;
      const claimed = returnedRows(
        await manager.query(
          `UPDATE hutten_daily_assignments SET params = jsonb_set(params, '{leg2,swapped}', 'true'::jsonb)
           WHERE id = $1 AND status = 'ACCEPTED' AND (params->'leg2'->>'swapped') = 'false' RETURNING id`,
          [assignment.id],
        ),
      );
      if (claimed.length === 0) return false;
      // Rohspice weg, Spice her: die Menge im Laderaum bleibt gleich.
      await manager.query(`UPDATE cargo_items SET amount = amount - 1 WHERE id = $1`, [carried[0].id]);
      await manager.query(`DELETE FROM cargo_items WHERE "spacecraftId" = $1 AND amount <= 0`, [shipId]);
      const existing: Array<{ id: number }> = await manager.query(
        `SELECT id FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2`,
        [shipId, leg2.giveCommodityId],
      );
      if (existing[0]) await manager.query(`UPDATE cargo_items SET amount = amount + 1 WHERE id = $1`, [existing[0].id]);
      else await manager.query(`INSERT INTO cargo_items ("spacecraftId", "commodityId", amount) VALUES ($1, $2, 1)`, [shipId, leg2.giveCommodityId]);
      return true;
    });
    if (!swapped) return;
    const fresh = await repo.findOneByOrFail({ id: assignment.id });
    const courier = fresh.params.courier!;
    // Ab jetzt trägt der Spieler das Spice: Treffpunkt und Ware der Verfolgung wechseln, die Verfolger beginnen neu.
    const nextChase = this.smuggle.start(fresh, mission).chase;
    fresh.params = {
      ...fresh.params,
      courier: { ...courier, commodityId: leg2.giveCommodityId, locationId: leg2.locationId },
      // Die Jäger der ersten Strecke bleiben erfasst, damit das Aufräumen sie am Ende mit entfernt.
      chase: nextChase ? { ...nextChase, shipIds: fresh.params.chase?.shipIds ?? [] } : fresh.params.chase,
    };
    await repo.save(fresh);
    const dealId = await this.roostDeal.open(fresh, mission, leg2.giveCommodityId);
    const withDeal = await repo.findOneByOrFail({ id: assignment.id });
    withDeal.params = { ...withDeal.params, courier: { ...withDeal.params.courier!, dealId } };
    await repo.save(withDeal);
    await this.npcFleet.removePrivateShip(leg2.shipId, userId);
    await this.orders.send('Hier hast du dein Spice. Jetzt komm zur Basis. Beeil dich!', userId, null, 'HUTT_CARTEL');
  }

  /** Beansprucht die Übergabe atomar; false, wenn sie schon beansprucht wurde. */
  private async claimHandover(manager: EntityManager, assignmentId: number): Promise<boolean> {
    const claimed = returnedRows(await manager.query(
      `UPDATE hutten_daily_assignments
       SET params = jsonb_set(params, '{courier,handedOver}', 'true'::jsonb)
       WHERE id = $1 AND status = 'ACCEPTED' AND (params->'courier'->>'handedOver') = 'false'
       RETURNING id`,
      [assignmentId],
    ));
    return claimed.length > 0;
  }

  /** Die Ware wurde aus dem Wrack des zerstörten Kuriers geborgen: der Deal am Roost entsteht ebenfalls. */
  async onRecovered(info: { userId: number; wreckId: number; commodityId: number; amount: number }): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'courier' IS NOT NULL
         AND (params->'courier'->>'handedOver') = 'false' AND (params->'courier'->>'commodityId')::int = $2
       ORDER BY id DESC LIMIT 1`,
      [info.userId, info.commodityId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    if (!(await this.claimHandover(this.dataSource.manager, assignment.id))) return;
    await this.markHandedOver(assignment.id, mission);
  }

  /** Legt den Deal am Roost an; die Übergabe ist dabei schon beansprucht (`handedOver` gesetzt). */
  private async markHandedOver(assignmentId: number, mission: HuttenMissionDef): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const assignment = await repo.findOneByOrFail({ id: assignmentId });
    const courier = assignment.params.courier!;
    if (courier.dealId != null) return;
    const dealId = await this.roostDeal.open(assignment, mission, courier.commodityId);
    assignment.params = { ...assignment.params, courier: { ...courier, handedOver: true, dealId } };
    await repo.save(assignment);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const courier = assignment.params.courier;
    if (!courier) return;
    await this.npcFleet.removePrivateShip(courier.shipId, assignment.userId);
    if (assignment.params.leg2) await this.npcFleet.removePrivateShip(assignment.params.leg2.shipId, assignment.userId);
    await this.dataSource.transaction(async (manager) => {
      // Wrack des Kuriers und alle weiteren privaten Wracks des Spielers aus diesem Auftrag.
      await manager.query(`DELETE FROM spacecraft_wrecks WHERE "ownerUserId" = $1`, [assignment.userId]);
      if (courier.dealId != null)
        await manager.query(`DELETE FROM trade_deals WHERE id = $1 AND "forUserId" = $2`, [courier.dealId, assignment.userId]);
      await deleteWareEverywhere(manager, assignment.userId, courier.commodityId);
      if (assignment.params.leg2) {
        await deleteWareEverywhere(manager, assignment.userId, assignment.params.leg2.takeCommodityId);
        await deleteWareEverywhere(manager, assignment.userId, assignment.params.leg2.giveCommodityId);
      }
    });
    this.logger.log(`Kurier von Spieler ${assignment.userId} aufgeräumt`);
  }
}
