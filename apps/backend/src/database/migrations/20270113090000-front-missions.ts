import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FrontMissions20270113090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE civil_war_mission (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        system_id integer NOT NULL REFERENCES civil_war_front(system_id) ON DELETE CASCADE,
        game_day date NOT NULL,
        faction smallint NOT NULL CHECK (faction IN (1,2)),
        kind text NOT NULL CHECK (kind IN ('SCAN','SUPPLY')),
        accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        cancelled_at timestamptz
      );
      CREATE UNIQUE INDEX civil_war_personal_mission
        ON civil_war_mission(account_id,game_day,system_id,kind)
        WHERE cancelled_at IS NULL;
    `);
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE civil_war_mission');
  }
}
