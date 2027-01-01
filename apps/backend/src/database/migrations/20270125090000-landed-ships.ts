import type { MigrationInterface, QueryRunner } from 'typeorm';

/** A landed ship lies in the storage or hold as its hull good; these columns keep what makes it that very ship. */
export class LandedShips1800864000000 implements MigrationInterface {
  name = 'LandedShips1800864000000';

  async up(q: QueryRunner): Promise<void> {
    for (const table of ['colony_storage', 'cargo_items'])
      await q.query(`ALTER TABLE ${table} ADD COLUMN "landedShips" jsonb NOT NULL DEFAULT '[]'::jsonb`);
  }

  async down(q: QueryRunner): Promise<void> {
    for (const table of ['cargo_items', 'colony_storage'])
      await q.query(`ALTER TABLE ${table} DROP COLUMN "landedShips"`);
  }
}
