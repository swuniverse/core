import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Neutral ships carry neutral modules only. There is no faction-less energy weapon, and the slot is
 * optional on the YT hulls, so the YT standard buildplans lose the Blaster cannon (it was Rebel-only).
 */
export class YtBuildplansNeutralModules20261129220000 implements MigrationInterface {
  name = 'YtBuildplansNeutralModules20261129220000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "admin_ship_buildplans" p
          SET "moduleSelections" = (
            SELECT COALESCE(jsonb_agg(s), '[]'::jsonb) FROM jsonb_array_elements(p."moduleSelections") s
             WHERE s->>'slotId' <> 'freighter-weapons-1')
         FROM "ship_class_defs" c
        WHERE c."id" = p."shipClassId" AND c."key" IN ('NEUTRAL_FREIGHTER_YT1300', 'NEUTRAL_FREIGHTER_YT3100')`,
    );
  }

  async down(): Promise<void> {
    // The Rebel-only weapon is not restored.
  }
}
