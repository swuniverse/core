import { MigrationInterface, QueryRunner } from 'typeorm';

const clearTransponder = (extra: string) => `CREATE OR REPLACE FUNCTION clear_removed_rpg_transponder() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."rpgPlotId" IS NULL OR NEW."userId" <> OLD."userId" THEN
          NEW."rpgHidden" := false;
          NEW."rpgPlotId" := NULL;${extra}
        END IF;
        RETURN NEW;
      END $$`;

/**
 * STU `condition.disabled`: RPG ships stop at 10 % hull instead of being destroyed.
 * Like STU `RPGShipSystem::deactivate`, removing the transponder ends the state.
 * Millisecond class timestamp: TypeORM orders by the last 13 digits, this must follow RpgTransponder1794877200000.
 */
export class RpgDisabledSpacecraft1796551200000 implements MigrationInterface {
  name = 'RpgDisabledSpacecraft1796551200000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE spacecraft ADD COLUMN IF NOT EXISTS disabled boolean NOT NULL DEFAULT false`);
    await runner.query(clearTransponder('\n          NEW.disabled := false;'));
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(clearTransponder(''));
    await runner.query(`ALTER TABLE spacecraft DROP COLUMN IF EXISTS disabled`);
  }
}
