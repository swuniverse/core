import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Freighters that were spawned (Hutt/shop deals) while their standard fit still had the wrong module
 * level carry too high a crew requirement (e.g. a Zeta needing 7 with room for 6). Uncrewed ships of these
 * hulls get the class crew again: required = class minimum, maximum = class maximum.
 */
const KEYS = [
  'REBEL_FREIGHTER_HAWK', 'EMPIRE_FREIGHTER_ZETA', 'REBEL_FREIGHTER_GR75', 'REBEL_FREIGHTER_BFF1',
  'EMPIRE_FREIGHTER_ETA', 'EMPIRE_FREIGHTER_MOSE', 'NEUTRAL_FREIGHTER_YT1300', 'NEUTRAL_FREIGHTER_YT3100',
];

export class FixSpawnedFreighterCrew20261129250000 implements MigrationInterface {
  name = 'FixSpawnedFreighterCrew20261129250000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "spacecraft" s
          SET "crewRequired" = c."crewMin", "crewMax" = c."crewMax"
         FROM "ship_class_defs" c
        WHERE c."id" = s."shipClassId" AND c."key" = ANY($1) AND s."crew" = 0 AND s."buildPlanId" IS NULL
          AND s."crewRequired" <> c."crewMin"`,
      [KEYS],
    );
  }

  async down(): Promise<void> {
    // Corrective data fix only.
  }
}
