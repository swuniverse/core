import { randomUUID } from 'node:crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { ExplicitFabricationValues20261227090000 } from '../migrations/20261227090000-explicit-fabrication-values';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const map = JSON.parse(readFileSync(join(__dirname, '../migrations/support/fabrication-commodity-ids-v1.json'), 'utf8')) as Record<string, number>;

describe('Explicit fabrication values migration (PostgreSQL)', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let schema: string;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url: process.env.INTEGRATION_DATABASE_URL }).initialize();
  });
  afterAll(async () => db?.destroy());
  beforeEach(async () => {
    schema = 'fabrication_' + randomUUID().replaceAll('-', '');
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA "${schema}"`);
    await runner.query(`SET search_path TO "${schema}"`);
    await runner.query(`
      CREATE TABLE module_defs (name text PRIMARY KEY);
      CREATE TABLE fabrication_items (
        "itemKey" text PRIMARY KEY, "outputCommodityId" int, "sortOrder" int,
        "displayName" text, "moduleType" text, options jsonb
      );
      CREATE TABLE module_stats (
        "outputCommodityId" int PRIMARY KEY, "sortOrder" int, level int, type int,
        "stuModuleId" int, "stuName" text, source text, crew int
      );
      CREATE TABLE colony_storage ("colonyId" int, "commodityId" int, amount int, PRIMARY KEY ("colonyId","commodityId"));
      CREATE TABLE game_data_changes (domain text, "entityKey" text, before jsonb, after jsonb);
      CREATE TABLE plans (id int PRIMARY KEY, "moduleCommodityIds" jsonb, "constructionModuleCommodityIds" int[], snapshot jsonb);
      CREATE TABLE spacecraft_modules (id int PRIMARY KEY, "moduleType" text, level int, integrity int, "isActive" boolean);
      CREATE TABLE colony_fabrication_queue (id int PRIMARY KEY, "itemKey" text, amount int, status text);
      INSERT INTO module_defs VALUES ('Energieverteiler');
      INSERT INTO fabrication_items VALUES ('module.eps.grid-k1',10301,0,'Energieverteiler I','Energieverteiler',
        '{"moduleLevel":1,"moduleCategory":"SPECIAL","shipyardType":"EPS","shipyardGroup":"CORE_SYSTEMS","stuRawName":"EPS-Verteiler"}');
      INSERT INTO module_stats VALUES (10301,0,1,6,10301,'EPS-Verteiler','stu',2);
      INSERT INTO colony_storage VALUES (10301,10301,7);
      INSERT INTO spacecraft_modules VALUES (10301,'Energieverteiler',1,75,false);
      INSERT INTO colony_fabrication_queue VALUES (10301,'module.eps.grid-k1',4,'QUEUED');
      INSERT INTO game_data_changes VALUES ('module_stats','10301','{"outputCommodityId":10301,"crew":10301}',null);
    `);
    await runner.query('INSERT INTO plans VALUES (10301,$1,$2,$3)', [
      JSON.stringify([10301,10301]), [10301,10301],
      JSON.stringify({ id: 10301, amount: 10301, text: 'commodityId: 10301', modules: [{ commodityId: 10301, amount: 4 }],
        oldModuleSelections: [{ commodityId: 10301, slotId: 'eps' }], returnedModuleCommodityIds: [10301] }),
    ]);
  });
  afterEach(async () => {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.query('SET search_path TO public');
    await runner.query(`DROP SCHEMA "${schema}" CASCADE`);
    await runner.release();
  });

  it('preserves quantities, object IDs, installed state and queued jobs while remapping typed references', async () => {
    await runner.startTransaction();
    await new ExplicitFabricationValues20261227090000().up(runner);
    await runner.commitTransaction();
    const id = map[10301];
    expect(await runner.query('SELECT * FROM colony_storage')).toEqual([{ colonyId: 10301, commodityId: id, amount: 7 }]);
    expect(await runner.query('SELECT * FROM spacecraft_modules')).toEqual([{ id: 10301, moduleType: 'Energieverteiler', level: 1, integrity: 75, isActive: false }]);
    expect(await runner.query('SELECT * FROM colony_fabrication_queue')).toEqual([{ id: 10301, itemKey: 'module.eps.grid-k1', amount: 4, status: 'QUEUED' }]);
    const [plan] = await runner.query('SELECT * FROM plans');
    expect(plan).toMatchObject({ id: 10301, moduleCommodityIds: [id,id], constructionModuleCommodityIds: [id,id],
      snapshot: { id: 10301, amount: 10301, text: 'commodityId: 10301', modules: [{ commodityId: id, amount: 4 }],
        oldModuleSelections: [{ commodityId: id, slotId: 'eps' }], returnedModuleCommodityIds: [id] } });
    expect(await runner.query('SELECT * FROM fabrication_outputs')).toEqual([{ outputCommodityId: id, moduleLevel: 1, shipyardType: 'EPS', shipyardGroup: 'CORE_SYSTEMS' }]);
    expect((await runner.query('SELECT options FROM fabrication_items'))[0].options).toEqual({ moduleCategory: 'SPECIAL' });
    expect((await runner.query('SELECT * FROM module_stats'))[0]).toEqual({ outputCommodityId: id, sortOrder: 0, crew: 2 });
    expect(await runner.query('SELECT "entityKey",before FROM game_data_changes')).toEqual([{ entityKey: String(id), before: { outputCommodityId: id, crew: 10301 } }]);
    // A previously queued item still resolves to the new output, with the same requested quantity.
    expect(await runner.query(`SELECT q.amount,i."outputCommodityId" FROM colony_fabrication_queue q JOIN fabrication_items i USING ("itemKey")`))
      .toEqual([{ amount: 4, outputCommodityId: id }]);
  });

  it('rejects an occupied target before changing the game state', async () => {
    await runner.query('INSERT INTO colony_storage VALUES (1,$1,3)', [map[10301]]);
    await runner.startTransaction();
    await expect(new ExplicitFabricationValues20261227090000().up(runner)).rejects.toThrow('target already used');
    await runner.rollbackTransaction();
    expect((await runner.query('SELECT "outputCommodityId" FROM module_stats'))[0].outputCommodityId).toBe(10301);
    expect((await runner.query('SELECT "commodityId" FROM colony_storage WHERE "colonyId"=10301'))[0].commodityId).toBe(10301);
  });

  it('rejects conflicting stored module levels without creating replacement values', async () => {
    await runner.query('UPDATE module_stats SET level=2');
    await runner.startTransaction();
    await expect(new ExplicitFabricationValues20261227090000().up(runner)).rejects.toThrow('Conflicting module levels');
    await runner.rollbackTransaction();
    expect((await runner.query('SELECT level FROM module_stats'))[0].level).toBe(2);
    expect((await runner.query('SELECT "commodityId" FROM colony_storage'))[0].commodityId).toBe(10301);
  });
});
