import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Crew position seats were missing for almost every hull, so all ship crew ended up CREWMAN.
 * Clear those slots once; CrewPositionStaffingService staffs them again at startup (STU order).
 */
export class RestaffShipCrewPositions20261218090000 implements MigrationInterface {
  name = 'RestaffShipCrewPositions20261218090000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE crew_assignments ca SET slot = NULL
      FROM spacecraft s
      WHERE ca."spacecraftId" = s.id AND ca."userId" = s."userId" AND ca.slot = 'CREWMAN'`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE crew_assignments SET slot = 'CREWMAN'
      WHERE "spacecraftId" IS NOT NULL AND slot IS NULL`);
  }
}
