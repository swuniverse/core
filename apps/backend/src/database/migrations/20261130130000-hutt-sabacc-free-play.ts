import { MigrationInterface, QueryRunner } from 'typeorm';

const MESSAGE =
  'Willst du nicht dein Glück beim Sabacc versuchen? Oder hast du etwa Angst, ein paar Credits zu verlieren? Sei kein feiger Gungan und zeig ein bisschen Mut! Setz dich zu uns an den Tisch und misch die Karten. Wer weiß, vielleicht ist das Glück ja auf deiner Seite! Die erste Runde geht auf mich!';

/** Free Sabacc card of the Hutt Cartel for everyone who holds a Hutt license today. */
export class HuttSabaccFreePlay20261130130000 implements MigrationInterface {
  name = 'HuttSabaccFreePlay20261130130000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "order_broadcasts" ADD COLUMN "senderNpcKey" character varying(32)`);
    await queryRunner.query(`
      CREATE TABLE "lottery_free_plays" (
        "userId" integer PRIMARY KEY,
        "period" character varying(7) NOT NULL,
        "grantedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "FK_lottery_free_plays_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`
      CREATE TEMP TABLE "hutt_licensees" ON COMMIT DROP AS
      SELECT DISTINCT l."userId"
      FROM "trade_licenses" l
      JOIN "users" u ON u."id" = l."userId" AND u."isNpc" = false
      WHERE l."expiresAt" > now()
        AND l."tradePostId" = (
          SELECT p."id" FROM "trade_posts" p
          JOIN "users" o ON o."id" = p."ownerId" AND o."npcKey" = 'HUTT_CARTEL'
          ORDER BY p."id" LIMIT 1
        )
    `);
    await queryRunner.query(`
      INSERT INTO "lottery_free_plays" ("userId", "period")
      SELECT "userId", to_char(now() AT TIME ZONE 'Europe/Berlin', 'YYYY.MM') FROM "hutt_licensees"
    `);
    await queryRunner.query(`
      INSERT INTO "lottery_tickets" ("userId", "period")
      SELECT "userId", to_char(now() AT TIME ZONE 'Europe/Berlin', 'YYYY.MM') FROM "hutt_licensees"
    `);
    await queryRunner.query(
      `INSERT INTO "order_broadcasts" ("message", "targetUserId", "senderNpcKey")
       SELECT $1, "userId", 'HUTT_CARTEL' FROM "hutt_licensees"`,
      [MESSAGE],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "lottery_free_plays"');
    await queryRunner.query('ALTER TABLE "order_broadcasts" DROP COLUMN "senderNpcKey"');
  }
}
