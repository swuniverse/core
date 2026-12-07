import { getProductionBoostState, type ProductionBoostState } from '@swuniverse/shared';

/**
 * In-memory Gründungsdaten der Accounts für den Start-Produktionsboost.
 *
 * ColonyStatsService.calculateSummary läuft synchron und kennt nur die Kolonie,
 * deshalb liegt das Gründungsdatum hier vor. Geladen wird beim Start
 * (ProductionBoostService) und bei jedem Haupttick aufgefrischt.
 * Solange nichts geladen ist (Tests, Skripte), gilt kein Boost.
 */
const accountCreatedAt = new Map<number, Date>();
let loaded = false;

export function setProductionBoostAccounts(
  users: Iterable<{ id: number; createdAt: Date | null | undefined }>,
): void {
  for (const user of users) {
    if (user.createdAt) accountCreatedAt.set(user.id, new Date(user.createdAt));
  }
  loaded = true;
}

export function resetProductionBoostAccounts(): void {
  accountCreatedAt.clear();
  loaded = false;
}

/** Boost-Zustand eines Accounts; null ohne Boost. */
export function getProductionBoostForUser(
  userId: number | null | undefined,
  now: Date = new Date(),
): ProductionBoostState | null {
  if (!loaded || userId == null) return null;
  let createdAt = accountCreatedAt.get(userId);
  if (!createdAt) {
    // Nach dem letzten Laden registriert: der Account ist also gerade erst entstanden.
    createdAt = now;
    accountCreatedAt.set(userId, createdAt);
  }
  return getProductionBoostState(createdAt, now);
}
