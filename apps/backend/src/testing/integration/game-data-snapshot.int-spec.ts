import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import {
  captureGameDataSnapshot,
  importGameDataSnapshot,
  parseGameDataSnapshot,
  readGameDataSnapshot,
  writeGameDataSnapshot,
} from '../../modules/game-data/game-data-snapshot';
import { ShipEditorService } from '../../modules/game-data/ship-editor.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { loadShipBuildingDocs } from '../../modules/game-data/ship-building-sync';
import { loadFabricationDocs } from '../../modules/game-data/fabrication-sync';
import {
  connectIntegrationDatabase,
  resetDatabase,
  createUser,
} from './database';

describe('Database catalog snapshots (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('captures the four catalogs directly from the database and preserves the JSON round trip', async () => {
    const snapshot = await captureGameDataSnapshot(source.manager);
    expect(snapshot.domains.ship_building.shipClasses).toHaveLength(76);
    expect(
      Object.values(snapshot.domains.fabrication.modules).flat(),
    ).toHaveLength(50);
    expect(snapshot.domains.fabrication.fabricationItems).toHaveLength(173);
    expect(snapshot.domains.fabrication.moduleStats).toHaveLength(153);
    expect(parseGameDataSnapshot(JSON.parse(JSON.stringify(snapshot)))).toEqual(
      snapshot,
    );
    if (process.env.GENERATE_GAME_DATA_SNAPSHOT)
      writeGameDataSnapshot(process.env.GENERATE_GAME_DATA_SNAPSHOT, snapshot);
  });

  it('repeats a matching seed without rewriting catalog or standard-plan rows', async () => {
    const versions = async () => {
      const result: Record<string, unknown> = {};
      for (const table of [
        'ship_class_defs',
        'ship_rumps',
        'ship_rump_crew_positions',
        'ship_rump_module_rules',
        'ship_class_slots',
        'ship_class_hangar_costs',
        'ship_class_hangar_modules',
        'ship_class_station_modules',
        'module_defs',
        'fabrication_outputs',
        'fabrication_items',
        'fabrication_item_costs',
        'module_stats',
        'admin_ship_buildplans',
      ]) {
        result[table] = await source.query(
          `SELECT to_jsonb(t) AS row,xmin::text AS version FROM ${table} t ORDER BY to_jsonb(t)::text`,
        );
      }
      return result;
    };
    const snapshot = await captureGameDataSnapshot(source.manager);
    const before = await versions();
    await importGameDataSnapshot(source.manager, snapshot);
    await importGameDataSnapshot(source.manager, snapshot);
    expect(await versions()).toEqual(before);
  });

  it('imports the complete snapshot into empty catalog tables without YAML inputs', async () => {
    const snapshot = await captureGameDataSnapshot(source.manager);
    const rollback = new Error('restore fixture');
    await expect(
      source.transaction(async (manager) => {
        const factions = await manager.query('SELECT * FROM factions');
        const modifiers = await manager.query('SELECT * FROM faction_modifiers');
        await manager.query(
          'TRUNCATE ship_class_defs,module_defs,fabrication_outputs,fabrication_items,module_stats RESTART IDENTITY CASCADE',
        );
        // Faction defaults reference research and buildings outside the snapshot
        // transport. Keep them while clearing their dependent catalog tables.
        await manager.query('INSERT INTO factions SELECT * FROM jsonb_populate_recordset(NULL::factions,$1::jsonb)', [JSON.stringify(factions)]);
        await manager.query('INSERT INTO faction_modifiers SELECT * FROM jsonb_populate_recordset(NULL::faction_modifiers,$1::jsonb)', [JSON.stringify(modifiers)]);
        await importGameDataSnapshot(manager, snapshot);
        expect(await loadShipBuildingDocs(manager)).toEqual(
          snapshot.domains.ship_building,
        );
        const fabrication = await loadFabricationDocs(manager);
        expect({
          ...fabrication,
          modules: Object.fromEntries(fabrication.modules),
        }).toEqual(snapshot.domains.fabrication);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('retains explicit admin crew changes, zeros and empty lists in the exported snapshot', async () => {
    const data = new GameDataService(source);
    await data.onModuleInit();
    const user = await createUser(source, { isAdmin: true });
    const editor = new ShipEditorService(
      source,
      data,
      new GameDataChangeLogService(source),
    );
    const before = (await editor.list()).classes.find(
      (row) => row.key === 'REBEL_FIGHTER_X_WING',
    );
    expect(before).toBeDefined();
    await editor.change(user.id, 'classes', before?.key, {
      ...before,
      crewMin: 1,
      crewMax: 5,
      buildCosts: [],
      flightEnergyCost: 0,
    });
    const snapshot = await captureGameDataSnapshot(source.manager);
    expect(
      snapshot.domains.ship_building.shipClasses.find(
        (row) => row.key === before?.key,
      ),
    ).toMatchObject({
      crewMin: 1,
      crewMax: 5,
      buildCosts: [],
      flightEnergyCost: 0,
    });
    expect(
      snapshot.domains.ship_building.shipClasses.find(
        (row) => row.key === 'REBEL_FIGHTER_B_WING',
      ),
    ).toMatchObject({ crewMin: 1, crewMax: 2 });
    await importGameDataSnapshot(source.manager, snapshot);
    const restarted = new GameDataService(source);
    await restarted.onModuleInit();
    expect(restarted.getShipClassDefByKey(before?.key ?? '')).toMatchObject({
      crewMin: 1,
      crewMax: 5,
    });
    expect(
      await source.query('SELECT count(*)::int AS n FROM game_data_changes'),
    ).toEqual([{ n: 1 }]);
  });

  it('rejects unknown versions, incomplete collections and source fields before writing', async () => {
    const snapshot = await captureGameDataSnapshot(source.manager);
    const before = await loadShipBuildingDocs(source.manager);
    await expect(
      importGameDataSnapshot(source.manager, { ...snapshot, formatVersion: 2 }),
    ).rejects.toThrow('Snapshotversion');
    await expect(
      importGameDataSnapshot(source.manager, {
        ...snapshot,
        schemaVersion: snapshot.schemaVersion + 1,
      }),
    ).rejects.toThrow('Schemaversion');
    const incomplete = JSON.parse(JSON.stringify(snapshot));
    delete incomplete.domains.ship_building.standardBuildplans;
    await expect(
      importGameDataSnapshot(source.manager, incomplete),
    ).rejects.toThrow('standardBuildplans');
    const legacy = JSON.parse(JSON.stringify(snapshot));
    legacy.domains.fabrication.fabricationItems[0].stuName = 'Old name';
    await expect(
      importGameDataSnapshot(source.manager, legacy),
    ).rejects.toThrow('Herkunftsfeld');
    expect(await loadShipBuildingDocs(source.manager)).toEqual(before);
  });

  it('creates a standalone snapshot file in a new directory', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'swu-snapshot-'));
    try {
      const snapshot = await captureGameDataSnapshot(source.manager);
      const file = join(directory, 'nested/catalog.json');
      writeGameDataSnapshot(file, snapshot);
      expect(readGameDataSnapshot(file)).toEqual(snapshot);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
