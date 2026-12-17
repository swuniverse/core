import { Injectable } from '@nestjs/common';
import { getProductionBoostState } from '@swuniverse/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { NO_BALANCE_MODIFIERS, type ColonyBalanceModifiers } from './colony-balance';

/** Lädt die Account-Modifier der Koloniebilanz: Start-Produktionsboost und aktive Kammerjäger-Boosts. */
@Injectable()
export class ColonyBalanceModifiersLoader {
  constructor(private readonly dataSource: DataSource) {}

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
    for (const row of rows) {
      result.set(row.id, {
        productionBoost: getProductionBoostState(row.createdAt, now),
        bugHunterBoosts: row.boosts,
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
