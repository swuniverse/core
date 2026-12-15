import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { GatedBootstrap } from '../deployment/gated-bootstrap.decorator';
import { GameDataService } from '../game-data/game-data.service';
import { staffCrewPositions } from './crew-positions';

/** Staffs own ship crew without a position (e.g. after a migration cleared it), STU order. Idempotent. */
@Injectable()
export class CrewPositionStaffingService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CrewPositionStaffingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
  ) {}

  @GatedBootstrap()
  async onApplicationBootstrap(): Promise<void> {
    try {
      const staffed = await this.dataSource.transaction(async (manager) => {
        // One process staffs; a second instance starting at the same time skips.
        const [{ locked }] = await manager.query(
          "SELECT pg_try_advisory_xact_lock(hashtext('swu_crew_position_staffing')) AS locked",
        );
        if (!locked) return 0;
        const rows: Array<{ id: number }> = await manager.query(
          `SELECT DISTINCT s.id FROM spacecraft s
             JOIN crew_assignments ca ON ca."spacecraftId" = s.id AND ca."userId" = s."userId"
            WHERE ca.slot IS NULL`,
        );
        await staffCrewPositions(manager, this.gameData, rows.map((row) => row.id));
        return rows.length;
      });
      if (staffed > 0) this.logger.log(`Staffed crew positions on ${staffed} ships`);
    } catch (error) {
      this.logger.error(`Crew position staffing failed: ${error instanceof Error ? error.message : error}`);
    }
  }
}
