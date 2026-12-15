import type { EntityManager } from 'typeorm';
import { GAME_DATA_SYNCS } from './game-data-registry';
export { GAME_DATA_SYNCS } from './game-data-registry';
import { readFileSync } from 'node:fs';
import {
  captureGameDataSnapshot,
  defaultGameDataSnapshotPath,
  importGameDataSnapshot,
  readGameDataSnapshot,
} from './game-data-snapshot';

export {
  DB_EXPORT_MARKER,
  writeGameDataYaml,
} from './game-data-yaml';

/**
 * Reads and imports a DB snapshot domain; YAML is an optional archive export (ADR-0010).
 * `import` upserts on the domain key, so running it again changes nothing.
 * `export` writes the same files with the same structure and ordering.
 */
export interface GameDataDomainSync<T = unknown> {
  domain: string;
  /** Tables integration tests keep between tests (filled once by the seed). */
  tables: string[];
  import(manager: EntityManager, data: T): Promise<void>;
  read(manager: EntityManager): Promise<T>;
  export(yamlRoot: string, data: T): Promise<void>;
}

export async function seedGameData(
  manager: EntityManager,
  snapshotFile = defaultGameDataSnapshotPath(),
  syncs = GAME_DATA_SYNCS,
): Promise<void> {
  if (syncs === GAME_DATA_SYNCS) {
    await importGameDataSnapshot(manager, readGameDataSnapshot(snapshotFile));
    return;
  }
  const snapshot = JSON.parse(readFileSync(snapshotFile, 'utf8')) as {
    formatVersion: number;
    domains: Record<string, unknown>;
  };
  if (snapshot.formatVersion !== 1)
    throw new Error('Unbekannte Spieldaten-Snapshotversion');
  for (const sync of syncs) {
    if (!Object.hasOwn(snapshot.domains, sync.domain))
      throw new Error(`Snapshot-Bereich fehlt: ${sync.domain}`);
    await sync.import(manager, snapshot.domains[sync.domain]);
  }
}

export async function exportGameData(
  manager: EntityManager,
  yamlRoot: string,
  domain?: string,
  syncs = GAME_DATA_SYNCS,
): Promise<string[]> {
  const selected = domain ? syncs.filter((s) => s.domain === domain) : syncs;
  if (domain && !selected.length) {
    const known = syncs.map((s) => s.domain).join(', ') || 'keine';
    throw new Error(
      `Unbekannter Spieldaten-Bereich "${domain}" (bekannt: ${known})`,
    );
  }
  const values =
    syncs === GAME_DATA_SYNCS
      ? ((await captureGameDataSnapshot(manager)).domains as Record<
          string,
          unknown
        >)
      : await manager.transaction('REPEATABLE READ', async (transaction) => {
          const data: Record<string, unknown> = {};
          for (const sync of selected)
            data[sync.domain] = await sync.read(transaction);
          return data;
        });
  for (const sync of selected) await sync.export(yamlRoot, values[sync.domain]);
  return selected.map((s) => s.domain);
}
