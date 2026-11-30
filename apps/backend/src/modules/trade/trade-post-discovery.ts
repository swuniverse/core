import { In, type EntityManager } from 'typeorm';
import { TradePostDiscovery } from './entities/trade-post-discovery.entity';
import { TradePost } from './entities/trade-post.entity';

/** Records every active trade post on one of `locationIds` as discovered by `userId`. */
export async function discoverTradePostsAt(
  manager: EntityManager,
  userId: number,
  locationIds: number[],
): Promise<void> {
  if (!locationIds.length) return;
  const posts = await manager.find(TradePost, {
    select: { id: true },
    where: { locationId: In(locationIds), isActive: true },
  });
  if (!posts.length) return;
  await manager
    .createQueryBuilder()
    .insert()
    .into(TradePostDiscovery)
    .values(posts.map((post) => ({ userId, tradePostId: post.id })))
    .orIgnore()
    .execute();
}

/** Posts the viewer knows: own posts, own discoveries and those of alliance members. */
export async function knownTradePostIds(
  manager: EntityManager,
  userId: number,
): Promise<Set<number>> {
  const rows: Array<{ id: number }> = await manager.query(
    `SELECT "id" FROM "trade_posts" WHERE "ownerId" = $1
     UNION
     SELECT d."tradePostId" FROM "trade_post_discoveries" d
     WHERE d."userId" = $1
        OR d."userId" IN (
          SELECT m2."userId" FROM "alliance_memberships" m1
          JOIN "alliance_memberships" m2 ON m2."allianceId" = m1."allianceId"
          WHERE m1."userId" = $1
        )`,
    [userId],
  );
  return new Set(rows.map((row) => Number(row.id)));
}
