import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isNpcUser } from '../auth/non-npc-users';
import { DATABASE_DISCOVERY, type DatabaseDiscoveryPort } from '../database/database-discovery.port';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { PrestigeService } from '../prestige/prestige.service';
import { TradePostDatabaseEntry } from './entities/trade-post-database-entry.entity';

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
}
