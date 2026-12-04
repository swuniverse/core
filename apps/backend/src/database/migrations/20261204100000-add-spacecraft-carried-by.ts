import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ship hangar: a carried ship stays a full ship row (hull, cargo, crew, own hangar) and points at its carrier.
 * Its location always equals the carrier's, queries for ships on a field skip rows with a carrier.
 * SET NULL is only a safety net, the destruction service decides who escapes.
 */
export class AddSpacecraftCarriedBy20261204100000 implements MigrationInterface {
  name = 'AddSpacecraftCarriedBy20261204100000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "spacecraft" ADD COLUMN IF NOT EXISTS "carriedById" integer`);
    await runner.query(
      `DO $$ BEGIN
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_spacecraft_carried_by') THEN
           ALTER TABLE "spacecraft" ADD CONSTRAINT "FK_spacecraft_carried_by"
             FOREIGN KEY ("carriedById") REFERENCES "spacecraft"("id") ON DELETE SET NULL;
         END IF;
       END $$`,
    );
    await runner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_spacecraft_carried_by" ON "spacecraft" ("carriedById") WHERE "carriedById" IS NOT NULL`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX IF EXISTS "IDX_spacecraft_carried_by"`);
    await runner.query(`ALTER TABLE "spacecraft" DROP CONSTRAINT IF EXISTS "FK_spacecraft_carried_by"`);
    await runner.query(`ALTER TABLE "spacecraft" DROP COLUMN IF EXISTS "carriedById"`);
  }
}
