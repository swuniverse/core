import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Standard buildplans are flagged instead of being found by their name: one plan per class and variant carries
 * `isStandard`. Existing plans named "Standard ..." and "Kartograf ..." are flagged (the oldest per class).
 * The standard plan service repeats these statements at start, because the deploy starts the backend before the
 * migrations run; all of them are idempotent.
 */
export const ADMIN_BUILDPLAN_STANDARD_STATEMENTS = [
  `ALTER TABLE "admin_ship_buildplans" ADD COLUMN IF NOT EXISTS "isStandard" boolean NOT NULL DEFAULT false`,
  `ALTER TABLE "admin_ship_buildplans" ADD COLUMN IF NOT EXISTS "variant" character varying(16)`,
  `UPDATE "admin_ship_buildplans" p SET "isStandard" = true
     FROM (SELECT DISTINCT ON (c."shipClassId") c."id" FROM "admin_ship_buildplans" c
            WHERE c."name" LIKE 'Standard %'
              AND NOT EXISTS (SELECT 1 FROM "admin_ship_buildplans" x WHERE x."shipClassId" = c."shipClassId" AND x."isStandard" AND x."variant" IS NULL)
            ORDER BY c."shipClassId", c."id") first
    WHERE p."id" = first."id"`,
  `UPDATE "admin_ship_buildplans" p SET "isStandard" = true, "variant" = 'KARTOGRAF'
     FROM (SELECT DISTINCT ON (c."shipClassId") c."id" FROM "admin_ship_buildplans" c
            WHERE c."name" LIKE 'Kartograf %'
              AND NOT EXISTS (SELECT 1 FROM "admin_ship_buildplans" x WHERE x."shipClassId" = c."shipClassId" AND x."isStandard" AND x."variant" = 'KARTOGRAF')
            ORDER BY c."shipClassId", c."id") first
    WHERE p."id" = first."id"`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_admin_ship_buildplans_standard" ON "admin_ship_buildplans" ("shipClassId", COALESCE("variant", '')) WHERE "isStandard"`,
];

export class AdminBuildplanStandardFlag20261202100000 implements MigrationInterface {
  name = 'AdminBuildplanStandardFlag20261202100000';

  async up(runner: QueryRunner): Promise<void> {
    for (const statement of ADMIN_BUILDPLAN_STANDARD_STATEMENTS) await runner.query(statement);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX IF EXISTS "UQ_admin_ship_buildplans_standard"`);
    await runner.query(`ALTER TABLE "admin_ship_buildplans" DROP COLUMN IF EXISTS "variant"`);
    await runner.query(`ALTER TABLE "admin_ship_buildplans" DROP COLUMN IF EXISTS "isStandard"`);
  }
}
