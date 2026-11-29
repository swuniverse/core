import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The retroactive gift-ship outfit raised the crew requirement of droid hulls (Sheathipede,
 * Maxillipede). Droid hulls need no crew: requirement back to 0. Vultures carry no passengers either;
 * shuttles and freighters keep their passenger room.
 */
const DROIDS = ['SALVAGE_SHUTTLE_SHEATHIPEDE', 'SALVAGE_FREIGHTER_MAXILLIPEDE', 'SALVAGE_FIGHTER_VULTURE_DROID', 'SALVAGE_FIGHTER_VULTURE_B_DROID', 'SALVAGE_CORVETTE_C9979'];
const NO_PASSENGERS = ['SALVAGE_FIGHTER_VULTURE_DROID', 'SALVAGE_FIGHTER_VULTURE_B_DROID'];

export class DroidShipsNeedNoCrew20261129270000 implements MigrationInterface {
  name = 'DroidShipsNeedNoCrew20261129270000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "spacecraft" s SET "crewRequired" = 0
         FROM "ship_class_defs" c WHERE c."id" = s."shipClassId" AND c."key" = ANY($1)`,
      [DROIDS],
    );
    await runner.query(
      `UPDATE "spacecraft" s SET "crewMax" = 0
         FROM "ship_class_defs" c WHERE c."id" = s."shipClassId" AND s."crew" = 0 AND c."key" = ANY($1)`,
      [NO_PASSENGERS],
    );
  }

  async down(): Promise<void> {
    // Corrective data fix only.
  }
}
