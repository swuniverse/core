import { BadRequestException, Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { NpcKey } from '../auth/npc-account.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { OrderBroadcastService } from '../order-broadcast/order-broadcast.service';
import { SpacecraftWreck } from '../spacecraft/entities/spacecraft-wreck.entity';
import { MOVEMENT_REACTIONS, type MovementReaction, type MovementReactionContext } from '../spacecraft/movement-reaction.port';
import { Layer } from '../starmap/entities/layer.entity';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere, returnedRows } from './hutten-daily-cleanup';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { ELIGIBLE_LOCATIONS_SQL, sectorBounds } from './hutten-daily-salvage.service';
import { resolveReward, rollInt } from './hutten-daily.logic';
import { HUTTEN_DAILY_POOL, HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

export const DISTRESS_FREIGHTER_HULL_KEY = 'NEUTRAL_FREIGHTER_YT1300';
export const DISTRESS_FREIGHTER_NAME = 'Treibender Frachter';
const DEBRIS_HULL = 100;

/** Order 66 des Hutten, wenn ein Hinweis geborgen wurde. */
export const hintMessage = (sectorNumber: number) => `Gut gemacht, scheinbar stammt das Signal von Sektor ${sectorNumber}.`;

/** Sektornummer wie in der Karte: zeilenweise von links oben, ab 1. */
export function sectorNumberOf(layer: Pick<Layer, 'width' | 'height' | 'sectorSize'>, sectorX: number, sectorY: number): number {
  return sectorY * Math.max(1, Math.ceil(layer.width / layer.sectorSize)) + sectorX + 1;
}

/**
 * Szenario "Notsignal" (Auftrag 10): 2 bis 4 Hinweis-Trümmerfelder in verschiedenen Sektoren, dann ein treibender
 * YT-1300-Frachter. Alles ist nur für den Spieler sichtbar. In jedem Trümmerfeld liegt ein Datenspeicher; wird er
 * geborgen, ist er verbraucht und der Hutten nennt per Order 66 den Sektor der nächsten Station. Der Frachter
 * übergibt Cargo und Datenspeicher, sobald ein Schiff des Spielers sein Feld erreicht; dann erscheinen zwei
 * private Deals am Roost (je eine Ware, die Belohnung ist auf beide verteilt).
 */
@Injectable()
export class HuttenDailyDistressService implements HuttenScenarioPort, MovementReaction, OnModuleInit {
  private readonly logger = new Logger(HuttenDailyDistressService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly npcFleet: NpcFleetService,
    private readonly roostDeal: HuttenDailyRoostDealService,
    private readonly orders: OrderBroadcastService,
    @Inject(MOVEMENT_REACTIONS) private readonly reactions: MovementReaction[],
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  onModuleInit(): void {
    if (!this.reactions.includes(this)) this.reactions.push(this);
  }

  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'distress-signal') return {};
    const sector = assignment.params.sector;
    if (!sector) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    const layer = await this.dataSource.getRepository(Layer).findOneBy({ id: sector.layerId });
    if (!layer) throw new BadRequestException('Die Ebene des Auftrags existiert nicht mehr');
    const stages = assignment.params.stages ?? rollInt(scenario.hintStages.min, scenario.hintStages.max, this.random);

    // Orte: n Hinweis-Trümmerfelder (das erste im genannten Sektor) und der Frachter, jeweils in einem eigenen Sektor.
    const used = new Set<number>([sector.number]);
    const places: Array<{ locationId: number; sectorNumber: number }> = [];
    const first = await this.pickLocation(layer, sector.sectorX, sector.sectorY);
    if (first == null) throw new BadRequestException('Im Sektor ist kein Platz für das Trümmerfeld');
    places.push({ locationId: first, sectorNumber: sector.number });
    while (places.length < stages + 1) {
      const place = await this.pickOtherSector(layer, used);
      if (!place) throw new BadRequestException('Es gibt nicht genug freie Sektoren für das Notsignal');
      used.add(place.sectorNumber);
      places.push(place);
    }

    const shipClass: Array<{ id: number }> = await this.dataSource.query(`SELECT id FROM ship_class_defs ORDER BY id LIMIT 1`);
    const formerShipClassId = shipClass[0]?.id;
    if (formerShipClassId == null) throw new BadRequestException('Keine Schiffsklasse für das Trümmerfeld');
    const dataId = HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA;
    const cargoId = HUTTEN_GOOD_COMMODITY_IDS.ZEIT_CARGO;
    const hints: NonNullable<HuttenAssignmentParams['distress']>['hints'] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const place of places.slice(0, stages)) {
        const saved = await manager.save(
          SpacecraftWreck,
          manager.create(SpacecraftWreck, {
            formerShipClassId,
            locationId: place.locationId,
            hull: DEBRIS_HULL,
            crewCount: 0,
            cargo: [{ commodityId: dataId, amount: 1 }],
            modules: [],
            torpedoes: [],
            ownerUserId: assignment.userId,
          }),
        );
        hints.push({ wreckId: saved.id, locationId: place.locationId, sectorNumber: place.sectorNumber, found: false });
      }
    });
    const end = places[stages];
    let freighter;
    try {
      freighter = await this.npcFleet.spawnPrivateShip({
        owner: NpcKey.HUTT_CARTEL,
        hullKey: DISTRESS_FREIGHTER_HULL_KEY,
        name: DISTRESS_FREIGHTER_NAME,
        locationId: end.locationId,
        visibleTo: assignment.userId,
        cargo: [{ commodityId: cargoId, amount: 1 }, { commodityId: dataId, amount: 1 }],
      });
    } catch (error) {
      await this.dataSource.query(`DELETE FROM spacecraft_wrecks WHERE id = ANY($1::int[]) AND "ownerUserId" = $2`, [
        hints.map((hint) => hint.wreckId), assignment.userId,
      ]);
      throw error;
    }
    return {
      stages,
      distress: {
        hints,
        freighter: { shipId: freighter.id, locationId: end.locationId, sectorNumber: end.sectorNumber },
        handedOver: false,
        dealIds: [],
        dealsTaken: 0,
      },
    };
  }

  /** Zufälliger zulässiger Ort im Sektor (`space_locations.id`), oder null. */
  private async pickLocation(layer: Layer, sectorX: number, sectorY: number): Promise<number | null> {
    const b = sectorBounds(layer, sectorX, sectorY);
    const rows: Array<{ locationId: number }> = await this.dataSource.query(ELIGIBLE_LOCATIONS_SQL, [
      b.layerId, b.minX, b.maxX, b.minY, b.maxY,
    ]);
    if (rows.length === 0) return null;
    return rows[Math.min(rows.length - 1, Math.floor(this.random() * rows.length))].locationId;
  }

  private async pickOtherSector(layer: Layer, used: Set<number>): Promise<{ locationId: number; sectorNumber: number } | null> {
    const columns = Math.max(1, Math.ceil(layer.width / layer.sectorSize));
    const rows = Math.max(1, Math.ceil(layer.height / layer.sectorSize));
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const sectorX = rollInt(0, columns - 1, this.random);
      const sectorY = rollInt(0, rows - 1, this.random);
      const sectorNumber = sectorY * columns + sectorX + 1;
      if (used.has(sectorNumber)) continue;
      const locationId = await this.pickLocation(layer, sectorX, sectorY);
      if (locationId != null) return { locationId, sectorNumber };
    }
    return null;
  }

  /** Datenspeicher aus einem Hinweis-Trümmerfeld geborgen: er ist verbraucht, der Hutten nennt den nächsten Sektor. */
  async onRecovered(info: { userId: number; wreckId: number; commodityId: number; amount: number; shipId?: number }): Promise<void> {
    if (info.commodityId !== HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA) return;
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'distress' IS NOT NULL
         AND params->'distress'->'hints' @> $2::jsonb
       ORDER BY id DESC LIMIT 1`,
      [info.userId, JSON.stringify([{ wreckId: info.wreckId }])],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const distress = assignment.params.distress!;
    const index = distress.hints.findIndex((hint) => hint.wreckId === info.wreckId);
    if (index < 0 || distress.hints[index].found) return;
    // Nur einmal pro Hinweis: der erste Zugriff beansprucht ihn.
    const claimed = returnedRows(await repo.query(
      `UPDATE hutten_daily_assignments
       SET params = jsonb_set(params, ARRAY['distress','hints',$2::text,'found'], 'true'::jsonb)
       WHERE id = $1 AND (params->'distress'->'hints'->($3::int)->>'found') = 'false'
       RETURNING id`,
      [assignment.id, String(index), index],
    ));
    if (claimed.length === 0) return;
    if (info.shipId != null) await this.consume(info.shipId, info.commodityId, 1);
    const next = index + 1 < distress.hints.length ? distress.hints[index + 1] : distress.freighter;
    await this.orders.send(hintMessage(next.sectorNumber), info.userId, null, 'HUTT_CARTEL');
  }

  /** Verbraucht Ware aus dem Laderaum des Schiffs. */
  private async consume(shipId: number, commodityId: number, amount: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`UPDATE cargo_items SET amount = amount - $3 WHERE "spacecraftId" = $1 AND "commodityId" = $2`, [shipId, commodityId, amount]);
      await manager.query(`DELETE FROM cargo_items WHERE "spacecraftId" = $1 AND amount <= 0`, [shipId]);
      await manager.query(`UPDATE spacecraft SET "cargoUsed" = GREATEST(0, "cargoUsed" - $2) WHERE id = $1`, [shipId, amount]);
    });
  }

  /** Ein Schiff des Spielers hat ein Feld erreicht: liegt dort der Frachter, übergibt er Cargo und Datenspeicher. */
  async afterTransition(context: MovementReactionContext): Promise<void> {
    for (const participant of context.participants) {
      try {
        await this.tryHandover(participant.userId, participant.id);
      } catch (error) {
        this.logger.error(`Übergabe des Frachters fehlgeschlagen: ${error instanceof Error ? error.message : error}`);
      }
    }
  }

  private async tryHandover(userId: number, shipId: number): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'distress' IS NOT NULL
         AND (params->'distress'->>'handedOver') = 'false'
       ORDER BY id DESC LIMIT 1`,
      [userId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const distress = assignment.params.distress!;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const wares = [HUTTEN_GOOD_COMMODITY_IDS.ZEIT_CARGO, HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA];
    const handed = await this.dataSource.transaction(async (manager) => {
      const same: unknown[] = await manager.query(
        `SELECT 1 FROM spacecraft c JOIN spacecraft p ON p."locationId" = c."locationId"
         WHERE c.id = $1 AND p.id = $2 AND p."userId" = $3`,
        [distress.freighter.shipId, shipId, userId],
      );
      if (same.length === 0) return false;
      const space: Array<{ free: number }> = await manager.query(
        `SELECT "cargoMax" - "cargoUsed" AS free FROM spacecraft WHERE id = $1 FOR UPDATE`,
        [shipId],
      );
      if (!space[0] || space[0].free < wares.length) return false; // kein Laderaum: die Ware bleibt beim Frachter
      for (const commodityId of wares) {
        const cargo: Array<{ amount: number }> = await manager.query(
          `SELECT amount FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2 FOR UPDATE`,
          [distress.freighter.shipId, commodityId],
        );
        if (!cargo[0] || cargo[0].amount < 1) return false;
      }
      if (!(await this.claimHandover(manager, assignment.id))) return false;
      for (const commodityId of wares) {
        await manager.query(`UPDATE cargo_items SET amount = amount - 1 WHERE "spacecraftId" = $1 AND "commodityId" = $2`, [distress.freighter.shipId, commodityId]);
        const existing: Array<{ id: number }> = await manager.query(
          `SELECT id FROM cargo_items WHERE "spacecraftId" = $1 AND "commodityId" = $2`,
          [shipId, commodityId],
        );
        if (existing[0]) await manager.query(`UPDATE cargo_items SET amount = amount + 1 WHERE id = $1`, [existing[0].id]);
        else await manager.query(`INSERT INTO cargo_items ("spacecraftId", "commodityId", amount) VALUES ($1, $2, 1)`, [shipId, commodityId]);
      }
      await manager.query(`DELETE FROM cargo_items WHERE "spacecraftId" = $1 AND amount <= 0`, [distress.freighter.shipId]);
      await manager.query(`UPDATE spacecraft SET "cargoUsed" = GREATEST(0, "cargoUsed" - $2) WHERE id = $1`, [distress.freighter.shipId, wares.length]);
      await manager.query(`UPDATE spacecraft SET "cargoUsed" = "cargoUsed" + $2 WHERE id = $1`, [shipId, wares.length]);
      return true;
    });
    if (!handed) return;
    await this.openDeals(assignment.id, mission);
    await this.npcFleet.removePrivateShip(distress.freighter.shipId, userId);
  }

  /** Beansprucht die Übergabe atomar; false, wenn sie schon beansprucht wurde. */
  private async claimHandover(manager: EntityManager, assignmentId: number): Promise<boolean> {
    const claimed = returnedRows(await manager.query(
      `UPDATE hutten_daily_assignments
       SET params = jsonb_set(params, '{distress,handedOver}', 'true'::jsonb)
       WHERE id = $1 AND status = 'ACCEPTED' AND (params->'distress'->>'handedOver') = 'false'
       RETURNING id`,
      [assignmentId],
    ));
    return claimed.length > 0;
  }

  /** Zwei private Deals: je eine Ware gegen die Hälfte der Belohnung (die erste bekommt einen Rest). */
  private async openDeals(assignmentId: number, mission: HuttenMissionDef): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const assignment = await repo.findOneByOrFail({ id: assignmentId });
    const distress = assignment.params.distress!;
    if (distress.dealIds.length > 0) return;
    const total = Math.max(2, resolveReward(mission, assignment.params.stages).credits);
    const firstShare = Math.ceil(total / 2);
    const wares = [HUTTEN_GOOD_COMMODITY_IDS.ZEIT_CARGO, HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA];
    const dealIds: number[] = [];
    for (const [index, commodityId] of wares.entries()) {
      dealIds.push(await this.roostDeal.open(assignment, mission, commodityId, 1, index === 0 ? firstShare : total - firstShare));
    }
    assignment.params = { ...assignment.params, distress: { ...distress, handedOver: true, dealIds } };
    await repo.save(assignment);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const distress = assignment.params.distress;
    if (!distress) return;
    await this.npcFleet.removePrivateShip(distress.freighter.shipId, assignment.userId);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM spacecraft_wrecks WHERE "ownerUserId" = $1`, [assignment.userId]);
      if (distress.dealIds.length)
        await manager.query(`DELETE FROM trade_deals WHERE id = ANY($1::int[]) AND "forUserId" = $2`, [distress.dealIds, assignment.userId]);
      for (const commodityId of [HUTTEN_GOOD_COMMODITY_IDS.ZEIT_CARGO, HUTTEN_GOOD_COMMODITY_IDS.ZEIT_DATA])
        await deleteWareEverywhere(manager, assignment.userId, commodityId);
    });
    this.logger.log(`Notsignal von Spieler ${assignment.userId} aufgeräumt`);
  }
}
