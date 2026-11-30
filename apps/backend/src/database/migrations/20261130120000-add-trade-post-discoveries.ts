import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTradePostDiscoveries20261130120000 implements MigrationInterface {
  name = 'AddTradePostDiscoveries20261130120000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "trade_post_discoveries" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "tradePostId" integer NOT NULL,
        "discoveredAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trade_post_discoveries_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_trade_post_discoveries_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_trade_post_discoveries_post" FOREIGN KEY ("tradePostId") REFERENCES "trade_posts"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      'CREATE UNIQUE INDEX "IDX_trade_post_discoveries_user_post" ON "trade_post_discoveries" ("userId", "tradePostId")',
    );
    // A license holder has been at the post.
    await queryRunner.query(`
      INSERT INTO "trade_post_discoveries" ("userId", "tradePostId")
      SELECT DISTINCT "userId", "tradePostId" FROM "trade_licenses"
      ON CONFLICT DO NOTHING
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "trade_post_discoveries"');
  }
}
