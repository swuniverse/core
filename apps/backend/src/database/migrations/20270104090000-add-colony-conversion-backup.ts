import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Alter Stand einer Kolonie vor der Umwandlung in eine SWU-Kolonie (siehe ColonyConversionService). */
export class AddColonyConversionBackup20270104090000 implements MigrationInterface {
  name = 'AddColonyConversionBackup20270104090000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE IF NOT EXISTS "colony_conversion_backups" (
      "colonyId" integer PRIMARY KEY,
      "data" jsonb NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT now()
    )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE IF EXISTS "colony_conversion_backups"');
  }
}
