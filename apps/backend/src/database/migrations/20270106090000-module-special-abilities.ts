import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * STU `stu_modules_specials`: a module's special ability is a stored property, not
 * its name (ADR 0010). Matrixsensoren carry STU's MATRIX_SENSOR (8), which gives
 * the ship its matrix scanner when it is built or retrofitted.
 */
export class ModuleSpecialAbilities1799226000000 implements MigrationInterface {
  name = 'ModuleSpecialAbilities1799226000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "module_defs" ADD COLUMN "specialAbility" text`);
    await runner.query(
      `UPDATE "module_defs" SET "specialAbility" = 'MATRIX_SENSOR' WHERE "name" = 'Matrixsensoren'`,
    );
    // Ships that already carry the module keep the system they had derived from its name.
    await runner.query(
      `UPDATE "spacecraft" s
       SET "runtimeSystems" = COALESCE(s."runtimeSystems", '{}'::jsonb)
         || jsonb_build_object('MATRIX_SCANNER', jsonb_build_object('active', false, 'cooldown', 0, 'integrity', m.integrity))
       FROM (
         SELECT sm."spacecraftId", max(sm.integrity) AS integrity
         FROM "spacecraft_modules" sm
         JOIN "module_defs" d ON d."name" = sm."moduleType" AND d."specialAbility" = 'MATRIX_SENSOR'
         GROUP BY sm."spacecraftId"
       ) m
       WHERE m."spacecraftId" = s.id AND NOT (COALESCE(s."runtimeSystems", '{}'::jsonb) ? 'MATRIX_SCANNER')`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "module_defs" DROP COLUMN "specialAbility"`);
  }
}
