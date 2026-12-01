import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ship classes carry their build mode (HULL, MODULE, DROID, WRECK) and size (0..6). The values come from
 * game-data and are written by the class seeder at start; the columns only need to exist.
 */
export class ShipClassBuildModeSize20261201140000 implements MigrationInterface {
  name = 'ShipClassBuildModeSize20261201140000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "ship_class_defs" ADD COLUMN IF NOT EXISTS "buildMode" character varying(16) NOT NULL DEFAULT 'MODULE'`);
    await runner.query(`ALTER TABLE "ship_class_defs" ADD COLUMN IF NOT EXISTS "sizeClass" integer NOT NULL DEFAULT 1`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "ship_class_defs" DROP COLUMN IF EXISTS "sizeClass"`);
    await runner.query(`ALTER TABLE "ship_class_defs" DROP COLUMN IF EXISTS "buildMode"`);
  }
}
