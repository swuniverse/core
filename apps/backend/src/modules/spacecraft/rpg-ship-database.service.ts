import { Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isNpcUser } from '../auth/non-npc-users';
import { DATABASE_DISCOVERY, type DatabaseDiscoveryPort } from '../database/database-discovery.port';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { PrestigeService } from '../prestige/prestige.service';
import { RpgShipDatabaseDiscovery } from './entities/rpg-ship-database-discovery.entity';

/** STU `ShowScan` → `checkDatabaseItem($target->getDatabaseId())`: scanning an RPG ship discovers its entry. */
@Injectable()
export class RpgShipDatabaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly prestige: PrestigeService,
    @Optional()
    @Inject(DATABASE_DISCOVERY)
    private readonly databaseDiscovery?: DatabaseDiscoveryPort,
  ) {}

  async discover(userId: number, entry: { id: number; name: string }): Promise<number> {
    const prestige = await this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .insert()
        .into(RpgShipDatabaseDiscovery)
        .values({ userId, entryId: entry.id })
        .orIgnore()
        .returning('id')
        .execute();
      if (!result.raw.length || (await isNpcUser(manager, userId))) return 0;
      await this.prestige.change(
        userId,
        STU_PRESTIGE.DISCOVER_RPG_SHIP,
        `${STU_PRESTIGE.DISCOVER_RPG_SHIP} Ansehen erhalten für die Entdeckung des RPG-Schiffs „${entry.name}“`,
        manager,
      );
      return STU_PRESTIGE.DISCOVER_RPG_SHIP;
    });
    if (prestige > 0) {
      await this.databaseDiscovery?.notify?.({ userId, category: 'RPG_SHIPS', name: entry.name, prestige });
    }
    return prestige;
  }
}
