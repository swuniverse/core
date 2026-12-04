import { MigrationInterface, QueryRunner } from 'typeorm';

/** The Shuttlerampe module is now the Schiffshangar. The code accepts both names, so this only tidies the data. */
export class RenameShuttleRampModule20261204110000 implements MigrationInterface {
  name = 'RenameShuttleRampModule20261204110000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`UPDATE "spacecraft_modules" SET "moduleType" = 'Schiffshangar' WHERE "moduleType" = 'Shuttlerampe'`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`UPDATE "spacecraft_modules" SET "moduleType" = 'Shuttlerampe' WHERE "moduleType" = 'Schiffshangar'`);
  }
}
