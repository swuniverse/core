import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { ShuttleService } from './shuttle.service';
import {
  Spacecraft,
  SpacecraftKind,
  StationRole,
} from './entities/spacecraft.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { Crew } from '../colony/entities/crew.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { COLONY_FUNCTION_IDS } from '../colony/colony.constants';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyStatsService } from '../colony/colony-stats.service';
import { ColonyEconomyService } from '../colony/colony-economy.service';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { MessagingService } from '../messaging/messaging.service';
import { StationConstructionService } from './station-construction.service';
import { holdUsed } from './ship-hold';

const hangar = {
  shipClassKey: 'SHUTTLE_TEST',
  hangarCommodityId: 800000314,
  crewRequired: 2,
  defaultModuleCommodityIds: [1, 2, 3],
};
const workbee = {
  ...hangar,
  shipClassKey: 'REBEL_WORKBEE_DROID',
  hangarCommodityId: 800000278,
  crewRequired: 1,
};
const gameData = {
  isDesignFighter: () => false,
  getShipClassDefByKey: (key: string) => key === 'REBEL_CONSTRUCTION' ? {
    buildCosts: [{commodityId:800000276,amount:100},{commodityId:800000284,amount:50}],
    station: {location:'EVERYWHERE',buildLimit:2,requiredWorkbees:5,dockCapacity:50,specialModuleCommodityIds:[]},
  } : undefined,
  getHangarShipDef: (key: string) =>
    key === hangar.shipClassKey
      ? hangar
      : key === workbee.shipClassKey
        ? workbee
        : undefined,
  getHangarShipDefByCommodity: (id: number) =>
    id === 800000314 ? hangar : id === 800000278 ? workbee : undefined,
  isSmallCraftCommodity: (id: number) =>
    id === 800000314 || (id >= 800000278 && id <= 800000282),
  getCommodity: (id: number) => ({
    id,
    name: id === 800000314 ? 'Test-Shuttle' : 'Workbee',
    isWorkbee: [800000278, 800000279, 800000280, 800000281, 800000282].includes(id),
  }),
  getAllModules: () => [
    { name: 'Shuttlerampe', secret: { shuttleLaunchCapacity: 1 } },
  ],
  getFabricationItemByOutputCommodity: (id: number) => ({
    moduleType: ['Sensoren', 'Hyperantrieb', 'Schilde'][id - 1],
    moduleCategory: ['SENSORS', 'HYPERDRIVE', 'SHIELDS'][id - 1],
    moduleLevel: 1,
  }),
} as unknown as GameDataService;

describe('Shuttles (PostgreSQL)', () => {
  let db: DataSource;
  let service: ShuttleService;
  let carrier: Spacecraft;
  let colony: Colony;
  let shuttleClass: ShipClassDef;
  let otherLocation: number;
  let storageMax = 100;
  let crewLimit = 10;
  let activeAirfield = true;
  const delivered = jest.fn();
  const send = async (...args: unknown[]) => {
    (args[6] as { afterCommit: Array<() => void> }).afterCommit.push(() =>
      delivered(args[1]),
    );
  };
  const messaging = { sendSystem: jest.fn(send) };
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    messaging.sendSystem.mockImplementation(send);
    storageMax = 100;
    crewLimit = 10;
    activeAirfield = true;
    await resetDatabase(db, { withoutShipClasses: true });
    const owner = await createUser(db);
    const hull = await db.getRepository(ShipClassDef).save({
      key: 'CARRIER',
      name: 'Träger',
      category: 'SHIP',
      role: 'FREIGHTER',
      shuttleSlots: 2,
    });
    shuttleClass = await db.getRepository(ShipClassDef).save({
      key: 'SHUTTLE_TEST',
      name: 'Test-Shuttle',
      category: 'SHIP',
      role: 'SHUTTLE',
      epsBase: 20,
      warpdriveBase: 10,
      reactorBase: 5,
      batteryBase: 5,
      crewMin: 2,
      crewMax: 3,
      cargoCapacity: 5,
      shieldBase: 0,
    });
    await db.getRepository(ShipClassDef).save({
      ...shuttleClass,
      id: undefined,
      key: 'REBEL_WORKBEE_DROID',
      name: 'Workbee',
      role: 'WORKBEE',
      crewMin: 1,
      epsBase: 10,
    });
    const layer = await db
      .getRepository(Layer)
      .save({ name: 'Shuttle layer', width: 5, height: 5, isHidden: false });
    const system = await db.getRepository(StarSystem).save({
      name: 'Shuttle system',
      layerId: layer.id,
      cx: 1,
      cy: 1,
      systemTypeId: 1,
    });
    const field = await db
      .getRepository(SystemField)
      .save({ starSystemId: system.id, sx: 1, sy: 1, fieldTypeId: 1 });
    const otherField = await db
      .getRepository(SystemField)
      .save({ starSystemId: system.id, sx: 2, sy: 1, fieldTypeId: 1 });
    const location = await db
      .getRepository(SpaceLocation)
      .findOneByOrFail({ systemFieldId: field.id });
    otherLocation = (
      await db
        .getRepository(SpaceLocation)
        .findOneByOrFail({ systemFieldId: otherField.id })
    ).id;
    carrier = await db.getRepository(Spacecraft).save({
      name: 'Träger',
      shipClassId: hull.id,
      userId: owner.id,
      locationId: location.id,
      energy: 100,
      energyMax: 100,
      epsMax: 100,
      crewRequired: 2,
      crewMax: 10,
      cargoMax: 20,
      crew: 4,
    });
    await db.getRepository(SpacecraftModule).save({
      spacecraftId: carrier.id,
      category: 'SPECIAL',
      moduleType: 'Shuttlerampe',
      level: 1,
      integrity: 100,
      isActive: true,
    });
    await db
      .getRepository(CargoItem)
      .save({ spacecraftId: carrier.id, commodityId: 800000314, amount: 1 });
    await addCrew(carrier.id, 4);
    colony = await db.getRepository(Colony).save({
      name: 'Basis',
      userId: owner.id,
      colonyClassId: 800800001,
      systemFieldId: field.id,
      starSystemId: system.id,
      posX: 1,
      posY: 1,
    });
    await db
      .getRepository(ColonyChangeable)
      .save({ colonyId: colony.id, trainedCrew: 0 });
    service = new ShuttleService(
      db,
      gameData,
      {
        calculateSummary: () => ({ effectiveStorageMax: storageMax }),
      } as unknown as ColonyStatsService,
      {
        // The number has to be the landing pad's, otherwise no shuttle ever lands.
        hasActiveFunction: (_colony: Colony, id: number) => activeAirfield && id === COLONY_FUNCTION_IDS.AIRFIELD,
      } as unknown as ColonyEconomyService,
      { getLocalCrewLimit: () => crewLimit } as unknown as ColonyCrewService,
      messaging as unknown as MessagingService,
    );
  });
  async function addCrew(shipId: number, amount: number) {
    for (let index = 0; index < amount; index++) {
      const crew = await db
        .getRepository(Crew)
        .save({ userId: carrier.userId, name: `Crew ${shipId}/${index}` });
      await db.getRepository(CrewAssignment).save({
        crewId: crew.id,
        userId: carrier.userId,
        spacecraftId: shipId,
        colonyId: null,
        tradePostId: null,
        slot: null,
      });
    }
  }
  async function launch() {
    return (await service.launch(carrier.id, carrier.userId, 800000314)).shipId;
  }
  async function snapshot() {
    return {
      ships: await db.getRepository(Spacecraft).find({ order: { id: 'ASC' } }),
      cargo: await db.getRepository(CargoItem).find({ order: { id: 'ASC' } }),
      crew: await db
        .getRepository(CrewAssignment)
        .find({ order: { crewId: 'ASC' } }),
      storage: await db
        .getRepository(ColonyStorage)
        .find({ order: { id: 'ASC' } }),
    };
  }
  it('launches a configured ship at the carrier location, charges full EPS and moves only excess crew', async () => {
    const before = await snapshot();
    const id = await launch();
    const ship = await db
      .getRepository(Spacecraft)
      .findOneOrFail({ where: { id }, relations: ['modules'] });
    expect(ship).toMatchObject({
      shipClassId: shuttleClass.id,
      userId: carrier.userId,
      locationId: carrier.locationId,
      energy: 20,
      epsMax: 20,
      warpdrive: 10,
      crew: 2,
      crewRequired: 2,
      shuttleCommodityId: 800000314,
    });
    expect(ship.modules).toHaveLength(3);
    expect(ship.runtimeSystems.DEFLECTOR).toBeUndefined();
    expect(ship.runtimeSystems.LIFE_SUPPORT).toMatchObject({ active: true });
    expect(ship.runtimeSystems.SHIELDS).toMatchObject({ active: false });
    expect(ship.runtimeSystems.WARPDRIVE).toMatchObject({ active: false });
    const after = await snapshot();
    expect(after.ships.find((row) => row.id === carrier.id)).toMatchObject({
      energy: 80,
      crew: 2,
    });
    expect(after.cargo).toEqual([]);
    expect(
      after.crew
        .filter((row) => row.spacecraftId === carrier.id)
        .map((row) => row.crewId),
    ).toEqual(before.crew.slice(0, 2).map((row) => row.crewId));
    expect(after.crew.filter((row) => row.spacecraftId === id)).toHaveLength(2);
    expect(delivered).toHaveBeenCalledWith(
      expect.stringContaining('gestartet'),
    );
  });
  it('stores a nearby shuttle, preserving its cargo and crew and removing its runtime ship/modules', async () => {
    const id = await launch();
    await db
      .getRepository(CargoItem)
      .save({ spacecraftId: id, commodityId: 800000353, amount: 4 });
    const data = await service.get(carrier.id, carrier.userId);
    expect(data.nearby).toEqual([
      { id, name: 'Test-Shuttle', blockReason: null },
    ]);
    await service.store(carrier.id, carrier.userId, id);
    expect(await db.getRepository(Spacecraft).findOneBy({ id })).toBeNull();
    expect(
      await db.getRepository(SpacecraftModule).countBy({ spacecraftId: id }),
    ).toBe(0);
    expect(
      await db
        .getRepository(CrewAssignment)
        .countBy({ spacecraftId: carrier.id }),
    ).toBe(4);
    expect(
      (
        await db
          .getRepository(CargoItem)
          .findOneByOrFail({ spacecraftId: carrier.id, commodityId: 800000314 })
      ).amount,
    ).toBe(1);
    expect(
      (
        await db
          .getRepository(CargoItem)
          .findOneByOrFail({ spacecraftId: carrier.id, commodityId: 800000353 })
      ).amount,
    ).toBe(4);
    expect(await holdUsed(db.manager, carrier.id)).toBe(5);
  });
  describe('a shuttle that is taken in stays the ship it was', () => {
    const SHUTTLE = 800000314;
    const fitOf = async (spacecraftId: number) =>
      (await db.getRepository(SpacecraftModule).find({ where: { spacecraftId }, order: { id: 'ASC' } })).map(({ moduleType, level, slotId }) => ({ moduleType, level, slotId }));
    let fit: Awaited<ReturnType<typeof fitOf>>;
    const landed = async (repo: typeof CargoItem | typeof ColonyStorage, where: object) =>
      ((await db.getRepository<CargoItem | ColonyStorage>(repo).findOneBy({ commodityId: SHUTTLE, ...where }))?.landedShips ?? []).map(({ name }) => name);

    /** One refitted, renamed shuttle and a new one aboard. */
    beforeEach(async () => {
      const id = await launch();
      await db.getRepository(Spacecraft).update(id, { name: 'Falke' });
      await db.getRepository(SpacecraftModule).update({ spacecraftId: id, moduleType: 'Sensoren' }, { moduleType: 'Langstreckensensoren', level: 2, slotId: 's1' });
      fit = await fitOf(id);
      await service.store(carrier.id, carrier.userId, id);
      await db.getRepository(CargoItem).increment({ spacecraftId: carrier.id, commodityId: SHUTTLE }, 'amount', 1);
    });
    const start = async () => {
      const { stored } = await service.get(carrier.id, carrier.userId);
      const falke = stored.find(({ name }) => name === 'Falke')!;
      const { shipId } = await service.launch(carrier.id, carrier.userId, SHUTTLE, falke.landedKey);
      expect(await fitOf(shipId)).toEqual(fit);
      expect(await db.getRepository(Spacecraft).findOneByOrFail({ id: shipId })).toMatchObject({ name: 'Falke' });
    };

    it('starts from the ramp by choice, the new one stays', async () => {
      expect((await service.get(carrier.id, carrier.userId)).stored).toMatchObject([{ name: 'Falke', amount: 1 }, { name: 'Test-Shuttle', amount: 1 }]);
      await start();
      expect((await service.get(carrier.id, carrier.userId)).stored).toMatchObject([{ name: 'Test-Shuttle', amount: 1 }]);
    });

    it('goes to a colony and back, after the new one', async () => {
      const move = (amount: number) => service.transferStored(colony.id, carrier.userId, carrier.id, [{ commodityId: SHUTTLE, amount }]);
      const places = async () => [await landed(CargoItem, { spacecraftId: carrier.id }), await landed(ColonyStorage, { colonyId: colony.id })];
      await move(-1);
      expect(await places()).toEqual([['Falke'], []]);
      await move(-1);
      expect(await places()).toEqual([[], ['Falke']]);
      await move(2);
      expect(await places()).toEqual([['Falke'], []]);
      await start();
    });

    it('goes to a station and back', async () => {
      const station = await db.getRepository(Spacecraft).save({
        name: 'Station', shipClassId: carrier.shipClassId, userId: carrier.userId, locationId: carrier.locationId,
        kind: SpacecraftKind.STATION, stationRole: StationRole.BASE, status: 'IDLE', cargoMax: 50, crew: 1, crewRequired: 0,
      } as object) as Spacecraft;
      await db.getRepository(Spacecraft).update(carrier.id, { dockedAtId: station.id });
      const move = (amount: number) => service.transferStationStored(station.id, carrier.userId, carrier.id, [{ commodityId: SHUTTLE, amount }]);
      await move(-2);
      expect(await landed(CargoItem, { spacecraftId: station.id })).toEqual(['Falke']);
      await move(2);
      await start();
    });

    it('lands on a colony unchanged', async () => {
      const { stored } = await service.get(carrier.id, carrier.userId);
      const { shipId } = await service.launch(carrier.id, carrier.userId, SHUTTLE, stored[0].landedKey);
      await service.land(shipId, carrier.userId, colony.id);
      const row = await db.getRepository(ColonyStorage).findOneByOrFail({ colonyId: colony.id, commodityId: SHUTTLE });
      expect(row.landedShips).toMatchObject([{ name: 'Falke', fit }]);
    });
  });
  it('lands in an owned colony at the actual orbit and returns hull, cargo and crew atomically', async () => {
    const id = await launch();
    await db
      .getRepository(CargoItem)
      .save({ spacecraftId: id, commodityId: 800000353, amount: 3 });
    expect((await service.get(id, carrier.userId)).colonies).toEqual([
      { id: colony.id, name: 'Basis', blockReason: null },
    ]);
    await service.land(id, carrier.userId, colony.id);
    expect(await db.getRepository(Spacecraft).findOneBy({ id })).toBeNull();
    expect(
      await db.getRepository(CrewAssignment).countBy({ colonyId: colony.id }),
    ).toBe(2);
    expect(
      (
        await db
          .getRepository(ColonyChangeable)
          .findOneByOrFail({ colonyId: colony.id })
      ).trainedCrew,
    ).toBe(2);
    expect(
      (
        await db
          .getRepository(ColonyStorage)
          .findOneByOrFail({ colonyId: colony.id, commodityId: 800000314 })
      ).amount,
    ).toBe(1);
    expect(
      (
        await db
          .getRepository(ColonyStorage)
          .findOneByOrFail({ colonyId: colony.id, commodityId: 800000353 })
      ).amount,
    ).toBe(3);
  });
  it('uses the same launch and storage for stations and preserves original Workbee commodity variants', async () => {
    await db
      .getRepository(Spacecraft)
      .update(carrier.id, { kind: SpacecraftKind.STATION });
    await db
      .getRepository(CargoItem)
      .update({ spacecraftId: carrier.id }, { commodityId: 800000279 });
    const id = (await service.launch(carrier.id, carrier.userId, 800000279)).shipId;
    expect(
      (await db.getRepository(Spacecraft).findOneByOrFail({ id }))
        .shuttleCommodityId,
    ).toBe(800000279);
    await service.store(carrier.id, carrier.userId, id);
    expect(
      (
        await db
          .getRepository(CargoItem)
          .findOneByOrFail({ spacecraftId: carrier.id, commodityId: 800000279 })
      ).amount,
    ).toBe(1);
  });
  it('can take back a Workbee docked at its own station through shared shuttle storage', async () => {
    await db
      .getRepository(Spacecraft)
      .update(carrier.id, { kind: SpacecraftKind.STATION });
    await db
      .getRepository(CargoItem)
      .update({ spacecraftId: carrier.id }, { commodityId: 800000278 });
    const id = (await service.launch(carrier.id, carrier.userId, 800000278)).shipId;
    await db.getRepository(Spacecraft).update(id, { dockedAtId: carrier.id });
    await service.store(carrier.id, carrier.userId, id);
    expect(await db.getRepository(Spacecraft).findOneBy({ id })).toBeNull();
  });
  it.each([
    'module',
    'destroyed',
    'cooldown',
    'crew',
    'EPS',
    'unknown',
    'stock',
    'shields',
    'warp',
    'cloak',
  ])('rejects launch with %s without mutation', async (reason) => {
    let commodity = 800000314;
    if (reason === 'module')
      await db
        .getRepository(SpacecraftModule)
        .delete({ spacecraftId: carrier.id });
    if (reason === 'destroyed')
      await db
        .getRepository(SpacecraftModule)
        .update({ spacecraftId: carrier.id }, { integrity: 0 });
    if (reason === 'cooldown')
      await db
        .getRepository(SpacecraftModule)
        .update({ spacecraftId: carrier.id }, { cooldown: 1 });
    if (reason === 'crew')
      await db
        .getRepository(Spacecraft)
        .update(carrier.id, { crewRequired: 4 });
    if (reason === 'EPS')
      await db.getRepository(Spacecraft).update(carrier.id, { energy: 19 });
    if (reason === 'unknown') commodity = 800000325;
    if (reason === 'stock')
      await db.getRepository(CargoItem).delete({ spacecraftId: carrier.id });
    if (['shields', 'warp', 'cloak'].includes(reason)) {
      const key =
        reason === 'shields'
          ? 'SHIELDS'
          : reason === 'warp'
            ? 'WARPDRIVE'
            : 'CLOAK';
      await db.getRepository(SpacecraftModule).save({
        spacecraftId: carrier.id,
        category:
          reason === 'cloak'
            ? 'SPECIAL'
            : reason === 'shields'
              ? 'SHIELDS'
              : 'HYPERDRIVE',
        moduleType: reason === 'cloak' ? 'Tarnvorrichtung' : 'Test',
        integrity: 100,
        isActive: true,
      });
      await db.getRepository(Spacecraft).update(carrier.id, {
        runtimeSystems: {
          [key]: { active: true, integrity: 100, cooldown: 0 },
        },
      });
    }
    const before = await snapshot();
    await expect(
      service.launch(carrier.id, carrier.userId, commodity),
    ).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
  it.each([
    'slots',
    'stored shuttle cargo',
    'cargo',
    'quarters',
    'position',
    'fleet',
    'tractor',
  ])('rejects storing with %s without partial transfer', async (reason) => {
    const id = await launch();
    if (reason === 'slots')
      await db
        .getRepository(CargoItem)
        .save({ spacecraftId: carrier.id, commodityId: 800000314, amount: 2 });
    if (reason === 'stored shuttle cargo')
      await db.getRepository(CargoItem).save({
        spacecraftId: id,
        commodityId: 800000314,
        amount: 2,
      });
    if (reason === 'cargo')
      await db.getRepository(Spacecraft).update(carrier.id, { cargoMax: 0 });
    if (reason === 'quarters')
      await db.getRepository(Spacecraft).update(carrier.id, { crewMax: 2 });
    if (reason === 'position')
      await db
        .getRepository(Spacecraft)
        .update(id, { locationId: otherLocation });
    if (reason === 'fleet') {
      // A real fleet belongs to the owner; dropping a member must be explicit.
      const [fleet] = await db.query(
        `INSERT INTO fleets (name,"userId","leaderId") VALUES ('Test',$1,$2) RETURNING id`,
        [carrier.userId, id],
      );
      await db.getRepository(Spacecraft).update(id, { fleetId: fleet.id });
    }
    if (reason === 'tractor')
      await db
        .getRepository(Spacecraft)
        .update(carrier.id, { tractoredShipId: id });
    const before = await snapshot();
    await expect(
      service.store(carrier.id, carrier.userId, id),
    ).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
  it.each([
    'airfield',
    'crew capacity',
    'storage',
    'position',
    'owner',
    'abandoned',
  ])('rejects landing with %s without losing ship or crew', async (reason) => {
    const id = await launch();
    if (reason === 'airfield') activeAirfield = false;
    if (reason === 'crew capacity') crewLimit = 1;
    if (reason === 'storage') storageMax = 0;
    if (reason === 'position')
      await db
        .getRepository(Spacecraft)
        .update(id, { locationId: otherLocation });
    if (reason === 'owner')
      await db
        .getRepository(Colony)
        .update(colony.id, { userId: (await createUser(db)).id });
    if (reason === 'abandoned')
      await db.getRepository(Colony).update(colony.id, { isAbandoned: true });
    const before = await snapshot();
    await expect(service.land(id, carrier.userId, colony.id)).rejects.toThrow();
    expect(await snapshot()).toEqual(before);
  });
  it('requires the owner for read, launch, store and land', async () => {
    const id = await launch();
    const other = await createUser(db);
    await expect(service.get(carrier.id, other.id)).rejects.toThrow(
      'nicht gefunden',
    );
    await expect(service.launch(carrier.id, other.id, 800000314)).rejects.toThrow(
      'nicht gefunden',
    );
    await expect(service.store(carrier.id, other.id, id)).rejects.toThrow(
      'nicht gefunden',
    );
    await expect(service.land(id, other.id, colony.id)).rejects.toThrow(
      'nicht gefunden',
    );
  });
  it('rolls back a complete launch when messaging fails and delivers no notification', async () => {
    const before = await snapshot();
    messaging.sendSystem.mockRejectedValueOnce(new Error('mail failed'));
    await expect(launch()).rejects.toThrow('mail failed');
    expect(await snapshot()).toEqual(before);
    expect(delivered).not.toHaveBeenCalled();
  });
  it('fails fast on locked source cargo and prevents double launch', async () => {
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    const before = await snapshot();
    try {
      await runner.manager.findOne(CargoItem, {
        where: { spacecraftId: carrier.id },
        lock: { mode: 'pessimistic_write' },
      });
      await expect(launch()).rejects.toThrow('gesperrt');
      expect(await snapshot()).toEqual(before);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
    const results = await Promise.allSettled([launch(), launch()]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      await db
        .getRepository(Spacecraft)
        .countBy({ shipClassId: shuttleClass.id }),
    ).toBe(1);
  });
  it('uses module capacity for stations without hull shuttle slots and respects storage limits for colony transfers', async () => {
    await db
      .getRepository(ShipClassDef)
      .update(carrier.shipClassId, { shuttleSlots: 0 });
    await db
      .getRepository(Spacecraft)
      .update(carrier.id, { kind: SpacecraftKind.STATION });
    await db.getRepository(CargoItem).delete({ spacecraftId: carrier.id });
    await db
      .getRepository(ColonyStorage)
      .save({ colonyId: colony.id, commodityId: 800000314, amount: 2 });
    await service.transferStored(colony.id, carrier.userId, carrier.id, [
      { commodityId: 800000314, amount: 1 },
    ]);
    expect((await service.get(carrier.id, carrier.userId)).capacity).toBe(1);
    const before = await snapshot();
    await expect(
      service.transferStored(colony.id, carrier.userId, carrier.id, [
        { commodityId: 800000314, amount: 1 },
      ]),
    ).rejects.toThrow('belegt');
    expect(await snapshot()).toEqual(before);
    await service.transferStored(colony.id, carrier.userId, carrier.id, [
      { commodityId: 800000314, amount: -1 },
    ]);
    expect(
      (
        await db
          .getRepository(ColonyStorage)
          .findOneByOrFail({ colonyId: colony.id, commodityId: 800000314 })
      ).amount,
    ).toBe(2);
  });
  it('shortens colony transfers to free colony storage like STU', async () => {
    await db
      .getRepository(ColonyStorage)
      .save({ colonyId: colony.id, commodityId: 800000314, amount: 1 });
    storageMax = 1;
    const result = await service.transferStored(
      colony.id,
      carrier.userId,
      carrier.id,
      [{ commodityId: 800000314, amount: -1 }],
    );
    expect(result.message).toBe(
      'Transfer von 1 Test-Shuttle von der Träger nicht möglich - kein freier Lagerplatz auf Kolonie vorhanden',
    );
    storageMax = 2;
    expect(
      (
        await service.transferStored(colony.id, carrier.userId, carrier.id, [
          { commodityId: 800000314, amount: -1 },
        ])
      ).message,
    ).toBe('Es wurden 1 Test-Shuttle von der Träger transferiert');
  });
  describe('station shuttle management (STU B_MANAGE_SHUTTLES)', () => {
    let station: Spacecraft;
    beforeEach(async () => {
      const hull = await db.getRepository(ShipClassDef).save({
        key: 'OUTPOST_TEST',
        name: 'Außenposten',
        category: 'STATION',
        role: 'OUTPOST',
      });
      station = await db.getRepository(Spacecraft).save({
        name: 'Avanti',
        kind: SpacecraftKind.STATION,
        stationRole: StationRole.OUTPOST,
        shipClassId: hull.id,
        userId: carrier.userId,
        locationId: carrier.locationId,
        cargoMax: 10,
      });
      await db
        .getRepository(CargoItem)
        .save({ spacecraftId: station.id, commodityId: 800000314, amount: 3 });
      await db
        .getRepository(Spacecraft)
        .update(carrier.id, { dockedAtId: station.id });
    });
    const amount = async (spacecraftId: number) =>
      (
        await db
          .getRepository(CargoItem)
          .findOneBy({ spacecraftId, commodityId: 800000314 })
      )?.amount ?? 0;

    it('moves own shuttles both ways within ramp slots', async () => {
      await service.transferStationStored(station.id, carrier.userId, carrier.id, [
        { commodityId: 800000314, amount: 1 },
      ]);
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([2, 2]);
      const before = await snapshot();
      await expect(
        service.transferStationStored(station.id, carrier.userId, carrier.id, [
          { commodityId: 800000314, amount: 1 },
        ]),
      ).rejects.toThrow('belegt');
      expect(await snapshot()).toEqual(before);
      await service.transferStationStored(station.id, carrier.userId, carrier.id, [
        { commodityId: 800000314, amount: -2 },
      ]);
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([0, 4]);
      expect(await holdUsed(db.manager, station.id)).toBe(4);
      expect(messaging.sendSystem).not.toHaveBeenCalled();
    });

    it('only adds shuttles to foreign ships and notifies their owner', async () => {
      const stranger = await createUser(db);
      await db
        .getRepository(Spacecraft)
        .update(carrier.id, { userId: stranger.id });
      const before = await snapshot();
      await expect(
        service.transferStationStored(station.id, carrier.userId, carrier.id, [
          { commodityId: 800000314, amount: -1 },
        ]),
      ).rejects.toThrow('fremden');
      expect(await snapshot()).toEqual(before);
      await service.transferStationStored(station.id, carrier.userId, carrier.id, [
        { commodityId: 800000314, amount: 1 },
      ]);
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([2, 2]);
      expect(messaging.sendSystem).toHaveBeenCalledTimes(1);
      expect(messaging.sendSystem.mock.calls[0][0]).toBe(stranger.id);
      expect(delivered).toHaveBeenCalledWith(
        expect.stringContaining('Die Station Avanti transferiert Shuttles\nEs wurden 1 Test-Shuttle zur Träger transferiert'),
      );
    });

    it('shortens transfers to free storage like STU and refuses without space', async () => {
      await db.getRepository(CargoItem).delete({ spacecraftId: carrier.id });
      await db.getRepository(Spacecraft).update(carrier.id, { cargoMax: 1 });
      const partial = await service.transferStationStored(
        station.id,
        carrier.userId,
        carrier.id,
        [{ commodityId: 800000314, amount: 2 }],
      );
      expect(partial.message).toBe(
        'Es wurden nur 1 Test-Shuttle zur Träger transferiert (Lagerplatz begrenzt)',
      );
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([1, 2]);
      const full = await service.transferStationStored(
        station.id,
        carrier.userId,
        carrier.id,
        [{ commodityId: 800000314, amount: 1 }],
      );
      expect(full.message).toContain('nicht möglich - kein freier Lagerplatz vorhanden');
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([1, 2]);
      await db.getRepository(Spacecraft).update(station.id, { cargoMax: 2 });
      const back = await service.transferStationStored(
        station.id,
        carrier.userId,
        carrier.id,
        [{ commodityId: 800000314, amount: -1 }],
      );
      expect(back.message).toContain('kein freier Lagerplatz auf Station vorhanden');
    });

    it('rejects without docking or the managing role', async () => {
      await db
        .getRepository(Spacecraft)
        .update(station.id, { stationRole: StationRole.SHIPYARD });
      await expect(
        service.transferStationStored(station.id, carrier.userId, carrier.id, [
          { commodityId: 800000314, amount: 1 },
        ]),
      ).rejects.toThrow('verwalten');
      await db.getRepository(Spacecraft).update(station.id, {
        stationRole: StationRole.OUTPOST,
      });
      await db
        .getRepository(Spacecraft)
        .update(carrier.id, { dockedAtId: null });
      await expect(
        service.transferStationStored(station.id, carrier.userId, carrier.id, [
          { commodityId: 800000314, amount: 1 },
        ]),
      ).rejects.toThrow('angedockt');
      expect([await amount(carrier.id), await amount(station.id)]).toEqual([1, 3]);
    });
  });
  it('launches configured docked Workbees for station construction with the same factory and crew transfer', async () => {
    await db.getRepository(CargoItem).delete({ spacecraftId: carrier.id });
    await db.getRepository(CargoItem).save([
      { spacecraftId: carrier.id, commodityId: 800000278, amount: 5 },
      { spacecraftId: carrier.id, commodityId: 800000276, amount: 100 },
      { spacecraftId: carrier.id, commodityId: 800000284, amount: 50 },
    ]);
    await addCrew(carrier.id, 3);
    await db.getRepository(ShipClassDef).save({
      key: 'REBEL_CONSTRUCTION',
      name: 'Konstrukt',
      role: 'CONSTRUCTION',
      category: 'STATION',
      hullBase: 500,
      shieldBase: 0,
      epsBase: 0,
      cargoCapacity: 100,
    });
    const result = await new StationConstructionService(db, gameData).build(
      carrier.id,
      carrier.userId,
    );
    expect(result.workbees).toHaveLength(5);
    for (const ship of result.workbees) {
      expect(ship).toMatchObject({
        dockedAtId: result.station.id,
        crew: 1,
        crewRequired: 1,
        shuttleCommodityId: 800000278,
      });
      expect(
        await db
          .getRepository(SpacecraftModule)
          .countBy({ spacecraftId: ship.id }),
      ).toBe(3);
    }
    expect(
      await db
        .getRepository(CrewAssignment)
        .countBy({ spacecraftId: carrier.id }),
    ).toBe(2);
  });
});
