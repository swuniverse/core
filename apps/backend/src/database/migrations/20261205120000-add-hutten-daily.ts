import { MigrationInterface, QueryRunner } from 'typeorm';

/** Daily-Event "Auftrag des Hutten": Tagesziehung und Aufträge der Spieler. */
export class AddHuttenDaily20261205120000 implements MigrationInterface {
  name = 'AddHuttenDaily20261205120000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE "hutten_daily_draws" (
        "id" SERIAL PRIMARY KEY,
        "drawDay" varchar(10) NOT NULL,
        "missionKey" varchar(64) NOT NULL,
        "expiresAt" timestamptz NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_hutten_daily_draws_day" ON "hutten_daily_draws" ("drawDay")`,
    );
    await runner.query(`
      CREATE TABLE "hutten_daily_assignments" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "drawId" integer NOT NULL REFERENCES "hutten_daily_draws"("id") ON DELETE CASCADE,
        "missionKey" varchar(64) NOT NULL,
        "status" varchar(16) NOT NULL,
        "params" jsonb NOT NULL DEFAULT '{}',
        "acceptedAt" timestamptz,
        "finishedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_hutten_daily_assignments_status"
          CHECK ("status" IN ('OFFERED','ACCEPTED','DECLINED','COMPLETED','FAILED','EXPIRED'))
      )
    `);
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_hutten_daily_assignments_user_draw" ON "hutten_daily_assignments" ("userId", "drawId")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_hutten_daily_assignments_draw_status" ON "hutten_daily_assignments" ("drawId", "status")`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "hutten_daily_assignments"`);
    await runner.query(`DROP TABLE "hutten_daily_draws"`);
  }
}
