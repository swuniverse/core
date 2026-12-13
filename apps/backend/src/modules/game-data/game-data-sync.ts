import * as fs from 'node:fs';
import * as path from 'node:path';
import * as yaml from 'js-yaml';
import type { EntityManager, EntitySchema } from 'typeorm';

export const DB_EXPORT_MARKER = 'swu-db-export';

/**
 * Moves one game-data area between its YAML files and the database (ADR-0010).
 * `import` upserts on the domain key, so running it again changes nothing.
 * `export` writes the same files with the same structure and ordering.
 */
export interface GameDataDomainSync {
  domain: string;
  /** Entities the area writes; the CLI registers them, integration tests keep their tables. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entities: Array<(new (...args: any[]) => object) | EntitySchema>;
  import(manager: EntityManager, yamlRoot: string): Promise<void>;
  export(manager: EntityManager, yamlRoot: string): Promise<void>;
}

/** Registered areas in dependency order; filled from sh-AUD-02c on. */
export const GAME_DATA_SYNCS: GameDataDomainSync[] = [];

export async function seedGameData(
  manager: EntityManager,
  yamlRoot: string,
  syncs = GAME_DATA_SYNCS,
): Promise<void> {
  for (const sync of syncs) await sync.import(manager, yamlRoot);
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
    throw new Error(`Unbekannter Spieldaten-Bereich "${domain}" (bekannt: ${known})`);
  }
  for (const sync of selected) await sync.export(manager, yamlRoot);
  return selected.map((s) => s.domain);
}

export function readGameDataYaml<T>(yamlRoot: string, file: string): T {
  return yaml.load(fs.readFileSync(path.join(yamlRoot, file), 'utf-8')) as T;
}

/** Writes an exported file; `generatedFrom` comes first like in the imported files. */
export function writeGameDataYaml(
  yamlRoot: string,
  file: string,
  body: Record<string, unknown>,
): void {
  const content = yaml.dump(
    Object.assign({ generatedFrom: DB_EXPORT_MARKER }, body, {
      generatedFrom: DB_EXPORT_MARKER,
    }),
    { lineWidth: -1, noRefs: true },
  );
  fs.writeFileSync(path.join(yamlRoot, file), content);
}
