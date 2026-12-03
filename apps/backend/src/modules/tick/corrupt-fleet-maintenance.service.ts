import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CREW_PER_FLEET } from '@swuniverse/shared';
import { FLEET_POINTS_SQL } from '../game-data/ship-class-rules';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService } from '../messaging/messaging.service';
import { SpacecraftService } from '../spacecraft/spacecraft.service';
import type { MaintenanceHandler } from './maintenance.service';

/**
 * STU `CorruptFleetDeletion`: dissolves player fleets without ships or above
 * the crew limit. Members leave the fleet; the owner is notified.
 */
@Injectable()
export class CorruptFleetMaintenanceService implements MaintenanceHandler {
  readonly name = 'corrupt-fleets';
  private readonly logger = new Logger(CorruptFleetMaintenanceService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly spacecraft: SpacecraftService,
    private readonly messaging: MessagingService,
  ) {}

  async run(): Promise<string> {
    const rows = (await this.dataSource.query(
      `SELECT f."id" FROM "fleets" f
         JOIN "users" u ON u."id" = f."userId"
         LEFT JOIN "spacecraft" s ON s."fleetId" = f."id"
         LEFT JOIN "ship_class_defs" c ON c."id" = s."shipClassId"
        WHERE NOT u."isNpc"
        GROUP BY f."id"
       HAVING COUNT(s."id") = 0 OR COALESCE(SUM(${FLEET_POINTS_SQL}), 0) > $1
        ORDER BY f."id"`,
      [CREW_PER_FLEET],
    )) as Array<{ id: number }>;
    let dissolved = 0;
    let failed = 0;
    for (const { id } of rows) {
      try {
        const fleet = await this.spacecraft.dissolveCorruptFleet(id);
        if (!fleet) continue;
        dissolved += 1;
        await this.messaging.sendSystem(
          fleet.userId,
          fleet.empty
            ? `Die Flotte ${fleet.name} enthielt keine Schiffe und wurde aufgelöst.`
            : `Die Flotte ${fleet.name} überschritt das Limit von ${CREW_PER_FLEET} Crew pro Flotte und wurde aufgelöst. Die Schiffe bleiben einzeln erhalten.`,
          undefined,
          MessageFolder.SHIP,
        );
      } catch (error) {
        failed += 1;
        this.logger.error(`Auflösung der defekten Flotte ${id} fehlgeschlagen: ${String(error)}`);
      }
    }
    return `${dissolved} defekte Flotten aufgelöst${failed ? `, ${failed} fehlgeschlagen` : ''}`;
  }
}
