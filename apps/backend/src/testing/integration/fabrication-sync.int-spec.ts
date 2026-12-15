import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as yaml from 'js-yaml';
import { DataSource } from 'typeorm';
import { catalogDomains, loadRealGameData } from '../../modules/game-data/testing/real-game-data';
import { exportGameData, seedGameData } from '../../modules/game-data/game-data-sync';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { SpacecraftController } from '../../modules/spacecraft/spacecraft.controller';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';
import { ColonyFabricationService } from '../../modules/colony/colony-fabrication.service';
import { ColonyStorageService } from '../../modules/colony/colony-storage.service';
import { Colony } from '../../modules/colony/entities/colony.entity';
import { ColonyField } from '../../modules/colony/entities/colony-field.entity';
import { ColonyStorage } from '../../modules/colony/entities/colony-storage.entity';
import { ColonyFabricationQueue, ColonyFabricationQueueStatus, ColonyFabricationQueueType } from '../../modules/colony/entities/colony-fabrication-queue.entity';
import { User } from '../../modules/auth/user.entity';

describe('fabrication game data in the database (PostgreSQL)', () => {
  let source: DataSource;

  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('serves the same module, fabrication and shipyard stats getters from DB and JSON snapshot', async () => {
    const fromSnapshot = loadRealGameData();
    const fromDb = new GameDataService(source);
    await fromDb.onModuleInit();

    const controller = Object.assign(Object.create(SpacecraftController.prototype), { gameData: fromDb }) as SpacecraftController;
    expect(fromDb.getModulesByCategory('engines')).toEqual(fromSnapshot.getModulesByCategory('engines'));
    const available = controller.getAvailableModules();
    expect(available).toHaveLength(fromSnapshot.getAllModules().length);
    for (const module of available) expect(module).not.toHaveProperty('secret');
    expect(controller.getAvailableModules('engines').length).toBeGreaterThan(0);
    expect({
      modules: fromDb.getAllModules(),
      fabrication: fromDb.getAllFabricationItems(),
      stats: fromDb.getAllFabricationItems().map((item) => fromDb.getShipyardModuleStats(item.outputCommodityId)),
    }).toEqual({
      modules: fromSnapshot.getAllModules(),
      fabrication: fromSnapshot.getAllFabricationItems(),
      stats: fromSnapshot.getAllFabricationItems().map((item) => fromSnapshot.getShipyardModuleStats(item.outputCommodityId)),
    });
  });

  it('seeds repeatably without updating rows', async () => {
    const versions = () => source.query(
      `SELECT 'm' || "name", xmin::text FROM "module_defs"
       UNION ALL SELECT 'f' || "itemKey", xmin::text FROM "fabrication_items"
       UNION ALL SELECT 'c' || "itemKey" || ':' || position, xmin::text FROM fabrication_item_costs
       UNION ALL SELECT 's' || "outputCommodityId", xmin::text FROM "module_stats" ORDER BY 1`,
    );
    const before = await versions();
    await source.transaction((manager) => seedGameData(manager));
    expect(await versions()).toEqual(before);
  });

  it('exports all 13 files with parsed content and the export marker', async () => {
    const target = mkdtempSync(join(tmpdir(), 'swu-fabrication-'));
    try {
      expect(await exportGameData(source.manager, target, 'fabrication')).toEqual(['fabrication']);
      const files = [
        ...readdirSync(join(target, 'modules')).filter((file) => file.endsWith('.yaml')).map((file) => `modules/${file}`),
        ...readdirSync(join(target, 'fabrication')).filter((file) => file.endsWith('.yaml')).map((file) => `fabrication/${file}`),
      ];
      expect(files).toHaveLength(13);
      const docs = catalogDomains.fabrication;
      const expected: Record<string, unknown> = {
        ...Object.fromEntries(Object.entries(docs.modules).map(([name, modules]) => [`modules/${name}.yaml`, { modules }])),
        'fabrication/fabrication-items.yaml': { fabricationItems: docs.fabricationItems },
        'fabrication/module-stats.yaml': { moduleStats: docs.moduleStats },
      };
      for (const file of files) {
        const read = (dir: string) => yaml.load(readFileSync(join(dir, file), 'utf-8')) as Record<string, unknown>;
        expect({ file, ...read(target) }).toEqual({ file, ...expected[file] as object, generatedFrom: 'swu-db-export' });
      }
    } finally { rmSync(target, { recursive: true, force: true }); }
  });

  it('reloads a database edit and reloads the restored value', async () => {
    const gameData = new GameDataService(source);
    await gameData.onModuleInit();
    const [before] = await source.query('SELECT name, description, "fileKey" FROM module_defs ORDER BY name LIMIT 1');
    const changed = `${before.description} [reload test]`;
    try {
      await source.query(`UPDATE "module_defs" SET "description" = $1 WHERE "name" = $2`, [changed, before.name]);
      expect(await gameData.reload('fabrication')).toBe(true);
      const oldItems = gameData.getAllFabricationItems();
      await source.query(`UPDATE module_defs SET "fileKey" = 'invalid' WHERE name = $1`, [before.name]);
      const log = jest.spyOn(gameData['logger'], 'error').mockImplementation(() => undefined);
      await expect(gameData.reload('fabrication')).resolves.toBe(false);
      log.mockRestore();
      expect(gameData.getAllFabricationItems()[0]).toBe(oldItems[0]);
      expect(gameData.getAllModules().find((module) => module.name === before.name)?.description).toBe(changed);
    } finally {
      await source.query(`UPDATE "module_defs" SET "description" = $1, "fileKey" = $3 WHERE "name" = $2`, [before.description, before.name, before.fileKey]);
    }
    expect(await gameData.reload('fabrication')).toBe(true);
    expect(gameData.getAllModules().find((module) => module.name === before.name)?.description).toBe(before.description);
  });

  it('finishes an existing queued module job into the new output commodity without charging again', async () => {
    const data = new GameDataService(source);
    await data.onModuleInit();
    const item = data.getFabricationItem('module.eps.grid-k1')!;
    expect(item.outputCommodityId).toBeGreaterThanOrEqual(800000000);
    const functionId = item.buildingFunctionIds[0];
    const building = data.getAllBuildings().find(b => data.getBuildingFunctions(b.id).includes(functionId))!;
    expect(building).toBeDefined();
    const user = await createUser(source);
    const colony = await source.getRepository(Colony).save({ userId: user.id, name: 'Fertigung', colonyClassId: 800800001, energy: 17 });
    const field = await source.getRepository(ColonyField).save({ colonyId: colony.id, fieldIndex: 0, fieldType: 801000001,
      layer: 'SURFACE', buildingId: building.id, isActive: true });
    colony.fields = [field];
    const queue = source.getRepository(ColonyFabricationQueue);
    const job = await queue.save({ colonyId: colony.id, userId: user.id, queueType: ColonyFabricationQueueType.MODULE,
      itemKey: item.itemKey, amount: 4, buildingFunctionId: functionId, finishesAt: new Date(), status: ColonyFabricationQueueStatus.QUEUED });
    const service = new ColonyFabricationService(queue, source.getRepository(User), data,
      { calculateSummary: () => ({ effectiveStorageMax: 1000 }) } as never,
      new ColonyStorageService(source.getRepository(ColonyStorage)), {} as never, {} as never, source.getRepository(Colony));
    await service.processFabricationQueue(colony);
    expect(await source.getRepository(ColonyStorage).findOneBy({ colonyId: colony.id, commodityId: item.outputCommodityId }))
      .toMatchObject({ amount: 4 * item.outputAmount });
    expect(await queue.findOneBy({ id: job.id })).toMatchObject({ id: job.id, amount: 4, status: ColonyFabricationQueueStatus.COMPLETED });
    expect((await source.getRepository(Colony).findOneByOrFail({ id: colony.id })).energy).toBe(17);
  });

  it('keeps the active maps when explicit module values are missing', async () => {
    const data = new GameDataService(source);
    await data.onModuleInit();
    const item = data.getFabricationItem('module.eps.grid-k1')!;
    const [before] = await source.query('SELECT * FROM fabrication_outputs WHERE "outputCommodityId"=$1', [item.outputCommodityId]);
    const logger = jest.spyOn(data['logger'], 'error').mockImplementation(() => undefined);
    try {
      await source.query('UPDATE fabrication_outputs SET "moduleLevel"=null,"shipyardType"=null,"shipyardGroup"=null WHERE "outputCommodityId"=$1', [item.outputCommodityId]);
      await expect(data.reload('fabrication')).resolves.toBe(false);
      expect(data.getFabricationItem(item.itemKey)).toBe(item);
      expect(logger).toHaveBeenCalledWith(expect.stringContaining('alter Stand bleibt aktiv'), expect.stringContaining('Unvollständige explizite Modulwerte'));
    } finally {
      await source.query('UPDATE fabrication_outputs SET "moduleLevel"=$2,"shipyardType"=$3,"shipyardGroup"=$4 WHERE "outputCommodityId"=$1',
        [item.outputCommodityId,before.moduleLevel,before.shipyardType,before.shipyardGroup]);
      logger.mockRestore();
    }
    expect(await data.reload('fabrication')).toBe(true);
  });
});
