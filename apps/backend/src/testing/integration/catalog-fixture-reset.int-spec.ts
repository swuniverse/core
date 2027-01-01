import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, resetDatabase } from './database';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { catalogDomains } from '../../modules/game-data/testing/real-game-data';
import { createIntegrationDataSource } from './data-source';

describe('Complete catalog fixture reset', () => {
  let db:DataSource;
  beforeAll(async () => {db=await connectIntegrationDatabase();},180000);
  afterAll(async () => {await db?.destroy();});
  it('preserves faction defaults and modifiers when a new connection establishes its baseline', async () => {
    const factions = await db.query('SELECT * FROM factions ORDER BY id');
    const modifiers = await db.query('SELECT * FROM faction_modifiers ORDER BY id');
    const second = await createIntegrationDataSource(process.env.INTEGRATION_DATABASE_URL!).initialize();
    try {
      await resetDatabase(second);
      expect(await second.query('SELECT * FROM factions ORDER BY id')).toEqual(factions);
      expect(await second.query('SELECT * FROM faction_modifiers ORDER BY id')).toEqual(modifiers);
    } finally {
      await second.destroy();
    }
  });
  it('restores independently changed commodity, surface and research-root catalogs', async () => {
    const commodityId=800000276, classId=800800001;
    await db.query('UPDATE commodity_defs SET name=$1 WHERE id=$2',['Changed fixture',commodityId]);
    await db.query('UPDATE surface_generation_profiles SET width=8 WHERE "classId"=$1',[classId]);
    await db.query('DELETE FROM tech_roots WHERE faction=$1',['REBEL_ALLIANCE']);
    await resetDatabase(db);
    const data=new GameDataService(db);await data.onModuleInit();
    expect(data.getCommodity(commodityId)?.name).toBe('Doonium');
    expect(data.getSurfaceCatalog().profiles.get(classId)?.width).toBe(10);
    const roots=(catalogDomains.research.roots as {faction:string;techIds:number[]}[]).find(row=>row.faction==='REBEL_ALLIANCE')!.techIds;
    expect(data.getResearchRoots('REBEL_ALLIANCE')).toEqual(roots);
  });
  it('removes an added module with its typed values when restoring a changed fabrication catalog', async () => {
    const [original] = await db.query('SELECT * FROM module_defs ORDER BY "sortOrder" LIMIT 1');
    const name = 'Fixture-added module';
    const [{ count }] = await db.query('SELECT count(*)::int AS count FROM module_defs');
    await db.query('INSERT INTO module_defs SELECT * FROM jsonb_populate_record(NULL::module_defs,$1::jsonb)', [JSON.stringify({...original,name,sortOrder:5000})]);
    for (const table of ['module_public_values', 'module_secret_values', 'module_costs']) {
      const [values] = await db.query(`SELECT * FROM ${table} WHERE name=$1`, [original.name]);
      await db.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_record(NULL::${table},$1::jsonb)`, [JSON.stringify({...values,name})]);
    }
    expect(await db.query('SELECT count(*)::int AS count FROM module_defs WHERE name=$1', [name])).toEqual([{count:1}]);
    await resetDatabase(db);
    expect(await db.query('SELECT count(*)::int AS count FROM module_defs WHERE name=$1', [name])).toEqual([{count:0}]);
    const data = new GameDataService(db); await data.onModuleInit();
    expect(data.getAllModules()).toHaveLength(count);
  });
  it('does not rewrite unchanged catalog definitions or standard plans', async () => {
    const versions=()=>db.query('SELECT id,xmin::text FROM commodity_defs ORDER BY id');
    const plans = await db.query('SELECT id,xmin::text FROM admin_ship_buildplans ORDER BY id');
    const before=await versions();await resetDatabase(db);
    expect(await versions()).toEqual(before);
    expect(await db.query('SELECT id,xmin::text FROM admin_ship_buildplans ORDER BY id')).toEqual(plans);
    expect(await db.query('SELECT count(*)::int AS count FROM ship_class_defs')).toEqual([{count:76}]);
    expect(await db.query('SELECT count(*)::int AS count FROM admin_ship_buildplans WHERE "isStandard"')).toEqual([{count:17}]);
  });
  it('restores changed plans without rewriting unchanged class definitions', async () => {
    const classes = await db.query('SELECT id,xmin::text FROM ship_class_defs ORDER BY id');
    await db.query('UPDATE admin_ship_buildplans SET name=$1 WHERE id=(SELECT min(id) FROM admin_ship_buildplans)', ['Changed plan']);
    await resetDatabase(db);
    expect(await db.query('SELECT id,xmin::text FROM ship_class_defs ORDER BY id')).toEqual(classes);
    expect(await db.query('SELECT count(*)::int AS count FROM admin_ship_buildplans WHERE name=$1', ['Changed plan'])).toEqual([{count:0}]);
  });
});
