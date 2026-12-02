import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * tmw-AUD-06a: when a post owner last changed the license price (STU `TradeLicenseInfo.date`).
 * Existing conditions have no change history, so they start at the migration time.
 */
export class AddTradeLicenseConditionChangedAt20261202160000 implements MigrationInterface {
  name = 'AddTradeLicenseConditionChangedAt20261202160000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE trade_license_conditions ADD COLUMN "changedAt" timestamp NOT NULL DEFAULT now()`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE trade_license_conditions DROP COLUMN "changedAt"`);
  }
}
