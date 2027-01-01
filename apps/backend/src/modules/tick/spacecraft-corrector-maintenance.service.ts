import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import type { MaintenanceHandler } from './maintenance.service';

const BATCH_SIZE = 200;

/** Every column `SpacecraftStatsService#applyStats` writes. */
const DERIVED_FIELDS = [
  'hullMax', 'shieldsMax', 'energyMax', 'warpSpeed', 'crewMax', 'cargoMax',
  'batteryMax', 'epsMax', 'reactorOutput', 'reactorFuelMax', 'warpdriveMax',
  'evadeChance', 'hull', 'shields', 'energy', 'crew', 'battery',
  'reactorFuel',
] as const;

/**
 * STU `SpacecraftCorrector`: re-applies hull and module values to every
 * finished player spacecraft built from a buildplan. `applyStats` only caps
 * running values (hull, EPS, shields, ...) at the new maxima. When the hull maximum
 * grows (changed game data), the hull grows with it, so an intact ship stays intact.
 */
@Injectable()
export class SpacecraftCorrectorMaintenanceService implements MaintenanceHandler {
  readonly name = 'spacecraft-corrector';
  private readonly logger = new Logger(SpacecraftCorrectorMaintenanceService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly stats: SpacecraftStatsService,
  ) {}

  async run(): Promise<string> {
    const warpdriveFactors = new Map<number, number>();
    let lastId = 0;
    let corrected = 0;
    let failed = 0;
    for (;;) {
      const rows = (await this.dataSource.query(
        `SELECT s."id", s."userId" FROM "spacecraft" s
           JOIN "users" u ON u."id" = s."userId"
          WHERE NOT u."isNpc" AND s."buildPlanId" IS NOT NULL
            AND s."status" NOT IN ('DESTROYED', 'UNDER_CONSTRUCTION') AND s."id" > $1
          ORDER BY s."id" LIMIT $2`,
        [lastId, BATCH_SIZE],
      )) as Array<{ id: number; userId: number }>;
      if (rows.length === 0) break;
      lastId = rows[rows.length - 1].id;
      for (const { id, userId } of rows) {
        try {
          const factor = warpdriveFactors.get(userId) ?? (await this.stats.warpdriveFactor(userId));
          warpdriveFactors.set(userId, factor);
          if (await this.correct(id, factor)) corrected += 1;
        } catch (error) {
          failed += 1;
          this.logger.error(`Spacecraft-Korrektur für Spacecraft ${id} fehlgeschlagen: ${String(error)}`);
        }
      }
    }
    return `${corrected} Spacecraft korrigiert${failed ? `, ${failed} fehlgeschlagen` : ''}`;
  }

  private correct(spacecraftId: number, warpdriveFactor: number): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, {
        where: { id: spacecraftId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ship) return false;
      const [shipClass, modules] = await Promise.all([
        manager.findOneByOrFail(ShipClassDef, { id: ship.shipClassId }),
        manager.findBy(SpacecraftModule, { spacecraftId }),
      ]);
      const before = Object.fromEntries(DERIVED_FIELDS.map((field) => [field, ship[field]]));
      // STU applies the buildplan modules; damage or disabling never lowers the maxima.
      const asBuilt = modules.map((module) => ({ ...module, isActive: true, integrity: 100 }));
      const { hull, hullMax } = ship;
      this.stats.applyStats(ship, shipClass, asBuilt, warpdriveFactor);
      if (hullMax > 0 && ship.hullMax > hullMax) ship.hull = Math.floor((hull * ship.hullMax) / hullMax);
      const changed = DERIVED_FIELDS.filter((field) => ship[field] !== before[field]);
      if (changed.length === 0) return false;
      await manager.update(
        Spacecraft,
        spacecraftId,
        Object.fromEntries(changed.map((field) => [field, ship[field]])),
      );
      this.logger.warn(
        `spacecraftId ${spacecraftId} corrected: ${changed
          .map((field) => `${field} ${before[field]} -> ${ship[field]}`)
          .join(', ')}`,
      );
      return true;
    });
  }
}
