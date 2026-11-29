import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Small craft and yard-built ships were saved with the bare hull points of the class while their
 * modules raised the maximum (e.g. an X-Wing at 140/175). Uncrewed-damage-free ships sitting exactly at
 * the class hull value get full hull again. Crewed fighters that were stored without a pilot requirement
 * (crewRequired 0) need one again.
 */
export class FixSpawnedFighterHullAndCrew20261129260000 implements MigrationInterface {
  name = 'FixSpawnedFighterHullAndCrew20261129260000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "spacecraft" s SET "hull" = s."hullMax"
         FROM "ship_class_defs" c
        WHERE c."id" = s."shipClassId" AND s."kind" = 'SHIP' AND s."hull" = c."hullBase" AND s."hullMax" > c."hullBase"`,
    );
    await runner.query(
      `UPDATE "spacecraft" s
          SET "crewRequired" = 1, "crewMax" = GREATEST(s."crewMax", 1)
         FROM "ship_class_defs" c
        WHERE c."id" = s."shipClassId" AND c."category" = 'FIGHTER' AND s."crewRequired" = 0
          AND c."key" NOT IN ('SALVAGE_FIGHTER_VULTURE_DROID', 'SALVAGE_FIGHTER_VULTURE_B_DROID')`,
    );
    // Vulture droids never carry crew.
    await runner.query(
      `UPDATE "spacecraft" s SET "crewRequired" = 0, "crewMax" = 0
         FROM "ship_class_defs" c
        WHERE c."id" = s."shipClassId" AND s."crew" = 0
          AND c."key" IN ('SALVAGE_FIGHTER_VULTURE_DROID', 'SALVAGE_FIGHTER_VULTURE_B_DROID')`,
    );
  }

  async down(): Promise<void> {
    // Corrective data fix only.
  }
}
