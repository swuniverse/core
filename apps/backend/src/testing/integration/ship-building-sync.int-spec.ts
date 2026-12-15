import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { DataSource } from 'typeorm';
import { catalogDomains, loadRealGameData } from '../../modules/game-data/testing/real-game-data';
import { exportGameData } from '../../modules/game-data/game-data-sync';
import { GameDataService } from '../../modules/game-data/game-data.service';
import {
  importShipBuilding,
  loadShipBuildingDocs,
} from '../../modules/game-data/ship-building-sync';
import { connectIntegrationDatabase, resetDatabase } from './database';

/** Getter results that depend on rumps and ship classes, per class and rump. */
function snapshot(gameData: GameDataService, rumpIds: string[]) {
  const classes = gameData.getShipClassDefs();
  return {
    classes,
    slotRules: classes.map((def) => gameData.getShipClassSlotRuleForShipClass(def)),
    hangar: gameData.getAllHangarShipDefs(),
    rumps: rumpIds.map((id) => [
      gameData.getShipyardRumpStats(id),
      gameData.getRumpCrewPositions(id),
      gameData.hasFullyLoadedStart(id),
      gameData.getShipyardRumpModuleRules(id),
    ]),
    smallCraft: gameData.getAllHangarShipDefs().map((def) => gameData.isSmallCraftCommodity(def.hangarCommodityId)),
  };
}

describe('ship building game data in the database (PostgreSQL)', () => {
  let source: DataSource;
  const fixture = catalogDomains.ship_building;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('reads back exactly what the DB snapshot holds', async () => {
    expect(await loadShipBuildingDocs(source.manager)).toEqual(fixture);
  });

  it('serves the same getter results from the database as from the explicit fixture', async () => {
    const fromYaml = loadRealGameData();
    const fromDb = new GameDataService(source);
    await fromDb.onModuleInit();

    expect(fromDb.getShipClassDefs()).toHaveLength(76);
    // Every rump id appears in the module rules.
    const rumpIds = fixture.rumpModuleRules.map((rules) => rules.shipClassKey);
    expect(snapshot(fromDb, rumpIds)).toEqual(snapshot(fromYaml, rumpIds));
  });

  it('stores the crew limits the game data gives each class', async () => {
    const gameData = loadRealGameData();
    const rows: Array<{ key: string; crewMin: number; crewMax: number }> = await source.query(
      `SELECT "key", "crewMin", "crewMax" FROM "ship_class_defs" WHERE "sortOrder" IS NOT NULL ORDER BY "sortOrder"`,
    );
    expect(rows).toEqual(
      gameData.getShipClassDefs().map(({ key, crewMin, crewMax }) => ({ key, crewMin, crewMax })),
    );
  });

  it('imports repeatably without writing a row again', async () => {
    const versions = () =>
      source.query(
        `SELECT 'r' || "shipClassKey" AS k, xmin::text FROM "ship_rumps"
         UNION ALL SELECT 'm' || "shipClassKey" || "moduleType", xmin::text FROM "ship_rump_module_rules"
         UNION ALL SELECT 'c' || "key", xmin::text FROM "ship_class_defs"
         UNION ALL SELECT 'b' || "shipClassId" || '-' || "position", xmin::text FROM "ship_class_build_costs"
         UNION ALL SELECT 's' || "shipClassKey", xmin::text FROM "ship_class_slot_rules"
         UNION ALL SELECT 'h' || "shipClassKey", xmin::text FROM "ship_class_hangar"
         UNION ALL SELECT 'sm' || "shipClassKey" || '-' || position, xmin::text FROM ship_class_station_modules
         UNION ALL SELECT 'sp' || id, xmin::text FROM admin_ship_buildplans ORDER BY 1`,
      );
    const before = await versions();
    await source.transaction((manager) => importShipBuilding(manager, fixture));
    expect(await versions()).toEqual(before);
  });

  it('exports the files with the same content', async () => {
    const target = mkdtempSync(join(tmpdir(), 'swu-ship-building-'));
    try {
      expect(await exportGameData(source.manager, target, 'ship_building')).toEqual(['ship_building']);
      const files = readdirSync(join(target, 'ship-building')).filter((file) => file.endsWith('.yaml') && !file.startsWith('stu-rump-'));
      expect(files).toHaveLength(8);
      const docs = Object.values(fixture);
      for (const file of files) {
        const exported = yaml.load(readFileSync(join(target, 'ship-building', file), 'utf-8')) as Record<string,unknown>;
        expect(exported.generatedFrom).toBe('swu-db-export');
        const data = Object.entries(exported).find(([key]) => key !== 'generatedFrom')!;
        expect(docs).toContainEqual(data[1]);
      }
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  });
});
