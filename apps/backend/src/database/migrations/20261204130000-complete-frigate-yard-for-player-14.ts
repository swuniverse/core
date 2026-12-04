import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Admin grant (PO 2026-12-04): player 14 gets the faction's Fregattenwerft research as completed.
 * The tech carries no award, ship reward or gift ship, so only the research row changes.
 * No-op where player 14 does not exist or belongs to another faction.
 */
const PLAYER_ID = 14;
const FRIGATE_YARD: Record<string, number> = {
  REBEL_ALLIANCE: 275201,
  GALACTIC_EMPIRE: 275203,
};
const EFFORT = 10;
const COMMODITY_ID = 1701;

export class CompleteFrigateYardForPlayer141796389200000 implements MigrationInterface {
  name = 'CompleteFrigateYardForPlayer141796389200000';

  async up(runner: QueryRunner): Promise<void> {
    const [user] = await runner.query(`SELECT "faction" FROM "users" WHERE "id" = $1`, [PLAYER_ID]);
    const techId = user ? FRIGATE_YARD[user.faction] : undefined;
    if (!techId) return;
    const [previous] = await runner.query(
      `SELECT "status" FROM "research" WHERE "userId" = $1 AND "techId" = $2`,
      [PLAYER_ID, techId],
    );

    await runner.query(
      `
      INSERT INTO "research"
        ("userId", "techId", "status", "progress", "spentPoints", "remainingPoints",
         "sourceCommodityId", "completedAt")
      VALUES ($1, $2, 'COMPLETED', $3, $3, 0, $4, now())
      ON CONFLICT ("userId", "techId") DO UPDATE SET
        "status" = 'COMPLETED',
        "progress" = $3,
        "spentPoints" = GREATEST("research"."spentPoints", $3),
        "remainingPoints" = 0,
        "sourceCommodityId" = $4,
        "completedAt" = COALESCE("research"."completedAt", now()),
        "finishesAt" = NULL,
        "queuePosition" = NULL,
        "blockedReason" = NULL,
        "targetTechId" = NULL,
        "lastAdvancedAt" = NULL
      WHERE "research"."status" <> 'COMPLETED'
    `,
      [PLAYER_ID, techId, EFFORT, COMMODITY_ID],
    );

    // Only when the yard sat in the queue: let the next research start, then close the gap.
    if (!['QUEUED', 'IN_PROGRESS'].includes(previous?.status)) return;
    if (previous.status === 'IN_PROGRESS') {
      await runner.query(
        `
        UPDATE "research" SET "status" = 'IN_PROGRESS', "queuePosition" = NULL
         WHERE "id" = (SELECT "id" FROM "research"
                        WHERE "userId" = $1 AND "status" = 'QUEUED'
                        ORDER BY "queuePosition", "id" LIMIT 1)
           AND NOT EXISTS (SELECT 1 FROM "research" WHERE "userId" = $1 AND "status" = 'IN_PROGRESS')
      `,
        [PLAYER_ID],
      );
    }
    await runner.query(
      `
      UPDATE "research" r SET "queuePosition" = q.position
        FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "queuePosition", "id") AS position
                FROM "research" WHERE "userId" = $1 AND "status" = 'QUEUED') q
       WHERE r."id" = q."id"
    `,
      [PLAYER_ID],
    );
  }

  async down(): Promise<void> {
    // Granted research is player progress.
  }
}
