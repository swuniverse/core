import { DataSource } from 'typeorm';
import { Faction, type DatabaseHullDetailDto } from '@swuniverse/shared';
import { User } from '../../modules/auth/user.entity';
import { ColonyProjectionService } from '../../modules/colony/colony-projection.service';
import { ColonyShipBuildQueue } from '../../modules/colony/entities/colony-ship-build-queue.entity';
import { DatabaseService } from '../../modules/database/database.service';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { ShipEditorService } from '../../modules/game-data/ship-editor.service';
import { FabricationEditorService } from '../../modules/game-data/fabrication-editor.service';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { Spacecraft, SpacecraftKind, StationRole } from '../../modules/spacecraft/entities/spacecraft.entity';
import { commissionShip } from '../../modules/spacecraft/ship-commissioning';
import { SpacecraftStatsService } from '../../modules/spacecraft/spacecraft-stats.service';
import { SpacecraftModule } from '../../modules/spacecraft/entities/spacecraft-module.entity';
import { StationShipyardService } from '../../modules/spacecraft/station-shipyard.service';
import { shipyardBaseStats } from '../../modules/spacecraft/shipyard-base-stats';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const xWing = 'REBEL_FIGHTER_X_WING';
const bWing = 'REBEL_FIGHTER_B_WING';

describe('Explicit ship class values in consumers (PostgreSQL)', () => {
  let source: DataSource;
  let data: GameDataService;
  let editor: ShipEditorService;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => {
    await resetDatabase(source);
    data = new GameDataService(source);
    await data.onModuleInit();
    editor = new ShipEditorService(source,data,new GameDataChangeLogService(source));
  });
  afterAll(async () => source?.destroy());

  async function location() {
    const layer = await source.getRepository('Layer').save({ name:'Werftprüfung',width:1,height:1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId:layer.id,cx:1,cy:1,fieldTypeId:fieldType.id });
    return (await source.getRepository('SpaceLocation').findOneByOrFail({galaxyFieldId:field.id})).id;
  }

  it('exposes edited crew, sensor and zero EPS values through both yards, encyclopedia and commissioning', async () => {
    const admin = await createUser(source,{isAdmin:true,faction:Faction.REBEL_ALLIANCE});
    const original = await editor.list();
    const x = original.classes.find(c=>c.key===xWing)!;
    const layout = original.layouts.find(l=>l.shipClassKey===xWing)!;
    await editor.change(admin.id,'classes',xWing,{...x,crewMax:5,sensorRangeBase:7,epsBase:0});
    await editor.change(admin.id,'layouts',xWing,{...layout,slots:[]});
    await data.onModuleInit();
    const hull = await source.getRepository(ShipClassDef).findOneByOrFail({key:xWing});
    const place = await location();
    const stationClass = await source.getRepository(ShipClassDef).findOneByOrFail({key:'REBEL_SHIPYARD'});
    const station = await source.getRepository(Spacecraft).save({name:'Raumwerft',shipClassId:stationClass.id,
      userId:admin.id,locationId:place,kind:SpacecraftKind.STATION,stationRole:StationRole.SHIPYARD,dockCapacity:2});
    const yards = new StationShipyardService(source,source.getRepository(ColonyShipBuildQueue),source.getRepository(ShipClassDef),
      {} as never,{isShipClassUnlocked:async()=>true,hasTech:async()=>true,hasResearchRequirement:async()=>true} as never,source.getRepository(User),data);
    const overview = await yards.overview(station.id,admin.id);
    const option = overview.options.find(o=>o.key===xWing)!;
    expect(option).toMatchObject({crewMin:1,crewMax:5,layout:{slots:[],baseStats:{baseCrew:1,reactorLimit:100,baseSensorRange:7,baseEps:0}}});
    const projection = Object.assign(Object.create(ColonyProjectionService.prototype),{gameData:data}) as {
      shipyardBaseStats(hull:ShipClassDef):ReturnType<typeof shipyardBaseStats>;
    };
    expect(projection.shipyardBaseStats(hull)).toEqual(option.layout.baseStats);
    const encyclopedia = Object.assign(Object.create(DatabaseService.prototype),{gameData:data,factionService:{findById:async()=>null}}) as {
      toHullDetail(hull:ShipClassDef,kind:DatabaseHullDetailDto['kind']):Promise<DatabaseHullDetailDto>;
    };
    expect(await encyclopedia.toHullDetail(hull,'SHIP')).toMatchObject({crewMin:1,crewMax:5,sensorRange:7,epsCapacity:0});
    const ship = await source.transaction(manager=>commissionShip(manager,data,{hull,userId:admin.id,
      name:'Neubau',locationId:place,fit:[],load:'EMPTY',crew:'NONE'}));
    expect(ship).toMatchObject({crewRequired:1,crewMax:5,energyMax:0,modules:[]});
    expect(data.getShipClassDefByKey(bWing)).toMatchObject({crewMin:1,crewMax:2});
  });

  it('keeps station module edits, their order and explicit empty lists through audit and reload', async () => {
    const admin = await createUser(source,{isAdmin:true});
    const original = (await editor.list()).classes.find(c=>c.key==='REBEL_OUTPOST')!;
    const station = original.station!;
    const ids = [station.specialModuleCommodityIds[5],station.specialModuleCommodityIds[0]];
    await editor.change(admin.id,'classes',original.key,{...original,station:{...station,requiredWorkbees:0,specialModuleCommodityIds:ids}});
    expect(data.getShipClassDefByKey(original.key)?.station).toMatchObject({requiredWorkbees:0,specialModuleCommodityIds:ids});
    await expect(editor.change(admin.id,'classes',original.key,{...original,station:{...station,specialModuleCommodityIds:[99999999]}})).rejects.toThrow('Stationsmodul');
    await expect(editor.change(admin.id,'classes',original.key,{...original,station:{...station,specialModuleCommodityIds:[ids[0],ids[0]]}})).rejects.toThrow('Stationsmodul');
    await editor.change(admin.id,'classes',original.key,{...original,buildCosts:[],station:{...station,specialModuleCommodityIds:[]}});
    await data.onModuleInit();
    expect(data.getShipClassDefByKey(original.key)).toMatchObject({buildCosts:[],station:{specialModuleCommodityIds:[]}});
    const audit = await new GameDataChangeLogService(source).list({domain:'ship_class',entityKey:original.key});
    expect(audit).toHaveLength(2);
    expect(audit.some(row=>(row.after as unknown as ShipClassDef & {station:{specialModuleCommodityIds:number[]}}).station.specialModuleCommodityIds.length===0)).toBe(true);
    const failingLog = new GameDataChangeLogService(source);
    jest.spyOn(failingLog,'record').mockRejectedValueOnce(new Error('audit'));
    const failingEditor = new ShipEditorService(source,data,failingLog);
    await expect(failingEditor.change(admin.id,'classes',original.key,original)).rejects.toThrow('audit');
    expect(data.getShipClassDefByKey(original.key)?.station?.specialModuleCommodityIds).toEqual([]);
    expect((await editor.list()).classes.find(c=>c.key===original.key)?.station?.specialModuleCommodityIds).toEqual([]);
  });

  it('refuses deleting a fabrication item referenced by a station class', async () => {
    const admin = await createUser(source,{isAdmin:true});
    const moduleId = 800000263;
    const [{n}] = await source.query('SELECT count(*)::int AS n FROM ship_class_station_modules WHERE "commodityId"=$1',[moduleId]);
    expect(n).toBeGreaterThan(0);
    const fabrication = new FabricationEditorService(source,data,new GameDataChangeLogService(source));
    const item = data.getFabricationItemByOutputCommodity(moduleId)!;
    await expect(fabrication.change(admin.id,'items',item.itemKey,undefined)).rejects.toThrow('Verweise');
    expect(data.getFabricationItemByOutputCommodity(moduleId)).toBeDefined();
  });

  it('rejects module classification changes that invalidate existing station references', async () => {
    const admin = await createUser(source,{isAdmin:true});
    const log = new GameDataChangeLogService(source);
    const fabrication = new FabricationEditorService(source,data,log);
    const item = (await fabrication.list()).items.find(row=>row.outputCommodityId===800000263)!;
    await expect(fabrication.change(admin.id,'items',item.itemKey,{...item,shipyardType:'SENSORS'})).rejects.toThrow('Stationsverweise');
    expect(data.getFabricationItemByOutputCommodity(item.outputCommodityId)?.shipyardType).toBe('SPECIAL');
    expect((await fabrication.list()).items.find(row=>row.itemKey===item.itemKey)?.shipyardType).toBe('SPECIAL');
    expect(await log.list({domain:'fabrication_item',entityKey:item.itemKey})).toEqual([]);
  });

  it('applies the crew transport capacity to instances only while it is active and intact', async () => {
    const hull = await source.getRepository(ShipClassDef).findOneByOrFail({key:xWing});
    const module = source.getRepository(SpacecraftModule).create({moduleType:'Crewtransport-Modul',level:3,integrity:100,isActive:true});
    const stats = new SpacecraftStatsService(data);
    expect(stats.calculateStats(hull,[module]).crewMax).toBe(32);
    module.integrity=0;
    expect(stats.calculateStats(hull,[module]).crewMax).toBe(2);
    module.integrity=100;
    module.isActive=false;
    expect(stats.calculateStats(hull,[module]).crewMax).toBe(2);
    expect(data.getShipClassDefByKey(xWing)?.crewMax).toBe(2);
  });
});
