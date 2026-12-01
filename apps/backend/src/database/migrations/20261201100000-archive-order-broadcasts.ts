import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Orders are archived in the system messages when a player acknowledges them. This adds the orders
 * that were acknowledged before the archive existed; the delivery key is the one the service uses.
 */
export class ArchiveOrderBroadcasts20261201100000 implements MigrationInterface {
  name = 'ArchiveOrderBroadcasts20261201100000';

  async up(runner: QueryRunner): Promise<void> {
    // TypeORM orders by the class name's last 13 digits, so WinterEvent1795780800000 (which adds this
    // column) runs after this migration on a fresh database.
    await runner.query(
      `ALTER TABLE "order_broadcasts" ADD COLUMN IF NOT EXISTS "targetFaction" varchar(32)`,
    );
    await runner.query(`
      INSERT INTO "messages" ("senderId", "recipientId", "body", "isRead", "isSystem", "folder", "deliveryKey", "createdAt")
      SELECT a."userId", a."userId", 'Order 66:' || E'\\n' || b."message", true, true, 'SYSTEM',
             'order-broadcast:' || b."id" || ':' || a."userId", b."createdAt"
      FROM "order_broadcast_acks" a
      JOIN "order_broadcasts" b ON b."id" = a."broadcastId"
      JOIN "users" u ON u."id" = a."userId"
      WHERE (b."targetUserId" IS NULL OR b."targetUserId" = a."userId")
        AND (b."targetFaction" IS NULL OR b."targetFaction" = u."faction")
      ON CONFLICT DO NOTHING
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DELETE FROM "messages" WHERE "deliveryKey" LIKE 'order-broadcast:%'`);
  }
}
