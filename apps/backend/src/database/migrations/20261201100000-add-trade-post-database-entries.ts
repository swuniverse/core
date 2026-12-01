import { MigrationInterface, QueryRunner } from 'typeorm';

/** Trade post database entries (STU category 3); existing players get none (PO N4). */
export class AddTradePostDatabaseEntries20261201100000 implements MigrationInterface {
  name = 'AddTradePostDatabaseEntries20261201100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "trade_post_database_entries" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "tradePostId" integer NOT NULL,
        "discoveredAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trade_post_database_entries_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_trade_post_database_entries_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_trade_post_database_entries_post" FOREIGN KEY ("tradePostId") REFERENCES "trade_posts"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "IDX_trade_post_database_entries_user_post" ON "trade_post_database_entries" ("userId", "tradePostId")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "trade_post_database_entries"');
  }
}
