import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * TODO(neutral-weapon): the YT standard buildplans carry the Rebel Blaster cannon (class 2) as a stopgap,
 * because no faction-less energy weapon module exists yet. Replace it with a neutral module once one is
 * defined in game-data. The Hutt post ignores the faction lock, so buying still works for every faction.
 */
export class YtBuildplansRebelWeaponTodo20261129230000 implements MigrationInterface {
  name = 'YtBuildplansRebelWeaponTodo20261129230000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "admin_ship_buildplans" p
          SET "moduleSelections" = p."moduleSelections" || '[{"slotId":"freighter-weapons-1","commodityId":10702}]'::jsonb
         FROM "ship_class_defs" c
        WHERE c."id" = p."shipClassId" AND c."key" IN ('NEUTRAL_FREIGHTER_YT1300', 'NEUTRAL_FREIGHTER_YT3100')
          AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p."moduleSelections") s WHERE s->>'slotId' = 'freighter-weapons-1')`,
    );
  }

  async down(): Promise<void> {
    // Stopgap only.
  }
}
