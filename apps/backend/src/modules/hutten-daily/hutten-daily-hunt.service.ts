import { BadRequestException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { NpcKey } from '../auth/npc-account.service';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { AlertState } from '../spacecraft/entities/spacecraft.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { HuttenDailyAssignment, type HuttenAssignmentParams } from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere } from './hutten-daily-cleanup';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { ELIGIBLE_LOCATIONS_SQL, sectorBounds } from './hutten-daily-salvage.service';
import { pickDistinct } from './hutten-daily.logic';
import { HUTTEN_DAILY_POOL, HUTTEN_GOOD_COMMODITY_IDS, type HuttenMissionDef } from './hutten-daily.pool';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

/** Das Piratenschiff: K-52 Strongarm, Rumpfkopie des ST-70 (bekommt dessen Standard-Module). */
export const PIRATE_HULL_KEY = 'NEUTRAL_CORVETTE_K52';
export const PIRATE_PLAN_HULL_KEY = 'SALVAGE_CORVETTE_ST_70';
export const PIRATE_SHIP_NAME = 'K-52 Strongarm';

/**
 * Szenario "Stelle den Piraten" (Aufträge 04 und 09): Beim Annehmen erscheinen eine oder mehrere K-52 der Piraten
 * auf Alarmstufe Rot, auf verschiedenen Feldern des Sektors und nur für den Spieler sichtbar. Jede trägt 1×
 * Piratenbeute. Wird eine zerstört, bleibt ein privates Wrack mit Beute und Modulen. Sind alle geforderten
 * Waren geborgen, erscheint der Deal am Roost.
 */
@Injectable()
export class HuttenDailyHuntService implements HuttenScenarioPort {
  private readonly logger = new Logger(HuttenDailyHuntService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly npcFleet: NpcFleetService,
    private readonly roostDeal: HuttenDailyRoostDealService,
    @Optional() @Inject(HUTTEN_DAILY_RANDOM) private readonly random: () => number = Math.random,
  ) {}

  async start(assignment: HuttenDailyAssignment, mission: HuttenMissionDef): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'hunt') return {};
    const sector = assignment.params.sector;
    if (!sector) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    const layer = await this.dataSource.getRepository(Layer).findOneBy({ id: sector.layerId });
    if (!layer) throw new BadRequestException('Die Ebene des Auftrags existiert nicht mehr');
    const b = sectorBounds(layer, sector.sectorX, sector.sectorY);
    const rows: Array<{ locationId: number }> = await this.dataSource.query(ELIGIBLE_LOCATIONS_SQL, [
      b.layerId, b.minX, b.maxX, b.minY, b.maxY,
    ]);
    if (rows.length < scenario.targets) throw new BadRequestException('Im Sektor ist kein Platz für die Piratenschiffe');
    const locationIds = pickDistinct(rows.map((row) => row.locationId), scenario.targets, this.random);
    const commodityId = HUTTEN_GOOD_COMMODITY_IDS[scenario.good];
    const shipIds: number[] = [];
    try {
      for (const locationId of locationIds) {
        const ship = await this.npcFleet.spawnPrivateShip({
          owner: NpcKey.PIRATES,
          hullKey: PIRATE_HULL_KEY,
          planHullKey: PIRATE_PLAN_HULL_KEY,
          name: PIRATE_SHIP_NAME,
          locationId,
          visibleTo: assignment.userId,
          cargo: [{ commodityId, amount: 1 }],
          alert: AlertState.RED,
        });
        shipIds.push(ship.id);
      }
    } catch (error) {
      // Nichts halb angelegt zurücklassen.
      for (const id of shipIds) await this.npcFleet.removePrivateShip(id, assignment.userId);
      throw error;
    }
    return { hunt: { shipIds, locationIds, commodityId, targets: scenario.targets, recovered: 0, dealId: null } };
  }

  /** Beute aus einem privaten Wrack geborgen: sind alle geforderten Waren zusammen, entsteht der Deal am Roost. */
  async onRecovered(info: { userId: number; wreckId: number; commodityId: number; amount: number }): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'hunt' IS NOT NULL
         AND (params->'hunt'->>'dealId') IS NULL AND (params->'hunt'->>'commodityId')::int = $2
       ORDER BY id DESC LIMIT 1`,
      [info.userId, info.commodityId],
    );
    if (!rows[0]) return;
    const assignment = await repo.findOneByOrFail({ id: rows[0].id });
    const hunt = assignment.params.hunt!;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const recovered = hunt.recovered + info.amount;
    let dealId: number | null = null;
    if (recovered >= hunt.targets) dealId = await this.roostDeal.open(assignment, mission, hunt.commodityId, hunt.targets);
    assignment.params = { ...assignment.params, hunt: { ...hunt, recovered, dealId } };
    await repo.save(assignment);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const hunt = assignment.params.hunt;
    if (!hunt) return;
    for (const shipId of hunt.shipIds) await this.npcFleet.removePrivateShip(shipId, assignment.userId);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM spacecraft_wrecks WHERE "ownerUserId" = $1`, [assignment.userId]);
      if (hunt.dealId != null)
        await manager.query(`DELETE FROM trade_deals WHERE id = $1 AND "forUserId" = $2`, [hunt.dealId, assignment.userId]);
      await deleteWareEverywhere(manager, assignment.userId, hunt.commodityId);
    });
    this.logger.log(`Jagd von Spieler ${assignment.userId} aufgeräumt`);
  }
}
