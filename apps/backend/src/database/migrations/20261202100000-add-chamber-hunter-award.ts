import { MigrationInterface, QueryRunner } from 'typeorm';
import { factionAwardRows } from '../../modules/awards/faction-awards';

const PLAYER_ID = 16;

/**
 * Admin award "Kammerjäger" (bug hunter of the month): +5 % Doonium/Kunststoff/Durastahl production for 30
 * days, stackable. Creates the award, the boost table and grants today's award to player 16 (order 66 to all).
 */
export class AddChamberHunterAward20261202100000 implements MigrationInterface {
  name = 'AddChamberHunterAward20261202100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "bug_hunter_boosts" (
        "id" SERIAL PRIMARY KEY,
        "userId" integer NOT NULL,
        "startsAt" TIMESTAMP NOT NULL DEFAULT now(),
        "expiresAt" TIMESTAMP NOT NULL,
        CONSTRAINT "FK_bug_hunter_boosts_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(`CREATE INDEX "IDX_bug_hunter_boosts_user_expires" ON "bug_hunter_boosts" ("userId", "expiresAt")`);
    for (const row of factionAwardRows('CHAMBER_HUNTER')) {
      await queryRunner.query(
        `INSERT INTO "awards" ("key", "description", "image", "prestige", "isNpc")
         VALUES ($1, $2, $3, $4, false)
         ON CONFLICT ("key") DO UPDATE SET "description" = EXCLUDED."description",
           "image" = EXCLUDED."image", "prestige" = EXCLUDED."prestige"`,
        [row.key, row.description, row.image, row.prestige],
      );
    }

    // `*`: on a fresh database "displayName" comes later (AddUserDisplayNameAvatar1752667200000 sorts after this one).
    const users: Array<{ id: number; username: string; displayName?: string | null; faction: string | null }> =
      await queryRunner.query(`SELECT * FROM "users" WHERE "id" = $1`, [PLAYER_ID]);
    const user = users[0];
    if (!user) return; // fresh/dev database without that player
    const key = user.faction === 'GALACTIC_EMPIRE' ? 'CHAMBER_HUNTER_EMPIRE' : 'CHAMBER_HUNTER_REBEL';
    await queryRunner.query(
      `INSERT INTO "user_awards" ("userId", "awardKey", "count") VALUES ($1, $2, 1)
       ON CONFLICT ("userId", "awardKey") DO UPDATE SET "count" = "user_awards"."count" + 1`,
      [user.id, key],
    );
    await queryRunner.query(`INSERT INTO "bug_hunter_boosts" ("userId", "expiresAt") VALUES ($1, now() + interval '30 days')`, [user.id]);
    const name = user.displayName?.trim() || user.username;
    await queryRunner.query(`INSERT INTO "order_broadcasts" ("message") VALUES ($1)`, [
      `Danke ${name} für deine Suche nach Bugs! Du hast diesen Monat mit Abstand die meisten gefunden!\n[[effect]]Effekt: 30 Tage +5 % auf die Produktion von Doonium, Kunststoff und Durastahl`,
    ]);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "user_awards" WHERE "awardKey" IN ('CHAMBER_HUNTER_REBEL', 'CHAMBER_HUNTER_EMPIRE')`);
    await queryRunner.query(`DELETE FROM "awards" WHERE "key" IN ('CHAMBER_HUNTER_REBEL', 'CHAMBER_HUNTER_EMPIRE')`);
    await queryRunner.query(`DROP TABLE "bug_hunter_boosts"`);
  }
}
