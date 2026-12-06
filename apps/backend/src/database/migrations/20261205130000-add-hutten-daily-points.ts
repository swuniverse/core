import { MigrationInterface, QueryRunner } from 'typeorm';

/** Hutten-Punkte: einer pro erfülltem Hutten-Auftrag, je 10 ein Freispiel Sabacc. */
export class AddHuttenDailyPoints20261205130000 implements MigrationInterface {
  name = 'AddHuttenDailyPoints20261205130000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "hutten_daily_points" (
        "userId" integer PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
        "points" integer NOT NULL DEFAULT 0,
        "freePlays" integer NOT NULL DEFAULT 0
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "hutten_daily_points"`);
  }
}
