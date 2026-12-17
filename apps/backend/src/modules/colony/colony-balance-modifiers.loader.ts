import { Injectable } from '@nestjs/common';
import { getProductionBoostState } from '@swuniverse/shared';
import { DataSource, In, type EntityManager } from 'typeorm';
import { GameDataService } from '../game-data/game-data.service';
import {
  accountLifeStandard,
  NO_BALANCE_MODIFIERS,
  NO_LIFE_STANDARD,
  type ColonyBalanceModifiers,
} from './colony-balance';
import { Colony } from './entities/colony.entity';

/**
 * Lädt die Account-Modifier der Koloniebilanz: Start-Produktionsboost, aktive Kammerjäger-Boosts und den
 * gepoolten Lebensstandard. Einmal je Account: im Haupttick also mit dem Stand aller Kolonien vor dem Tick.
 */
@Injectable()
export class ColonyBalanceModifiersLoader {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
  ) {}

  /** Eine Abfrage für alle Accounts; unbekannte oder fehlende Accounts erhalten keine Boosts. */
  async forUsers(
    userIds: Iterable<number>,
    now: Date = new Date(),
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<number, ColonyBalanceModifiers>> {
    const ids = [...new Set(userIds)];
    const result = new Map<number, ColonyBalanceModifiers>();
    if (ids.length === 0) return result;
    const rows: Array<{ id: number; createdAt: Date | null; boosts: number }> = await manager.query(
      `SELECT u."id", u."createdAt",
              (SELECT COUNT(*)::int FROM "bug_hunter_boosts" b
                WHERE b."userId" = u."id" AND b."expiresAt" > $2) AS "boosts"
         FROM "users" u WHERE u."id" = ANY($1)`,
      [ids, now],
    );
    const colonies = await manager.getRepository(Colony).find({
      where: { userId: In(ids), isAbandoned: false },
      relations: ['fields', 'changeable', 'stats'],
    });
    for (const row of rows) {
      const own = colonies.filter((colony) => colony.userId === row.id);
      result.set(row.id, {
        productionBoost: getProductionBoostState(row.createdAt, now),
        bugHunterBoosts: row.boosts,
        lifeStandard: own.length > 0 ? accountLifeStandard(this.gameData, own) : NO_LIFE_STANDARD,
      });
    }
    return result;
  }

  async forUser(
    userId: number | null | undefined,
    now: Date = new Date(),
    manager?: EntityManager,
  ): Promise<ColonyBalanceModifiers> {
    if (userId == null) return NO_BALANCE_MODIFIERS;
    return (await this.forUsers([userId], now, manager)).get(userId) ?? NO_BALANCE_MODIFIERS;
  }
}
