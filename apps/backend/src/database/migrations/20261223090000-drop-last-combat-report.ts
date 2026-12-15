import { MigrationInterface, QueryRunner } from 'typeorm';
export class DropLastCombatReport20261223090000 implements MigrationInterface {
  name = 'DropLastCombatReport1798016400000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE "spacecraft" DROP COLUMN IF EXISTS "lastCombatReport"',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE "spacecraft" ADD COLUMN "lastCombatReport" jsonb',
    );
  }
}
