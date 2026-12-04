import { MigrationInterface, QueryRunner } from 'typeorm';

/** Marker for the one-off top-up of the standard plans with ship hangars (see StandardPlanService). */
export class AdminBuildplanHangarTopUp20261204120000 implements MigrationInterface {
  name = 'AdminBuildplanHangarTopUp20261204120000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "admin_ship_buildplans" ADD COLUMN IF NOT EXISTS "hangarTopUp" boolean NOT NULL DEFAULT false`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "admin_ship_buildplans" DROP COLUMN IF EXISTS "hangarTopUp"`);
  }
}
