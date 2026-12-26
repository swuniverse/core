import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FrontHistoryIndex20270112090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('CREATE INDEX civil_war_latest ON civil_war_contribution(system_id, id DESC)');
  }
  async down(q: QueryRunner) {
    await q.query('DROP INDEX civil_war_latest');
  }
}
