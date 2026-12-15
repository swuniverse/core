import { DataSource } from 'typeorm';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { catalogDomains } from '../../modules/game-data/testing/real-game-data';
import { importStandardBuildplans } from '../../modules/game-data/standard-buildplans';
import { AdminShipBuildplan } from '../../modules/spacecraft/entities/admin-ship-buildplan.entity';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { ShipClassService } from '../../modules/spacecraft/ship-class.service';
import { connectIntegrationDatabase, resetDatabase } from './database';

describe('explicit standard plans', () => {
  let source: DataSource;
  const initial = catalogDomains.ship_building.standardBuildplans!;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('seeds exactly the explicit initial fits and does not write them again', async () => {
    const rows = () => source.query<Array<{ shipClassKey: string; name: string; moduleSelections: Array<{slotId:string;commodityId:number}>; xmin:string }>>(`SELECT c.key AS "shipClassKey", p.name,p."moduleSelections",p.xmin::text
      FROM admin_ship_buildplans p JOIN ship_class_defs c ON c.id=p."shipClassId" ORDER BY c."sortOrder"`);
    const before = await rows();
    expect(before.map(({ xmin: _xmin, ...plan }) => plan)).toEqual(initial);
    await source.transaction(m => importStandardBuildplans(m, initial));
    expect(await rows()).toEqual(before);
    expect(initial).toHaveLength(17);
  });

  it('preserves an edited name and empty fit through seed, startup and reload', async () => {
    const classes = source.getRepository(ShipClassDef);
    const hull = await classes.findOneByOrFail({ key: initial[0].shipClassKey });
    const plans = source.getRepository(AdminShipBuildplan);
    const plan = await plans.findOneByOrFail({ shipClassId: hull.id, isStandard: true });
    await plans.update(plan.id, { name: 'Mein leerer Standardplan', moduleSelections: [] });
    const before = await plans.findOneByOrFail({ id: plan.id });
    const data = new GameDataService(source);
    await data.onModuleInit();
    await new ShipClassService(classes, data).seedDefaults();
    await data.reload('ship_building');
    await source.transaction(m => importStandardBuildplans(m, initial));
    expect(await plans.findOneByOrFail({ id: plan.id })).toEqual(before);
    expect(await plans.count()).toBe(initial.length);
  });

  it('does not create a missing plan during application startup', async () => {
    await source.query('DELETE FROM admin_ship_buildplans');
    const data = new GameDataService(source);
    await data.onModuleInit();
    await new ShipClassService(source.getRepository(ShipClassDef), data).seedDefaults();
    expect(await source.getRepository(AdminShipBuildplan).count()).toBe(0);
    await source.transaction(m => importStandardBuildplans(m, initial));
    expect(await source.getRepository(AdminShipBuildplan).count()).toBe(initial.length);
  });

  it('reports a conflicting plan name and rolls the initial inserts back', async () => {
    const plans = source.getRepository(AdminShipBuildplan);
    await source.query('DELETE FROM admin_ship_buildplans');
    const other = await source.getRepository(ShipClassDef).findOneByOrFail({ key: 'REBEL_FIGHTER_X_WING' });
    const existing = await plans.save({ name: initial[1].name, shipClassId: other.id, moduleSelections: [] });
    await expect(source.transaction(m => importStandardBuildplans(m, initial))).rejects.toThrow('anderen Klasse');
    expect(await plans.find()).toEqual([existing]);
  });
});
