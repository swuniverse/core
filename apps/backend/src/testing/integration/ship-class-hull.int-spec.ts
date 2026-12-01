import { DataSource } from 'typeorm';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../../modules/spacecraft/entities/spacecraft.entity';
import { ShipClassService } from '../../modules/spacecraft/ship-class.service';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const classDef = (key: string, buildMode: string, hullBase: number) => ({
  key, name: key, category: 'FIGHTER', role: 'PULSE', factionKey: null, unlockTechId: null,
  buildTimeTicks: 0, cargoCapacity: 0, crewMin: 1, crewMax: 1,
  hullBase, shieldBase: 1, epsBase: 1, batteryBase: 0,
  reactorBase: 0, warpdriveBase: 0, evadeBase: 0, hitChanceBase: 0,
  sensorRangeBase: 0, torpedoStorageBase: 0, flightEnergyCost: 0,
  prestige: 0, starterAllowed: false, isNpc: false, buildMode, sizeClass: 1,
});

describe('ships of hull classes', () => {
  let source: DataSource;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  it('are pulled to the class hull on every seeding, however they were built', async () => {
    const defs = [classDef('TEST_HULL_FIGHTER', 'HULL', 150), classDef('TEST_MODULE_CORVETTE', 'MODULE', 400)];
    const gameData = { getShipClassDefs: () => defs } as unknown as GameDataService;
    const classes = source.getRepository(ShipClassDef);
    const service = new ShipClassService(classes, source.getRepository(FactionEntity), gameData);
    await service.seedDefaults();

    const user = await createUser(source);
    const layer = await source.getRepository('Layer').save({ name: 'Rand', width: 2, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    const hullClass = await classes.findOneByOrFail({ key: 'TEST_HULL_FIGHTER' });
    const moduleClass = await classes.findOneByOrFail({ key: 'TEST_MODULE_CORVETTE' });
    const ships = source.getRepository(Spacecraft);
    const ship = async (name: string, shipClassId: number, hull: number, hullMax: number) =>
      (await ships.save({ name, userId: user.id, shipClassId, locationId, runtimeSystems: {}, hull, hullMax } as never) as unknown as { id: number }).id;
    const grown = await ship('mit Modulen gebaut', hullClass.id, 185, 185);
    const damaged = await ship('beschädigt', hullClass.id, 100, 175);
    const exact = await ship('schon richtig', hullClass.id, 120, 150);
    const module = await ship('Modulschiff', moduleClass.id, 520, 520);

    await service.seedDefaults();

    const state = async (id: number) => ships.findOneByOrFail({ id }).then(({ hull, hullMax }) => ({ hull, hullMax }));
    expect(await state(grown)).toEqual({ hull: 150, hullMax: 150 });
    expect(await state(damaged)).toEqual({ hull: 100, hullMax: 150 });
    expect(await state(exact)).toEqual({ hull: 120, hullMax: 150 });
    expect(await state(module)).toEqual({ hull: 520, hullMax: 520 });
  });
});
