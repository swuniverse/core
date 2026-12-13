import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { DataSource, EntityManager } from 'typeorm';
import {
  exportGameData,
  GameDataDomainSync,
  readGameDataYaml,
  seedGameData,
  writeGameDataYaml,
} from '../../modules/game-data/game-data-sync';
import { connectIntegrationDatabase } from './database';

type Row = { key: string; level: number; label: string | null };
const FILE = 'test-items.yaml';
const SOURCE = `generatedFrom: stu.dump:test
items:
  - key: alpha
    level: 2
    label: Alpha
  - key: beta
    level: 1
    label: null
`;

// Test area on a scratch table: upsert on `key`, export sorted by `key` like the file.
const testSync: GameDataDomainSync = {
  domain: 'test_item',
  entities: [],
  async import(manager: EntityManager, root: string) {
    const { items } = readGameDataYaml<{ items: Row[] }>(root, FILE);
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
  async export(manager: EntityManager, root: string) {
    const items: Row[] = await manager.query(
      'SELECT key, level, label FROM game_data_sync_test ORDER BY key',
    );
    writeGameDataYaml(root, FILE, { items });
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
    writeFileSync(join(root, FILE), SOURCE);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));
  afterAll(async () => {
    await source?.query('DROP TABLE IF EXISTS game_data_sync_test');
    await source?.destroy();
  });

  const rows = () =>
    source.query('SELECT key, level, label, xmin FROM game_data_sync_test ORDER BY key');

  it('imports repeatably without changing rows', async () => {
    await source.transaction((m) => seedGameData(m, root, [testSync]));
    const first = await rows();
    await source.transaction((m) => seedGameData(m, root, [testSync]));

    expect(first.map((r: Row) => r.key)).toEqual(['alpha', 'beta']);
    // Unchanged xmin: the second run wrote no row versions.
    expect(await rows()).toEqual(first);
  });

  it('round-trips YAML -> import -> export to the same content', async () => {
    await source.transaction((m) => seedGameData(m, root, [testSync]));
    expect(await exportGameData(source.manager, root, 'test_item', [testSync])).toEqual([
      'test_item',
    ]);

    const exported = readFileSync(join(root, FILE), 'utf-8');
    expect(exported.startsWith('generatedFrom: swu-db-export\n')).toBe(true);
    expect(yaml.load(exported)).toEqual({
      ...(yaml.load(SOURCE) as object),
      generatedFrom: 'swu-db-export',
    });
  });

  it('rejects an unknown export domain', async () => {
    await expect(exportGameData(source.manager, root, 'nope', [testSync])).rejects.toThrow(
      'Unbekannter Spieldaten-Bereich "nope" (bekannt: test_item)',
    );
  });
});
