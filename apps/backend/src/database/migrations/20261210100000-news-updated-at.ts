import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Admin news editing: track the last edit of a news entry.
 * Millisecond class timestamp: must follow CrewEnhancementLog1796810400000.
 */
export class NewsUpdatedAt1796896800000 implements MigrationInterface {
  name = 'NewsUpdatedAt1796896800000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "news" ADD "updatedAt" TIMESTAMP NOT NULL DEFAULT now()`);
    await runner.query(`UPDATE "news" SET "updatedAt" = "createdAt"`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "news" DROP COLUMN "updatedAt"`);
  }
}
