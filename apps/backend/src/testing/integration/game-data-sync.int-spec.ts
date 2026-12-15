import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { DataSource, EntityManager } from 'typeorm';
import {
  exportGameData,
  GameDataDomainSync,
  seedGameData,
  writeGameDataYaml,
} from '../../modules/game-data/game-data-sync';
import { connectIntegrationDatabase } from './database';

type Row = { key: string; level: number; label: string | null };
const FILE = 'test-items.yaml';
const DATA = {
  items: [
    { key: 'alpha', level: 2, label: 'Alpha' },
    { key: 'beta', level: 1, label: null },
  ],
};
const SNAPSHOT = {
  formatVersion: 1,
  schemaVersion: 1,
  domains: { test_item: DATA },
};

// Test area on a scratch table: upsert on `key`, export sorted by `key` like the file.
const testSync: GameDataDomainSync<typeof DATA> = {
  domain: 'test_item',
  tables: [],
  async import(manager: EntityManager, { items }) {
    for (const row of items) {
      await manager.query(
        `INSERT INTO game_data_sync_test (key, level, label) VALUES ($1, $2, $3)
         ON CONFLICT (key) DO UPDATE SET level = EXCLUDED.level, label = EXCLUDED.label
         WHERE (game_data_sync_test.level, game_data_sync_test.label)
           IS DISTINCT FROM (EXCLUDED.level, EXCLUDED.label)`,
        [row.key, row.level, row.label],
      );
    }
  },
  async read(manager: EntityManager) {
    const items: Row[] = await manager.query(
      'SELECT key, level, label FROM game_data_sync_test ORDER BY key',
    );
    return { items };
  },
  async export(root, data) {
    writeGameDataYaml(root, FILE, data);
  },
};

describe('Game data import/export (PostgreSQL)', () => {
  let source: DataSource;
  let root: string;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    await source.query(
      `CREATE TABLE game_data_sync_test (key varchar PRIMARY KEY, level int NOT NULL, label varchar)`,
    );
  });
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'swu-game-data-'));
    writeFileSync(join(root, 'snapshot.json'), JSON.stringify(SNAPSHOT));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  afterAll(async () => {
    await source?.query('DROP TABLE IF EXISTS game_data_sync_test');
    await source?.destroy();
  });

  const rows = () =>
    source.query(
      'SELECT key, level, label, xmin FROM game_data_sync_test ORDER BY key',
    );

  it('imports repeatably without changing rows', async () => {
    await source.transaction((m) =>
      seedGameData(m, join(root, 'snapshot.json'), [testSync]),
    );
    const first = await rows();
    await source.transaction((m) =>
      seedGameData(m, join(root, 'snapshot.json'), [testSync]),
    );

    expect(first.map((r: Row) => r.key)).toEqual(['alpha', 'beta']);
    // Unchanged xmin: the second run wrote no row versions.
    expect(await rows()).toEqual(first);
  });

  it('exports an explicitly imported JSON snapshot as an optional YAML archive', async () => {
    await source.transaction((m) =>
      seedGameData(m, join(root, 'snapshot.json'), [testSync]),
    );
    expect(
      await exportGameData(source.manager, root, 'test_item', [testSync]),
    ).toEqual(['test_item']);

    const exported = readFileSync(join(root, FILE), 'utf-8');
    expect(exported.startsWith('generatedFrom: swu-db-export\n')).toBe(true);
    expect(yaml.load(exported)).toEqual({
      ...DATA,
      generatedFrom: 'swu-db-export',
    });
  });

  it('rejects an unknown export domain', async () => {
    await expect(
      exportGameData(source.manager, root, 'nope', [testSync]),
    ).rejects.toThrow(
      'Unbekannter Spieldaten-Bereich "nope" (bekannt: test_item)',
    );
  });
});
