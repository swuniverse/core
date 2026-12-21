import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Before the completions were serialized (06.12.2026), two ticks could finish
 * the same building or terraforming and each stored a colony message. A field
 * finishes once per minute, so a group with the same payload and minute but
 * several tick ids is one event: keep its first message.
 */
export class RemoveDuplicateColonyEventMessages1799312400000 implements MigrationInterface {
  name = 'RemoveDuplicateColonyEventMessages1799312400000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DELETE FROM "messages" m
      USING (
        SELECT "recipientId", "originColonyId", "originPayload",
               date_trunc('minute', "createdAt") AS minute, min(id) AS keep
        FROM "messages"
        WHERE "originKind" = 'COLONY_EVENT'
          AND "originEventType" IN ('BUILDING_FINISHED', 'TERRAFORMING_FINISHED')
          AND "createdAt" < '2026-12-08'
        GROUP BY 1, 2, 3, 4
        HAVING count(DISTINCT "originTickId") > 1
      ) d
      WHERE m."originKind" = 'COLONY_EVENT'
        AND m."originEventType" IN ('BUILDING_FINISHED', 'TERRAFORMING_FINISHED')
        AND m."createdAt" < '2026-12-08'
        AND m."recipientId" = d."recipientId"
        AND m."originColonyId" = d."originColonyId"
        AND m."originPayload" = d."originPayload"
        AND date_trunc('minute', m."createdAt") = d.minute
        AND m.id <> d.keep`);
  }

  async down(): Promise<void> {
    // Deleted duplicates cannot be restored; they carried no information of their own.
  }
}
