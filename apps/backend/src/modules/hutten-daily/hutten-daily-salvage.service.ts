import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Layer } from '../starmap/entities/layer.entity';
import { SpacecraftWreck } from '../spacecraft/entities/spacecraft-wreck.entity';
import {
  HuttenDailyAssignment,
  type HuttenAssignmentParams,
} from './entities/hutten-daily-assignment.entity';
import { deleteWareEverywhere } from './hutten-daily-cleanup';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { HUTTEN_DAILY_RANDOM } from './hutten-daily.service';
import { rollInt, pickDistinct } from './hutten-daily.logic';
import {
  HUTTEN_DAILY_POOL,
  HUTTEN_GOOD_COMMODITY_IDS,
  type HuttenMissionDef,
} from './hutten-daily.pool';
import type { HuttenScenarioPort } from './hutten-daily.scenarios';

/** Ein Trümmerfeld ohne Zerfall: die Hülle bleibt fest. */
const DEBRIS_HULL = 100;

export interface SectorBounds {
  layerId: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Felder des Sektors (Raster der Karte, Zählung ab 1, am Kartenrand abgeschnitten). */
export function sectorBounds(
  layer: Pick<Layer, 'id' | 'width' | 'height' | 'sectorSize'>,
  sectorX: number,
  sectorY: number,
): SectorBounds {
  return {
    layerId: layer.id,
    minX: sectorX * layer.sectorSize + 1,
    maxX: Math.min((sectorX + 1) * layer.sectorSize, layer.width),
    minY: sectorY * layer.sectorSize + 1,
    maxY: Math.min((sectorY + 1) * layer.sectorSize, layer.height),
  };
}

/**
 * Orte (`space_locations.id`), an denen ein Trümmerfeld liegen darf:
 * - Hyperraum: jedes begehbare Feld ohne Handelsposten und ohne Station;
 * - System: jedes begehbare Feld ohne Kolonie und ohne Sonne (ohne Handelsposten und Station).
 * Die Regeln spiegelt `isEligibleSpawnField` (hutten-daily.logic.ts).
 */
export function eligibleLocationsSql(inFactionZone = false): string {
  const zone = inFactionZone ? ' AND g."factionZone" = $6' : '';
  return `
  SELECT sl.id AS "locationId"
  FROM galaxy_fields g
  JOIN galaxy_field_types t ON t.id = g."fieldTypeId"
  JOIN space_locations sl ON sl."galaxyFieldId" = g.id
  WHERE g."layerId" = $1 AND g.cx BETWEEN $2 AND $3 AND g.cy BETWEEN $4 AND $5
    AND t.passable = true${zone}
    AND NOT EXISTS (SELECT 1 FROM trade_posts tp WHERE tp."locationId" = sl.id)
    AND NOT EXISTS (SELECT 1 FROM spacecraft s WHERE s."locationId" = sl.id AND s.kind = 'STATION')
  UNION ALL
  SELECT sl.id AS "locationId"
  FROM galaxy_fields g
  JOIN system_fields f ON f."starSystemId" = g."starSystemId"
  JOIN space_locations sl ON sl."systemFieldId" = f.id
  WHERE g."layerId" = $1 AND g.cx BETWEEN $2 AND $3 AND g.cy BETWEEN $4 AND $5
    AND g."starSystemId" IS NOT NULL${zone}
    AND f."isPassable" = true
    AND NOT EXISTS (SELECT 1 FROM colonies c WHERE f."celestialObjectId" IS NOT NULL AND c."celestialObjectId" = f."celestialObjectId")
    AND NOT EXISTS (
      SELECT 1 FROM celestial_objects co
      WHERE co."systemId" = f."starSystemId" AND co."posX" = f.sx AND co."posY" = f.sy AND co."classId" IN (9001, 9002)
    )
    AND NOT EXISTS (SELECT 1 FROM trade_posts tp WHERE tp."locationId" = sl.id)
    AND NOT EXISTS (SELECT 1 FROM spacecraft s WHERE s."locationId" = sl.id AND s.kind = 'STATION')
`;
}

/** Zulässige Orte ohne Zonenfilter (Parameter $1 Ebene, $2 bis $5 Grenzen des Sektors). */
export const ELIGIBLE_LOCATIONS_SQL = eligibleLocationsSql(false);

/**
 * Szenario "privates Trümmerfeld" (Aufträge Bergungsauftrag und Der verlorene Droid): Beim Annehmen entstehen
 * ein bis drei Trümmerfelder im Sektor des Spielers, nur für ihn sichtbar. In einem liegt die Ware. Wird sie
 * geborgen, erscheint am Roost ein privates Angebot (Ware gegen Credits); die Annahme erfüllt den Auftrag.
 */
@Injectable()
export class HuttenDailySalvageService implements HuttenScenarioPort {
  private readonly logger = new Logger(HuttenDailySalvageService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly roostDeal: HuttenDailyRoostDealService,
    @Optional()
    @Inject(HUTTEN_DAILY_RANDOM)
    private readonly random: () => number = Math.random,
  ) {}

  async start(
    assignment: HuttenDailyAssignment,
    mission: HuttenMissionDef,
    now: Date,
    expiresAt: Date,
  ): Promise<Partial<HuttenAssignmentParams>> {
    const scenario = mission.scenario;
    if (scenario.type !== 'debris-salvage') return {};
    const sector = assignment.params.sector;
    if (!sector) throw new BadRequestException('Dem Auftrag fehlt ein Sektor');
    const layer = await this.dataSource.getRepository(Layer).findOneBy({ id: sector.layerId });
    if (!layer) throw new BadRequestException('Die Ebene des Auftrags existiert nicht mehr');
    const b = sectorBounds(layer, sector.sectorX, sector.sectorY);
    const rows: Array<{ locationId: number }> = await this.dataSource.query(ELIGIBLE_LOCATIONS_SQL, [
      b.layerId, b.minX, b.maxX, b.minY, b.maxY,
    ]);
    if (rows.length < scenario.debrisFields)
      throw new BadRequestException('Im Sektor ist kein Platz für die Trümmerfelder');
    const locationIds = pickDistinct(rows.map((row) => row.locationId), scenario.debrisFields, this.random);
    const commodityId = HUTTEN_GOOD_COMMODITY_IDS[scenario.good];
    const withGood = rollInt(0, locationIds.length - 1, this.random);
    const shipClass = await this.dataSource.query(`SELECT id FROM ship_class_defs ORDER BY id LIMIT 1`);
    const formerShipClassId = shipClass[0]?.id as number | undefined;
    if (formerShipClassId == null) throw new BadRequestException('Keine Schiffsklasse für das Trümmerfeld');
    const wreckIds: number[] = [];
    await this.dataSource.transaction(async (manager) => {
      for (const [index, locationId] of locationIds.entries()) {
        const saved = await manager.save(SpacecraftWreck, manager.create(SpacecraftWreck, {
          formerShipClassId,
          locationId,
          hull: DEBRIS_HULL,
          crewCount: 0,
          cargo: index === withGood ? [{ commodityId, amount: 1 }] : [],
          modules: [],
          torpedoes: [],
          ownerUserId: assignment.userId,
        }));
        wreckIds.push(saved.id);
      }
    });
    void now;
    void expiresAt;
    return { debris: { wreckIds, locationIds, commodityId, recovered: false, dealId: null } };
  }

  /** Die Ware wurde aus einem Trümmerfeld geborgen: das private Angebot am Roost entsteht. */
  async onRecovered(info: { userId: number; wreckId: number; commodityId: number; amount: number }): Promise<void> {
    const repo = this.dataSource.getRepository(HuttenDailyAssignment);
    const rows: Array<{ id: number }> = await repo.query(
      `SELECT id FROM hutten_daily_assignments
       WHERE "userId" = $1 AND status = 'ACCEPTED' AND params->'debris'->'wreckIds' @> $2::jsonb
       ORDER BY id DESC LIMIT 1`,
      [info.userId, JSON.stringify([info.wreckId])],
    );
    const assignment = rows[0] ? await repo.findOneBy({ id: rows[0].id }) : null;
    const debris = assignment?.params.debris;
    if (!assignment || !debris || debris.recovered || info.commodityId !== debris.commodityId) return;
    const mission = HUTTEN_DAILY_POOL.find((m) => m.key === assignment.missionKey);
    if (!mission) return;
    const dealId = await this.roostDeal.open(assignment, mission, debris.commodityId);
    assignment.params = { ...assignment.params, debris: { ...debris, recovered: true, dealId } };
    await repo.save(assignment);
  }

  async cleanup(assignment: HuttenDailyAssignment): Promise<void> {
    const debris = assignment.params.debris;
    if (!debris) return;
    await this.dataSource.transaction(async (manager) => {
      if (debris.wreckIds.length)
        await manager.query(`DELETE FROM spacecraft_wrecks WHERE id = ANY($1::int[]) AND "ownerUserId" = $2`, [
          debris.wreckIds, assignment.userId,
        ]);
      if (debris.dealId != null) await manager.query(`DELETE FROM trade_deals WHERE id = $1 AND "forUserId" = $2`, [
        debris.dealId, assignment.userId,
      ]);
      await deleteWareEverywhere(manager, assignment.userId, debris.commodityId);
    });
    this.logger.log(`Auftrag des Hutten von Spieler ${assignment.userId} aufgeräumt`);
  }
}
