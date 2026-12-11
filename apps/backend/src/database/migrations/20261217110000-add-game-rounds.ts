import { MigrationInterface, QueryRunner } from 'typeorm';

/** Game rounds and their statistics (STU `stu_game_turns`, `stu_game_turn_stats`). */
export class AddGameRounds20261217110000 implements MigrationInterface {
  name = 'AddGameRounds20261217110000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE game_rounds (
      number integer PRIMARY KEY,
      "startedAt" timestamptz NOT NULL,
      "endedAt" timestamptz)`);
    await q.query(
      `CREATE UNIQUE INDEX "UQ_game_rounds_open" ON game_rounds (("endedAt" IS NULL)) WHERE "endedAt" IS NULL`,
    );
    await q.query(`CREATE TABLE game_round_stats (
      "roundNumber" integer PRIMARY KEY REFERENCES game_rounds(number) ON DELETE CASCADE,
      "userCount" integer NOT NULL,
      "logins24h" integer NOT NULL,
      "inactiveCount" integer NOT NULL,
      "vacationCount" integer NOT NULL,
      "shipCount" integer NOT NULL,
      "shipCountManned" integer NOT NULL,
      "shipCountNpc" integer NOT NULL,
      "holonetPostCount" integer NOT NULL,
      "flightSignatures24h" integer NOT NULL,
      "flightSignaturesSystem24h" integer NOT NULL,
      "newMessageCount" integer NOT NULL)`);
    await q.query(`INSERT INTO game_rounds (number, "startedAt") VALUES (1, now())`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE game_round_stats`);
    await q.query(`DROP TABLE game_rounds`);
  }
}
