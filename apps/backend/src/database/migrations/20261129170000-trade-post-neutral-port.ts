import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Neutral ports: no automatic combat on their field. The Hutt trade post (now "The Roost")
 * is the first one; the seed keeps it flagged and renames the existing row.
 */
export class TradePostNeutralPort20261129170000 implements MigrationInterface {
  name = 'TradePostNeutralPort20261129170000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "trade_posts" ADD COLUMN IF NOT EXISTS "isNeutralPort" boolean NOT NULL DEFAULT false`);
    await runner.query(`UPDATE "trade_posts" SET "isNeutralPort" = true WHERE "name" IN ('Hutten-Handelsposten', 'The Roost')`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "trade_posts" DROP COLUMN IF EXISTS "isNeutralPort"`);
  }
}
