import {
  captureGameDataSnapshot,
  defaultGameDataSnapshotPath,
  readGameDataSnapshot,
  writeGameDataSnapshot,
} from '../../modules/game-data/game-data-snapshot';
import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { createIntegrationDataSource } from './data-source';
import { CATALOG_SYNCS } from '../../modules/game-data/catalog-sync';
import { loadFabricationDocs } from '../../modules/game-data/fabrication-sync';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { createUser } from './database';
import { Colony } from '../../modules/colony/entities/colony.entity';
import { ColonyField } from '../../modules/colony/entities/colony-field.entity';
describe('Complete database-only catalog migration', () => {
  let db: DataSource;
  let container: StartedPostgreSqlContainer;
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('catalog_fresh_checkout')
      .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
      .start();
    const previousSeed = process.env.SWU_MIGRATION_BUILDING_SEED_PATH;
    const previousYaml = process.env.GAME_DATA_PATH;
    delete process.env.SWU_MIGRATION_BUILDING_SEED_PATH;
    process.env.GAME_DATA_PATH = '/tmp/swu-catalog-no-yaml-input';
    try {
      db = await createIntegrationDataSource(
        container.getConnectionUri(),
      ).initialize();
      await db.runMigrations({ transaction: 'each' });
    } finally {
      if (previousSeed === undefined)
        delete process.env.SWU_MIGRATION_BUILDING_SEED_PATH;
      else process.env.SWU_MIGRATION_BUILDING_SEED_PATH = previousSeed;
      if (previousYaml === undefined) delete process.env.GAME_DATA_PATH;
      else process.env.GAME_DATA_PATH = previousYaml;
    }
  }, 180000);
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    await container?.stop();
  });
  it('loads all catalogs and normalized fabrication after historical migrations', async () => {
    for (const sync of CATALOG_SYNCS)
      expect(await sync.read(db.manager)).toBeDefined();
    const docs = await loadFabricationDocs(db.manager);
    expect(docs.fabricationItems.length).toBeGreaterThan(100);
    const data = new GameDataService(db);
    await data.onModuleInit();
    expect(data.getAllBuildings()).toHaveLength(664);
    expect(data.getTechTree()).toHaveLength(484);
    expect(data.getAllCommodities()).toHaveLength(397);
    expect(data.getSurfaceCatalog().profiles.size).toBe(55);
    expect(data.getAllBuildings().filter((row) => row.isRetired)).toHaveLength(
      16,
    );
    expect(
      await db.query(
        `SELECT count(*)::int AS count FROM pg_constraint WHERE conrelid='torpedo_defs'::regclass AND contype='u' AND pg_get_constraintdef(oid)='UNIQUE ("commodityId")'`,
      ),
    ).toEqual([{ count: 1 }]);
    expect(await captureGameDataSnapshot(db.manager)).toEqual(
      readGameDataSnapshot(defaultGameDataSnapshotPath()),
    );
    const references =
      await db.query(`SELECT s.relname AS source,a.attname AS "column",t.relname AS target
      FROM pg_constraint c JOIN pg_class s ON s.oid=c.conrelid JOIN pg_class t ON t.oid=c.confrelid
      JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
      WHERE c.contype='f' AND s.relname IN ('ship_class_defs','factions','admin_ship_buildplans','colony_fabrication_queue')`);
    expect(references).toEqual(
      expect.arrayContaining([
        {
          source: 'ship_class_defs',
          column: 'unlockTechId',
          target: 'tech_defs',
        },
        {
          source: 'factions',
          column: 'startResearchTechId',
          target: 'tech_defs',
        },
        {
          source: 'factions',
          column: 'startBuildingId',
          target: 'building_defs',
        },
        {
          source: 'admin_ship_buildplans',
          column: 'shipClassId',
          target: 'ship_class_defs',
        },
        {
          source: 'colony_fabrication_queue',
          column: 'buildingFunctionId',
          target: 'building_function_defs',
        },
      ]),
    );
    if (process.env.GENERATE_GAME_DATA_SNAPSHOT)
      writeGameDataSnapshot(
        process.env.GENERATE_GAME_DATA_SNAPSHOT,
        await captureGameDataSnapshot(db.manager),
      );
  }, 60000);
  it('preserves empty field sentinel zero while enforcing actual terrain references', async () => {
    const user = await createUser(db);
    const colony = await db
      .getRepository(Colony)
      .save({
        userId: user.id,
        name: 'Empty terrain',
        colonyClassId: 800800001,
      });
    const field = await db
      .getRepository(ColonyField)
      .save({
        colonyId: colony.id,
        fieldIndex: 0,
        fieldType: 0,
        layer: 'SURFACE',
      });
    expect(
      await db.query(
        'SELECT "fieldType","fieldTypeCatalogId" FROM colony_fields WHERE id=$1',
        [field.id],
      ),
    ).toEqual([{ fieldType: 0, fieldTypeCatalogId: null }]);
    await expect(
      db.transaction((manager) =>
        manager.update(ColonyField, field.id, { fieldType: 2147483647 }),
      ),
    ).rejects.toMatchObject({ code: '23503' });
    expect(
      (await db.getRepository(ColonyField).findOneByOrFail({ id: field.id }))
        .fieldType,
    ).toBe(0);
    expect(
      await db.query(
        `SELECT s.relname AS source,a.attname AS "column" FROM pg_constraint c JOIN pg_class s ON s.oid=c.conrelid JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1] WHERE c.contype='f' AND c.confrelid='surface_type_defs'::regclass AND s.relname IN ('colony_fields','planet_fields')`,
      ),
    ).toEqual(
      expect.arrayContaining([
        { source: 'colony_fields', column: 'fieldTypeCatalogId' },
        { source: 'planet_fields', column: 'fieldTypeCatalogId' },
      ]),
    );
  });
});
