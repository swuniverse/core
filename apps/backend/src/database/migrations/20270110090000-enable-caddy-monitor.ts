import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EnableCaddyMonitor20270110090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    if (process.env.MULTI_ACCOUNT_IP !== 'true' || !process.env.MULTI_ACCOUNT_TRUSTED_PROXIES) return;
    await q.query(`
      WITH activated AS (
        UPDATE ma_config SET enabled=true
        WHERE NOT enabled AND NOT EXISTS (SELECT FROM ma_log WHERE action='Regeln')
        RETURNING id
      )
      INSERT INTO ma_log(action,note)
      SELECT 'Aktivierung', 'Caddy-Deployment aktiviert die Erfassung' FROM activated
    `);
  }
  async down(q: QueryRunner) {
    await q.query(`
      UPDATE ma_config SET enabled=false
      WHERE EXISTS (SELECT FROM ma_log WHERE action='Aktivierung')
      AND NOT EXISTS (SELECT FROM ma_log WHERE action='Regeln');
      DELETE FROM ma_log WHERE action='Aktivierung'
    `);
  }
}
