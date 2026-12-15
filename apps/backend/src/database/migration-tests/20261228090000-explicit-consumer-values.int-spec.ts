import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource, QueryRunner } from 'typeorm';
import { ExplicitConsumerValues20261228090000 } from '../migrations/20261228090000-explicit-consumer-values';
import type { StandardBuildplanDef } from '../../modules/game-data/standard-buildplans';

const snapshot = JSON.parse(readFileSync(join(__dirname, '../migrations/support/consumer-values-v1.json'), 'utf8')) as {
  stations: Array<{ shipClassKey: string; location: string; buildLimit: number | null; requiredWorkbees: number; dockCapacity: number; specialModuleCommodityIds: number[] }>;
  standardBuildplans: StandardBuildplanDef[];
};

describe('Explicit consumer values migration (PostgreSQL)', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let schema: string;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url: process.env.INTEGRATION_DATABASE_URL }).initialize();
  });
  afterAll(async () => db?.destroy());
  beforeEach(async () => {
    schema = 'consumers_' + randomUUID().replaceAll('-', '');
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`CREATE SCHEMA "${schema}"`);
    await runner.query(`SET search_path TO "${schema}"`);
    await runner.query(`
      CREATE TABLE ship_class_defs (id serial PRIMARY KEY,key text UNIQUE,category text,
        "stationLocation" text,"stationBuildLimit" int,"stationRequiredWorkbees" int,"stationDockCapacity" int);
      CREATE TABLE ship_class_slots ("shipClassKey" text,"slotId" text);
      CREATE TABLE ship_class_build_costs ("shipClassId" int,position int,"commodityId" int,amount int);
      CREATE TABLE fabrication_items ("outputCommodityId" int PRIMARY KEY,"moduleType" text);
      CREATE TABLE fabrication_outputs ("outputCommodityId" int PRIMARY KEY,"shipyardType" text);
      CREATE TABLE admin_ship_buildplans (id serial PRIMARY KEY,name text UNIQUE,"shipClassId" int,
        "moduleSelections" jsonb,"isStandard" boolean,variant text,"hangarTopUp" boolean DEFAULT false);
      CREATE TABLE spacecraft (id int PRIMARY KEY,"crewMax" int,hull int);
      CREATE TABLE colony_ship_build_queue (id int PRIMARY KEY,status text,"moduleSelections" jsonb);
      INSERT INTO spacecraft VALUES (42,5,77);
      INSERT INTO colony_ship_build_queue VALUES (42,'QUEUED','[]');
    `);
    for (const station of snapshot.stations) {
      await runner.query(`INSERT INTO ship_class_defs (key,category,"stationLocation","stationBuildLimit","stationRequiredWorkbees","stationDockCapacity")
          VALUES ($1,'STATION',$2,$3,$4,$5)`, [station.shipClassKey, station.shipClassKey.endsWith('CONSTRUCTION') ? null : station.location,
          station.shipClassKey.endsWith('CONSTRUCTION') ? null : station.buildLimit,
          station.shipClassKey.endsWith('CONSTRUCTION') ? null : station.requiredWorkbees,
          station.shipClassKey.endsWith('CONSTRUCTION') ? null : station.dockCapacity]);
    }
    const items = new Set(snapshot.stations.flatMap(s => s.specialModuleCommodityIds));
    for (const plan of snapshot.standardBuildplans) {
      await runner.query(`INSERT INTO ship_class_defs (key,category) VALUES ($1,'CORVETTE')`, [plan.shipClassKey]);
      for (const selection of plan.moduleSelections) {
        items.add(selection.commodityId);
        await runner.query('INSERT INTO ship_class_slots VALUES ($1,$2)', [plan.shipClassKey,selection.slotId]);
      }
    }
    for (const id of items) {
      await runner.query('INSERT INTO fabrication_items VALUES ($1,$2)', [id,`Modul ${id}`]);
      await runner.query('INSERT INTO fabrication_outputs VALUES ($1,$2)', [id,'SPECIAL']);
    }
  });
  afterEach(async () => {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.query('SET search_path TO public');
    await runner.query(`DROP SCHEMA "${schema}" CASCADE`);
    await runner.release();
  });

  it('freezes station lists and initial plans while retaining explicit edits, ships and queued jobs', async () => {
    const plan = snapshot.standardBuildplans[0];
    await runner.query(`INSERT INTO admin_ship_buildplans (name,"shipClassId","moduleSelections","isStandard")
      SELECT 'Mein leerer Plan',id,'[]',true FROM ship_class_defs WHERE key=$1`, [plan.shipClassKey]);
    const stationKey = snapshot.stations.find(s => !s.shipClassKey.endsWith('CONSTRUCTION'))!.shipClassKey;
    await runner.query('UPDATE ship_class_defs SET "stationDockCapacity"=7 WHERE key=$1', [stationKey]);
    await runner.startTransaction();
    await new ExplicitConsumerValues20261228090000().up(runner);
    await runner.commitTransaction();
    for (const station of snapshot.stations) {
      expect((await runner.query('SELECT "commodityId" FROM ship_class_station_modules WHERE "shipClassKey"=$1 ORDER BY position', [station.shipClassKey])).map((r: { commodityId: number })=>r.commodityId))
        .toEqual(station.specialModuleCommodityIds);
    }
    expect((await runner.query('SELECT "stationDockCapacity" FROM ship_class_defs WHERE key=$1', [stationKey]))[0].stationDockCapacity).toBe(7);
    expect(await runner.query(`SELECT name,"moduleSelections" FROM admin_ship_buildplans WHERE name='Mein leerer Plan'`)).toEqual([{name:'Mein leerer Plan',moduleSelections:[]}]);
    expect((await runner.query('SELECT count(*)::int AS n FROM admin_ship_buildplans'))[0].n).toBe(17);
    expect(await runner.query(`SELECT b."commodityId",b.amount FROM ship_class_build_costs b JOIN ship_class_defs c ON c.id=b."shipClassId"
      WHERE c.key='REBEL_CONSTRUCTION' ORDER BY b.position`)).toEqual([{commodityId:2,amount:100},{commodityId:21,amount:50}]);
    expect(await runner.query('SELECT * FROM spacecraft')).toEqual([{id:42,crewMax:5,hull:77}]);
    expect(await runner.query('SELECT * FROM colony_ship_build_queue')).toEqual([{id:42,status:'QUEUED',moduleSelections:[]}]);
    expect((await runner.query(`SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name='admin_ship_buildplans'`,[schema])).map((r: { column_name: string })=>r.column_name)).not.toContain('hangarTopUp');
  });

  it('rolls back if an initial module reference is missing', async () => {
    await runner.query('DELETE FROM fabrication_items WHERE "outputCommodityId"=$1', [snapshot.stations.find(s=>s.specialModuleCommodityIds.length)!.specialModuleCommodityIds[0]]);
    await runner.startTransaction();
    await expect(new ExplicitConsumerValues20261228090000().up(runner)).rejects.toThrow('Stationsmodul fehlt');
    await runner.rollbackTransaction();
    expect((await runner.query(`SELECT to_regclass('ship_class_station_modules') AS t`))[0].t).toBeNull();
    expect((await runner.query('SELECT count(*)::int AS n FROM admin_ship_buildplans'))[0].n).toBe(0);
  });
});
