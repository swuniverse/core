import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import {
  ColonyStatsService,
  setColonyMaxPopulation,
  setColonyPopulationParts,
} from '../colony/colony-stats.service';
import type { MaintenanceHandler } from './maintenance.service';

const BATCH_SIZE = 200;

/**
 * STU `ColonyCorrector`: recomputes the building-derived colony values from
 * the active buildings and corrects drift. SWU keeps only workers and housing
 * incrementally (`BuildingLifecycleService`); energy and storage maxima add
 * the bonuses of all finished buildings live in `calculateSummary` and cannot drift.
 */
@Injectable()
export class ColonyCorrectorMaintenanceService implements MaintenanceHandler {
  readonly name = 'colony-corrector';
  private readonly logger = new Logger(ColonyCorrectorMaintenanceService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly stats: ColonyStatsService,
  ) {}

  async run(): Promise<string> {
    let lastId = 0;
    let corrected = 0;
    let failed = 0;
    for (;;) {
      const rows = (await this.dataSource.query(
        `SELECT "id" FROM "colonies"
          WHERE "userId" IS NOT NULL AND NOT "isAbandoned" AND "id" > $1
          ORDER BY "id" LIMIT $2`,
        [lastId, BATCH_SIZE],
      )) as Array<{ id: number }>;
      if (rows.length === 0) break;
      lastId = rows[rows.length - 1].id;
      for (const { id } of rows) {
        try {
          if (await this.correct(id)) corrected += 1;
        } catch (error) {
          failed += 1;
          this.logger.error(`Kolonie-Korrektur für Kolonie ${id} fehlgeschlagen: ${String(error)}`);
        }
      }
    }
    return `${corrected} Kolonien korrigiert${failed ? `, ${failed} fehlgeschlagen` : ''}`;
  }

  private correct(colonyId: number): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const changeable = await manager.findOne(ColonyChangeable, {
        where: { colonyId },
        lock: { mode: 'pessimistic_write' },
      });
      const colony = await manager.findOne(Colony, {
        where: { id: colonyId },
        relations: { fields: true },
      });
      if (!changeable || !colony) return false;
      colony.changeable = changeable;
      const summary = this.stats.calculateSummary(colony);
      const expected = {
        workers: summary.workersUsed,
        housing: Math.round(summary.housingBonus),
      };
      const corrections: string[] = [];
      if (changeable.workers !== expected.workers) {
        corrections.push(`worker of colonyId ${colonyId}: expected ${expected.workers}, actual ${changeable.workers}`);
        const population = changeable.workers + changeable.workless;
        setColonyPopulationParts(colony, expected.workers, population - expected.workers);
      }
      if (changeable.maxPopulation !== expected.housing) {
        corrections.push(`housing of colonyId ${colonyId}: expected ${expected.housing}, actual ${changeable.maxPopulation}`);
        setColonyMaxPopulation(colony, expected.housing);
      }
      if (corrections.length === 0) return false;
      await manager.save(changeable);
      await manager.update(Colony, colonyId, {
        population: colony.population,
        populationMax: colony.populationMax,
      });
      for (const correction of corrections) this.logger.warn(correction);
      return true;
    });
  }
}
