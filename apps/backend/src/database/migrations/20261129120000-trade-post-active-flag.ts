import { MigrationInterface, QueryRunner } from 'typeorm';

export class TradePostActiveFlag20261129120000 implements MigrationInterface {
  name = 'TradePostActiveFlag20261129120000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "trade_posts" ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "trade_posts" DROP COLUMN IF EXISTS "isActive"`);
  }
}
