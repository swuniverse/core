import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { DataSource } from 'typeorm';
import {
  CATALOG_SCHEMAS,
  catalogCreateSql,
  saveCatalog,
  readCatalog,
  type CatalogDocument,
} from '../../database/migrations/support/catalog-relations-v1';
const domains = JSON.parse(
  readFileSync(
    join(__dirname, '../../database/migrations/support/catalog-target-v1.json'),
    'utf8',
  ),
).domains as Record<string, CatalogDocument>;
describe('All typed catalog relations', () => {
  let db: DataSource;
  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url: process.env.INTEGRATION_DATABASE_URL,
    }).initialize();
    await db.query('CREATE SCHEMA catalog_relations_test');
    await db.query('SET search_path TO catalog_relations_test');
    for (const domain of Object.keys(CATALOG_SCHEMAS))
      await db.query(catalogCreateSql(domain));
  }, 30000);
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query('DROP SCHEMA catalog_relations_test CASCADE');
      await db.destroy();
    }
  });
  it('roundtrips all effective values, order, sparse options and empty lists using typed tables', async () => {
    for (const [domain, doc] of Object.entries(domains)) {
      await db.transaction((m) => saveCatalog(m, domain, doc));
      const actual = await readCatalog(db.manager, domain);
      if (!isDeepStrictEqual(actual, doc)) expect(actual).toEqual(doc);
      await db.transaction((m) => saveCatalog(m, domain, doc));
      expect(await readCatalog(db.manager, domain)).toEqual(doc);
    }
  }, 120000);
  it('keeps missing nullable options distinct from explicit null', async () => {
    const doc = structuredClone(domains.research);
    const row = (doc.technologies as Record<string, unknown>[])[0];
    row.shipReward = null;
    await db.transaction((m) => saveCatalog(m, 'research', doc));
    expect(await readCatalog(db.manager, 'research')).toEqual(doc);
    delete row.shipReward;
    await db.transaction((m) => saveCatalog(m, 'research', doc));
    expect(await readCatalog(db.manager, 'research')).toEqual(doc);
  });
  it('rejects a second torpedo type for the same commodity and rolls back the catalog', async () => {
    const before = await readCatalog(db.manager, 'trade_torpedoes');
    const invalid = structuredClone(before);
    const torpedoes = invalid.torpedoes as { commodityId: number }[];
    torpedoes[1].commodityId = torpedoes[0].commodityId;
    await expect(db.transaction(m => saveCatalog(m, 'trade_torpedoes', invalid))).rejects.toMatchObject({ code: '23505' });
    expect(await readCatalog(db.manager, 'trade_torpedoes')).toEqual(before);
  });
});
