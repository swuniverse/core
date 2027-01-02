import type { DataSource, QueryRunner } from 'typeorm';
import { EmpireHomePlanetLimit1801036800000 } from '../../database/migrations/20270127090000-empire-home-planet-limit';
import { readCatalog, saveCatalog } from '../../database/migrations/support/catalog-relations-v1';
import { connectIntegrationDatabase, resetDatabase } from './database';

type Tech = { id: number; colonyLimit?: Array<{ type: string; amount: number }> };
const PLANET = { type: 'planet', amount: 1 };

describe('planet limit of the Empire base research (PostgreSQL)', () => {
  const migration = new EmpireHomePlanetLimit1801036800000();
  let source: DataSource;
  let runner: QueryRunner;

  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  afterAll(async () => {
    if (!source) return;
    await resetDatabase(source);
    await source.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(source);
    runner = source.createQueryRunner();
  });
  afterEach(async () => runner.release());

  const limit = async () =>
    ((await readCatalog(source.manager, 'research')).technologies as Tech[]).find(({ id }) => id === 800900028)?.colonyLimit;
  const store = async (colonyLimit?: Tech['colonyLimit']) => {
    const doc = await readCatalog(source.manager, 'research');
    const tech = (doc.technologies as Tech[]).find(({ id }) => id === 800900028)!;
    if (colonyLimit) tech.colonyLimit = colonyLimit;
    else delete tech.colonyLimit;
    await saveCatalog(source.manager, 'research', doc);
  };

  it.each([
    ['adds the missing planet', undefined, [PLANET]],
    ['adds it next to another limit', [{ type: 'moon', amount: 1 }], [{ type: 'moon', amount: 1 }, PLANET]],
    ['keeps a planet limit from the editor', [{ type: 'planet', amount: 2 }], [{ type: 'planet', amount: 2 }]],
  ])('%s', async (_label, before, after) => {
    await store(before);
    expect(await limit()).toEqual(before);
    await migration.up(runner);
    await migration.up(runner);
    expect(await limit()).toEqual(after);
  });
});
