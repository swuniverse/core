import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { defaultGameDataSnapshotPath, parseGameDataSnapshot, importGameDataSnapshot, type GameDataSnapshot } from '../../modules/game-data/game-data-snapshot';
import { DataSource, type EntityManager } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { User } from '../../modules/auth/user.entity';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { createIntegrationDataSource } from './data-source';
import { seedCrewSpeciesCatalog } from '../../database/crew-species-catalog';
import { importStandardBuildplans } from '../../modules/game-data/standard-buildplans';
import {
  GAME_DATA_SYNCS,
} from '../../modules/game-data/game-data-sync';

// Tables filled by migrations with reference data; truncating them would
// break later tests.
const PRESERVED_TABLES = new Set([
  'migrations',
  'factions',
  'faction_modifiers',
  'galaxy_field_types',
  'border_types',
  'map_regions',
  'catalog_translations',
]);

/**
 * Opens a connection to the integration database and applies pending
 * migrations and resets the previous suite's disposable data before seeding. Call {@link resetDatabase} in
 * `beforeEach` for a clean state per test.
 */
export async function connectIntegrationDatabase(): Promise<DataSource> {
  const url = process.env.INTEGRATION_DATABASE_URL;
  if (!url) {
    throw new Error(
      'INTEGRATION_DATABASE_URL missing – run via `nx run backend:test-integration`',
    );
  }
  const dataSource = await createIntegrationDataSource(url).initialize();
  try {
    // Files run sequentially (maxWorkers: 1), so this cannot race.
    if (await dataSource.showMigrations()) {
      await dataSource.runMigrations({ transaction: 'each' });
    }
    // A prior suite may replace catalog classes with its own IDs and plans. Clear that state before
    // the explicit standard-plan seed, which correctly refuses conflicting names and references.
    await resetDatabase(dataSource);
    return dataSource;
  } catch (error) {
    await dataSource.destroy();
    throw error;
  }
}

/**
 * Truncates every table except migration-seeded reference data. `withoutShipClasses`: for tests that own the
 * whole class table (fixed ids, completion counts, their own rows under game-data keys).
 */
export async function resetDatabase(
  dataSource: DataSource,
  { withoutShipClasses = false } = {},
): Promise<void> {
  const rows: Array<{ tablename: string }> = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const gameData = new Set([...GAME_DATA_SYNCS.flatMap((sync) => sync.tables),'ship_class_defs','ship_class_build_costs','admin_ship_buildplans']);
  const tables = rows
    .map((row) => row.tablename)
    .filter((table) => !PRESERVED_TABLES.has(table) && !gameData.has(table))
    .map((table) => `"${table}"`);
  if (tables.length) {
    await dataSource.query(
      `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
    );
  }
  await dataSource.query("INSERT INTO ma_config(id) VALUES (true) ON CONFLICT DO NOTHING");
  await ensureFactions(dataSource);
  // Preserve catalog roots; reset only changed values and disposable class/plan fixtures.
  await restoreCatalogFixture(dataSource,withoutShipClasses);
  // Catalog rows are migration data, but user FKs make TRUNCATE CASCADE wipe them.
  await seedCrewSpeciesCatalog(dataSource);
}

type CatalogBaseline = {hash:string; snapshot:GameDataSnapshot; signatures:Map<string,string>};
const catalogBaselines = new WeakMap<DataSource, CatalogBaseline>();
const quoteTable = (value:string) => '"'+value.replaceAll('"','""')+'"';

/** Detects any insert/update/delete without loading large unchanged documents. Test databases only. */
async function catalogSignatures(manager:EntityManager, syncs=GAME_DATA_SYNCS):Promise<Map<string,string>> {
  const queries = syncs.flatMap(sync => {
    const tables = sync.domain === 'ship_building' ? [...sync.tables,'ship_class_defs','ship_class_build_costs','admin_ship_buildplans'] : sync.tables;
    return [...new Set(tables)].map(table => `SELECT '${sync.domain}' AS domain, '${table}' AS "tableName", COALESCE(md5(string_agg(ctid::text||':'||xmin::text,',' ORDER BY ctid)),'empty') AS signature FROM ${quoteTable(table)}`);
  });
  const rows:{domain:string;tableName:string;signature:string}[] = queries.length ? await manager.query(queries.join(' UNION ALL ')) : [];
  return new Map(syncs.map(sync => [sync.domain,rows.filter(row => row.domain === sync.domain).sort((a,b)=>a.tableName.localeCompare(b.tableName)).map(row => row.tableName+':'+row.signature).join('|')]));
}

/** Restores changed catalog areas and verifies their complete document; untouched rows retain xmin. */
async function restoreCatalogFixture(source:DataSource, withoutShipClasses:boolean):Promise<void> {
  const json = readFileSync(defaultGameDataSnapshotPath(),'utf8');
  const hash = createHash('sha256').update(json).digest('hex')+(withoutShipClasses ? ':empty-ship-classes' : ':complete');
  const previous = catalogBaselines.get(source);
  const snapshot = previous?.hash === hash ? previous.snapshot : parseGameDataSnapshot(JSON.parse(json));
  if (withoutShipClasses && previous?.hash !== hash) {
    snapshot.domains.ship_building = {rumpStats:[],rumpCrewPositions:[],rumpSpecials:[],rumpModuleRules:[],shipClasses:[],shipClassSlotRules:[],hangarShips:[],standardBuildplans:[]};
    snapshot.domains.research.technologies = (snapshot.domains.research.technologies as Record<string,unknown>[]).map(row => {
      const {shipReward: _reward,...tech} = row;
      const unlocks = tech.unlocks as Record<string,unknown> | undefined;
      return {...tech,...(unlocks ? {unlocks:{...unlocks,...(Object.hasOwn(unlocks,'shipClasses') ? {shipClasses:[]} : {})}} : {})};
    });
    snapshot.domains.fabrication.fabricationItems = snapshot.domains.fabrication.fabricationItems.map(row => ({...row,...(row.allowedShipClassKeys ? {allowedShipClassKeys:[]} : {})}));
  }
  const signatures = await source.transaction(async manager => {
    if (!previous || previous.hash !== hash) {
      // Reset classes and plans together. New catalog FKs also cascade into
      // faction reference rows, which must exist before restoring research roots.
      const factions = await manager.query('SELECT * FROM factions ORDER BY id');
      const modifiers = await manager.query('SELECT * FROM faction_modifiers ORDER BY id');
      await manager.query('TRUNCATE "ship_class_defs", "admin_ship_buildplans", module_defs, fabrication_outputs, fabrication_items, module_stats RESTART IDENTITY CASCADE');
      await manager.query('INSERT INTO factions SELECT * FROM jsonb_populate_recordset(NULL::factions,$1::jsonb)', [JSON.stringify(factions)]);
      await manager.query('INSERT INTO faction_modifiers SELECT * FROM jsonb_populate_recordset(NULL::faction_modifiers,$1::jsonb)', [JSON.stringify(modifiers)]);
      for (const table of ['factions', 'faction_modifiers'])
        await manager.query(`SELECT setval(pg_get_serial_sequence('${table}','id'),COALESCE(max(id),1),max(id) IS NOT NULL) FROM ${table}`);
      await ensureFactions(manager);
      await importGameDataSnapshot(manager,snapshot);
      return catalogSignatures(manager);
    }
    const [version]:{version:string}[] = await manager.query('SELECT max(timestamp)::text AS version FROM migrations');
    if(Number(version.version)!==snapshot.schemaVersion) throw new Error('Snapshot-Schemaversion passt nicht zur Datenbank');
    const current = await catalogSignatures(manager);
    const changed = GAME_DATA_SYNCS.filter(sync => current.get(sync.domain)!==previous.signatures.get(sync.domain));
    await manager.query('SET CONSTRAINTS ALL DEFERRED');
    for(const sync of changed) {
      if (sync.domain === 'ship_building') {
        const withoutPlans = (signature: string | undefined) => signature?.split('|').filter(part => !part.startsWith('admin_ship_buildplans:')).join('|');
        await manager.query('TRUNCATE admin_ship_buildplans RESTART IDENTITY CASCADE');
        if (withoutPlans(current.get(sync.domain)) === withoutPlans(previous.signatures.get(sync.domain))) {
          await importStandardBuildplans(manager, snapshot.domains.ship_building.standardBuildplans ?? []);
          continue;
        }
      }
      await sync.import(manager,snapshot.domains[sync.domain]);
      if (sync.domain === 'fabrication') {
        const fixture = snapshot.domains.fabrication;
        await manager.query('DELETE FROM fabrication_items WHERE "itemKey"<>ALL($1::text[])', [fixture.fabricationItems.map(row => row.itemKey)]);
        await manager.query('DELETE FROM module_stats WHERE "outputCommodityId"<>ALL($1::int[])', [fixture.moduleStats.map(row => row.outputCommodityId)]);
        await manager.query('DELETE FROM module_defs WHERE name<>ALL($1::text[])', [Object.values(fixture.modules).flat().map(row => row.name)]);
        await manager.query('DELETE FROM fabrication_outputs WHERE "outputCommodityId"<>ALL($1::int[])', [[...new Set([...fixture.fabricationItems, ...fixture.moduleStats].map(row => row.outputCommodityId))]]);
      }
    }
    await manager.query('DELETE FROM ship_class_defs WHERE key<>ALL($1::text[])',[snapshot.domains.ship_building.shipClasses.map(row=>row.key)]);
    await manager.query("SELECT setval(pg_get_serial_sequence('ship_class_defs','id'),COALESCE(max(id),1),max(id) IS NOT NULL) FROM ship_class_defs");
    for(const sync of changed) if(!isDeepStrictEqual(await sync.read(manager),snapshot.domains[sync.domain])) throw new Error(`Katalog-Fixture ${sync.domain} stimmt nach Wiederherstellung nicht überein`);
    for(const [domain,signature] of await catalogSignatures(manager,[...new Set([...changed,GAME_DATA_SYNCS.find(sync=>sync.domain==='ship_building')!])])) current.set(domain,signature);
    return current;
  });
  catalogBaselines.set(source,{hash,snapshot,signatures});
}

// Factions are supplied by migrations; a few historical tests own older schemas.
async function ensureFactions(dataSource: DataSource | EntityManager): Promise<void> {
  const repo = dataSource.getRepository(FactionEntity);
  for (const [key, name] of [
    [Faction.REBEL_ALLIANCE, 'Rebellenallianz'],
    [Faction.GALACTIC_EMPIRE, 'Galaktisches Imperium'],
  ] as const) {
    if (await repo.existsBy({ key })) continue;
    await repo.insert({
      key,
      name,
      colorPrimary: '#ffffff',
      colorSecondary: '#000000',
    });
  }
}

export async function factionId(
  dataSource: DataSource,
  key: Faction,
): Promise<number> {
  const faction = await dataSource
    .getRepository(FactionEntity)
    .findOneByOrFail({ key });
  return faction.id;
}

let userCounter = 0;

export async function createUser(
  dataSource: DataSource,
  overrides: Partial<User> = {},
): Promise<User> {
  userCounter += 1;
  const repo = dataSource.getRepository(User);
  return repo.save(
    repo.create({
      username: `pilot${userCounter}`,
      email: `pilot${userCounter}@example.test`,
      passwordHash: 'x',
      // Email verification is always enforced (sh-AUD-01); tests opt out with null.
      emailVerifiedAt: new Date(0),
      ...overrides,
    }),
  );
}
