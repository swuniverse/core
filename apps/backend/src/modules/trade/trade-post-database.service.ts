import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isNpcUser } from '../auth/non-npc-users';
import { User } from '../auth/user.entity';
import { DATABASE_DISCOVERY, type DatabaseDiscoveryPort } from '../database/database-discovery.port';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { PrestigeService } from '../prestige/prestige.service';
import { TradePostDatabaseEntry } from './entities/trade-post-database-entry.entity';
import { TradePost } from './entities/trade-post.entity';
import { SUPPLY_FACTION } from './trade-faction-shop.service';

/** STU `ShowTradeMenu` → `checkDatabaseItem`: the first trade menu at a post makes its database entry. */
@Injectable()
export class TradePostDatabaseService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    @Optional()
    @Inject(DATABASE_DISCOVERY)
    private readonly databaseDiscovery?: DatabaseDiscoveryPort,
  ) {}

  async discover(userId: number, post: { id: number; name: string }): Promise<number> {
    const prestige = await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .insert()
        .into(TradePostDatabaseEntry)
        .values({ userId, tradePostId: post.id })
        .orIgnore()
        .returning('id')
        .execute();
      if (!result.raw.length || (await isNpcUser(manager, userId))) return 0;
      await this.prestige.change(
        userId,
        STU_PRESTIGE.DISCOVER_TRADE_POST,
        `${STU_PRESTIGE.DISCOVER_TRADE_POST} Ansehen erhalten für die Entdeckung des Handelspostens „${post.name}“`,
        manager,
      );
      return STU_PRESTIGE.DISCOVER_TRADE_POST;
    });
    if (prestige > 0) {
      await this.databaseDiscovery?.notify?.({ userId, category: 'TRADE_POSTS', name: post.name, prestige });
    }
    return prestige;
  }

  /**
   * SWU: the other faction cannot dock at a supply post, so scanning its station records the post instead.
   * Own-faction, Hutt and player posts still need the trade menu.
   */
  async discoverEnemySupplyPost(userId: number, stationId: number): Promise<number> {
    const manager = this.dataSource.manager;
    const post = await manager.findOneBy(TradePost, { stationId, isActive: true });
    if (!post?.ownerId) return 0;
    const [scanner, owner] = await Promise.all([
      manager.findOne(User, { where: { id: userId }, select: { id: true, faction: true } }),
      manager.findOne(User, { where: { id: post.ownerId }, select: { id: true, npcKey: true } }),
    ]);
    const postFaction = owner?.npcKey ? SUPPLY_FACTION[owner.npcKey] : undefined;
    if (!postFaction || !scanner?.faction || postFaction === scanner.faction) return 0;
    return this.discover(userId, post);
  }
}
