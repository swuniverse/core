import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGameDataChanges20261220090000 implements MigrationInterface {
  name = 'AddGameDataChanges20261220090000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "game_data_changes" (
        "id" SERIAL PRIMARY KEY,
        "adminUserId" integer REFERENCES "users"("id") ON DELETE SET NULL,
        "changedAt" timestamptz NOT NULL DEFAULT now(),
        "domain" varchar(32) NOT NULL,
        "entityKey" varchar(128) NOT NULL,
        "action" varchar(8) NOT NULL CHECK ("action" IN ('CREATE', 'UPDATE', 'DELETE')),
        "before" jsonb,
        "after" jsonb
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_game_data_changes_domain_key_time" ON "game_data_changes" ("domain", "entityKey", "changedAt")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "game_data_changes"`);
  }
}
