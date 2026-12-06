import type { EntityManager } from 'typeorm';

/** Die Zeitware verfällt mit dem Auftrag: aus allen Schiffen des Spielers (inklusive `cargoUsed`) und dem Handelskonto. */
export async function deleteWareEverywhere(
  manager: EntityManager,
  userId: number,
  commodityId: number,
): Promise<void> {
  await manager.query(
    `UPDATE spacecraft s SET "cargoUsed" = GREATEST(0, s."cargoUsed" - c.amount)
     FROM cargo_items c WHERE c."spacecraftId" = s.id AND s."userId" = $1 AND c."commodityId" = $2`,
    [userId, commodityId],
  );
  await manager.query(
    `DELETE FROM cargo_items c USING spacecraft s WHERE c."spacecraftId" = s.id AND s."userId" = $1 AND c."commodityId" = $2`,
    [userId, commodityId],
  );
  await manager.query(
    `DELETE FROM trade_account_storage WHERE "userId" = $1 AND "commodityId" = $2`,
    [userId, commodityId],
  );
}

/**
 * Zeilen aus dem Ergebnis von `query()`. Bei `UPDATE/DELETE ... RETURNING` liefert TypeORM (Postgres) `[Zeilen, Anzahl]`,
 * bei `SELECT` direkt die Zeilen.
 */
export function returnedRows<T = unknown>(result: unknown): T[] {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
    return result[0] as T[];
  }
  return Array.isArray(result) ? (result as T[]) : [];
}
