import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { connectIntegrationDatabase, createUser, resetDatabase } from '../../testing/integration/database';
import { COLONY_FUNCTION_IDS } from '../colony/colony.constants';
import { ColonyOwnershipService } from '../colony/colony-ownership.service';
import { ColonyStorageService } from '../colony/colony-storage.service';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import { Colony } from '../colony/entities/colony.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew } from '../colony/entities/crew.entity';
import { ColonyService } from '../colony/colony.service';
import { ColonyShipBuildplan } from '../colony/entities/colony-ship-buildplan.entity';
import { HangarStartService } from '../colony/hangar-start.service';
import { GameDataService } from '../game-data/game-data.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { SpacecraftTorpedoStorage } from './entities/spacecraft-torpedo-storage.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { commissionShip, type ShipCommission } from './ship-commissioning';
import { hangarFit } from './small-craft-launch';
import { SpacecraftCrewSystemsSubscriber } from './spacecraft-crew-systems.subscriber';

const X_WING = 'REBEL_FIGHTER_X_WING';

describe('Ship commissioning (PostgreSQL)', () => {
  let db: DataSource;
  let gameData: GameDataService;
  let userId: number;
  let hull: ShipClassDef;
  let systemFieldId: number;
  let starSystemId: number;
  let locationId: number;

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    new SpacecraftCrewSystemsSubscriber(db);
    gameData = new GameDataService(db);
    await gameData.onModuleInit();
  });
  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(db, { withoutShipClasses: true });
    userId = (await createUser(db)).id;
    hull = await saveHull(X_WING);
    const layer = await db.getRepository(Layer).save({ name: 'Werft', width: 1, height: 1 });
    starSystemId = (await db.getRepository(StarSystem).save({ name: 'Werft', layerId: layer.id, cx: 1, cy: 1, systemTypeId: 1 })).id;
    systemFieldId = (await db.getRepository(SystemField).save({ starSystemId, sx: 1, sy: 1, fieldTypeId: 1 })).id;
    locationId = (await db.getRepository(SpaceLocation).findOneByOrFail({ systemFieldId })).id;
  });

  async function saveHull(key: string): Promise<ShipClassDef> {
    const def = gameData.getShipClassDefByKey(key)!;
    const repo = db.getRepository(ShipClassDef);
    return repo.findOneByOrFail({ id: (await repo.save(repo.create({ ...(def as object), id: undefined } as object))).id });
  }

  async function commission(order: Partial<ShipCommission>): Promise<Spacecraft> {
    const { id } = await db.transaction((manager) =>
      commissionShip(manager, gameData, {
        hull, name: 'Rot 5', userId, locationId, fit: hangarFit(gameData, hull), load: 'FULL', crew: 'CREATE', ...order,
      }),
    );
    return db.getRepository(Spacecraft).findOneOrFail({ where: { id }, relations: ['modules'] });
  }

  const running = (ship: Spacecraft) =>
    Object.entries(ship.runtimeSystems as Record<string, { active: boolean }>).filter(([, state]) => state.active).map(([key]) => key).sort();

  it('leaves the yard whole, empty, unmanned and switched off', async () => {
    const ship = await commission({ load: 'EMPTY', crew: 'NONE' });
    expect(ship).toMatchObject({ energy: 0, battery: 0, reactorFuel: 0, warpdrive: 0, shields: 0, crew: 0, crewRequired: 1 });
    expect(ship.hullMax).toBeGreaterThan(0);
    expect(ship.hull).toBe(ship.hullMax);
    expect(ship.modules).toHaveLength(hangarFit(gameData, hull).length);
    expect(running(ship)).toEqual([]);
  });

  it('builds in the matrix scanner from the DB module ability, switched off (STU SpacecraftSystemCreation)', async () => {
    const plain = await commission({ crew: 'NONE' });
    expect(plain.runtimeSystems).not.toHaveProperty('MATRIX_SCANNER');

    const matrix = { commodityId: 800000266, moduleType: 'Matrixsensoren', category: 'SPECIAL', level: 3 };
    const ship = await commission({ crew: 'NONE', fit: [...hangarFit(gameData, hull), matrix] });
    expect((ship.runtimeSystems as Record<string, unknown>).MATRIX_SCANNER).toEqual({ active: false, cooldown: 0, integrity: 100 });
  });

  it('launches a TIE without shield, hyperdrive and torpedoes', async () => {
    const tie = await saveHull('EMPIRE_FIGHTER_TIE_LN');
    const ship = await commission({ hull: tie, fit: hangarFit(gameData, tie) });
    expect(ship).toMatchObject({ shields: 0, shieldsMax: 0, warpdrive: 0, warpdriveMax: 0, hull: 140, crewRequired: 1 });
    expect(ship.modules.map(({ category }) => category)).not.toEqual(expect.arrayContaining(['SHIELDS']));
  });

  it('commissions an X-Wing without crew bonuses with room for two', async () => {
    const ship = await commission({ load: 'EMPTY', crew: 'NONE', fit: [] });
    expect(ship).toMatchObject({ crewRequired: 1, crewMax: 2 });
  });

  it('hands over a full ship with exactly the crew it needs and only the startup systems running', async () => {
    const ship = await commission({});
    expect(ship).toMatchObject({
      energy: ship.energyMax, battery: ship.batteryMax, reactorFuel: ship.reactorFuelMax,
      warpdrive: ship.warpdriveMax, shields: ship.shieldsMax, hull: ship.hullMax, crew: 1, crewRequired: 1,
    });
    for (const max of [ship.energyMax, ship.reactorFuelMax, ship.warpdriveMax, ship.shieldsMax]) expect(max).toBeGreaterThan(0);
    expect(await db.getRepository(CrewAssignment).countBy({ spacecraftId: ship.id })).toBe(1);
    expect(running(ship)).toEqual(expect.arrayContaining(['COMPUTER', 'LIFE_SUPPORT', 'REACTOR']));
    for (const key of ['WARPDRIVE', 'SHIELDS', 'WEAPONS', 'TRACTOR_BEAM', 'SHORT_RANGE_SENSORS']) expect(running(ship)).not.toContain(key);
  });

  it('mans a droid ship with droids, and a Vulture with nobody', async () => {
    const munificent = await saveHull('SALVAGE_FRIGATE_MUNIFICENT');
    const frigate = await commission({ hull: munificent, fit: hangarFit(gameData, munificent) });
    expect(frigate).toMatchObject({ crew: 12, crewRequired: 12 });
    const crew = await db.getRepository(CrewAssignment).find({ where: { spacecraftId: frigate.id }, relations: { crew: true } });
    expect(new Set(crew.map((row) => row.crew.speciesId))).toEqual(new Set([0]));
    const vulture = await saveHull('SALVAGE_FIGHTER_VULTURE_DROID');
    expect(await commission({ hull: vulture, fit: hangarFit(gameData, vulture) })).toMatchObject({ crew: 0, crewRequired: 0 });
  });

  it('loads a traded ship to a quarter without battery or shields', async () => {
    const ship = await commission({ load: 'QUARTER', crew: 'NONE' });
    expect(ship).toMatchObject({
      energy: Math.floor(ship.energyMax / 4), reactorFuel: Math.floor(ship.reactorFuelMax / 4),
      warpdrive: Math.floor(ship.warpdriveMax / 4), battery: 0, shields: 0, crew: 0,
    });
  });

  it('builds damaged modules for the admin presets', async () => {
    const ship = await commission({ moduleState: { integrity: 60, isActive: true } });
    expect(ship.modules.every((module) => module.integrity === 60)).toBe(true);
  });

  describe('hangar start', () => {
    let colonyId: number;
    let storage: ColonyStorageService;
    const functions = new Set<number>();

    beforeEach(async () => {
      functions.clear();
      functions.add(COLONY_FUNCTION_IDS.AIRFIELD);
      const def = gameData.getHangarShipDef(X_WING)!;
      colonyId = (await db.getRepository(Colony).save({ name: 'Basis', userId, colonyClassId: 800800001, systemFieldId, starSystemId, posX: 1, posY: 1 })).id;
      await db.getRepository(ColonyChangeable).save({ colonyId, energy: 2 * def.startEnergyCost + 1, trainedCrew: 2 });
      await db.getRepository(ColonyStorage).save({ colonyId, commodityId: def.hangarCommodityId, amount: 1 });
      for (const cost of def.startCosts ?? []) await db.getRepository(ColonyStorage).save({ colonyId, commodityId: cost.commodityId, amount: 2 * cost.amount });
      for (let index = 0; index < 2; index += 1) {
        const crew = await db.getRepository(Crew).save({ userId, name: `Pilot ${index}` });
        await db.getRepository(CrewAssignment).save({ crewId: crew.id, userId, colonyId });
      }
      storage = new ColonyStorageService(db.getRepository(ColonyStorage));
    });

    const hangar = () =>
      new HangarStartService(
        db,
        gameData,
        new ColonyOwnershipService(db.getRepository(Colony)),
        { hasActiveFunction: (_colony: Colony, id: number) => functions.has(id) } as never,
        storage,
        { loadFromColony: async () => undefined } as never,
      );
    const start = (service = hangar()) => service.start(colonyId, userId, hull.id, ' Rot 5 ');
    const state = async () => ({
      ships: await db.getRepository(Spacecraft).count(),
      modules: await db.getRepository(SpacecraftModule).count(),
      changeable: await db.getRepository(ColonyChangeable).findOneByOrFail({ colonyId }),
      storage: await db.getRepository(ColonyStorage).find({ where: { colonyId }, order: { id: 'ASC' } }),
      crew: await db.getRepository(CrewAssignment).find({ order: { crewId: 'ASC' } }),
    });

    it('turns the hull into a crewed, full ship in orbit and charges everything once', async () => {
      const before = await state();
      const { ship } = await start();
      const saved = await db.getRepository(Spacecraft).findOneByOrFail({ id: ship.id });
      expect(saved).toMatchObject({
        name: 'Rot 5', locationId, crew: 1, hull: saved.hullMax, energy: saved.energyMax, shields: saved.shieldsMax,
        reactorFuel: saved.reactorFuelMax, warpdrive: saved.warpdriveMax, battery: saved.batteryMax,
      });
      const after = await state();
      const def = gameData.getHangarShipDef(X_WING)!;
      expect(after.changeable).toMatchObject({ energy: before.changeable.energy - def.startEnergyCost, trainedCrew: 1 });
      expect(after.storage.find((row) => row.commodityId === def.hangarCommodityId)?.amount ?? 0).toBe(0);
      expect(after.crew.map((row) => row.spacecraftId)).toEqual([ship.id, null]);
    });

    it('loses nothing when the start fails halfway', async () => {
      const before = await state();
      jest.spyOn(gameData, 'getAllModules').mockImplementationOnce(() => {
        throw new Error('Ausfall');
      });
      await expect(start()).rejects.toThrow('Ausfall');
      expect(await state()).toEqual(before);
    });

    it('starts the only hull once when pressed twice at the same time', async () => {
      const results = await Promise.allSettled([start(), start()]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect((await state()).ships).toBe(1);
    });

    it('refuses without crew, energy, hull or airfield and keeps everything', async () => {
      const attempt = async (message: string) => {
        const before = await state();
        await expect(start()).rejects.toThrow(message);
        expect(await state()).toEqual(before);
      };
      functions.clear();
      await attempt('Active airfield required');
      functions.add(COLONY_FUNCTION_IDS.FIGHTER_SHIPYARD);
      await db.getRepository(ColonyChangeable).update({ colonyId }, { energy: 0 });
      await attempt('Nicht genug Energie');
      await db.getRepository(ColonyChangeable).update({ colonyId }, { energy: 1000 });
      await db.getRepository(ColonyStorage).delete({ colonyId });
      await attempt('Nicht genug');
      await db.getRepository(CrewAssignment).delete({ colonyId });
      await attempt('Nicht genug ausgebildete Crew');
    });

    describe('landing', () => {
      let storageMax: number;
      const land = (shipId: number) =>
        (Object.assign(Object.create(ColonyService.prototype), {
          gameData,
          findOne: async () => ({ ...(await db.getRepository(Colony).findOneByOrFail({ id: colonyId })), storage: undefined }),
          hasActiveAirfield: () => true,
          canManageOrbitShip: () => true,
          shipRepo: db.getRepository(Spacecraft),
          shipClassRepo: db.getRepository(ShipClassDef),
          cargoRepo: db.getRepository(CargoItem),
          colonyStatsService: { calculateSummary: () => ({ effectiveStorageMax: storageMax }) },
          colonyStorageService: storage,
          colonyCrewService: {
            getFreeAssignmentCount: async () => 5,
            getAssignedToShipCount: async () => 1,
            landCrewWithShip: async () => {
              await db.getRepository(CrewAssignment).update({ spacecraftId: shipId }, { spacecraftId: null as never, colonyId });
            },
          },
          colonyEventService: { createActionEvent: async () => undefined },
        }) as ColonyService).landShip(colonyId, userId, shipId);
      const hulls = () => db.getRepository(ColonyStorage).findOneByOrFail({ colonyId, commodityId: gameData.getHangarShipDef(X_WING)!.hangarCommodityId });
      const fitOf = async (spacecraftId: number) =>
        (await db.getRepository(SpacecraftModule).find({ where: { spacecraftId }, order: { id: 'ASC' } }))
          .map(({ slotId, moduleType, category, level }) => ({ slotId, moduleType, category, level }));
      const torpedo = () => gameData.getTorpedoTypeByCommodity(gameData.getHangarShipDef(X_WING)!.defaultTorpedoCommodityId!)!;
      const startLanded = (key?: string) => hangar().start(colonyId, userId, hull.id, undefined, key);

      beforeEach(async () => {
        storageMax = 1000;
        await db.getRepository(ColonyChangeable).update({ colonyId }, { energy: 1000 });
      });

      /** A started X-Wing with its own shield, an extra special module from before, torpedoes and a buildplan. */
      async function ownShip() {
        const { ship } = await start();
        const modules = db.getRepository(SpacecraftModule);
        await modules.update({ spacecraftId: ship.id, category: 'SHIELDS' }, { moduleType: 'Militärschild', level: 2, slotId: 'fighter-shields-1', integrity: 40 });
        await modules.save({ spacecraftId: ship.id, moduleType: 'Matrixsensoren', category: 'SPECIAL', level: 3, slotId: 'fighter-cargo-1' });
        await db.getRepository(SpacecraftTorpedoStorage).save({ spacecraftId: ship.id, torpedoTypeId: torpedo().id, commodityId: torpedo().commodityId, amount: 3, isActive: true });
        const plan = await db.getRepository(ColonyShipBuildplan).save({ userId, shipClassId: hull.id, name: 'Eigener', signature: 'x' });
        await db.getRepository(Spacecraft).update(ship.id, { buildPlanId: plan.id });
        return { id: ship.id, planId: plan.id, fit: await fitOf(ship.id) };
      }

      it('keeps name, modules, torpedoes and buildplan until the next start', async () => {
        const own = await ownShip();
        await land(own.id);
        const row = await hulls();
        expect(row).toMatchObject({ amount: 1, landedShips: [{ name: 'Rot 5' }] });
        // Nothing is taken out of the ship.
        expect((await state()).storage.filter(({ amount }) => amount > 0).map(({ commodityId }) => commodityId)).not.toContain(800000266);

        const { ship } = await startLanded(row.landedShips[0].key);
        expect(await fitOf(ship.id)).toEqual(own.fit);
        expect(await db.getRepository(Spacecraft).findOneByOrFail({ id: ship.id })).toMatchObject({ name: 'Rot 5', buildPlanId: own.planId });
        expect(await db.getRepository(SpacecraftTorpedoStorage).findBy({ spacecraftId: ship.id })).toMatchObject([{ torpedoTypeId: torpedo().id, amount: 3, isActive: true }]);
        expect(await hulls()).toMatchObject({ amount: 0, landedShips: [] });
      });

      it('starts new hulls beside it and refuses to ship it as freight', async () => {
        await land((await ownShip()).id);
        const row = await hulls();
        await db.getRepository(ColonyStorage).update(row.id, { amount: 2 });
        const fresh = (await startLanded()).ship;
        expect(await db.getRepository(SpacecraftModule).countBy({ spacecraftId: fresh.id })).toBe(hangarFit(gameData, hull).length);
        expect(await hulls()).toMatchObject({ amount: 1, landedShips: [{ name: 'Rot 5' }] });
        await expect(storage.lowerStorage({ id: colonyId } as Colony, row.commodityId, 1)).rejects.toThrow('Rot 5 ist ein gelandetes Schiff');
        await expect(startLanded('weg')).rejects.toThrow('steht nicht mehr im Hangar');
      });

      it('lands an unchanged ship as a plain new hull', async () => {
        const { ship } = await hangar().start(colonyId, userId, hull.id);
        await land(ship.id);
        expect(await hulls()).toMatchObject({ amount: 1, landedShips: [] });
      });

      it('keeps the ship in orbit when the storage is full', async () => {
        const own = await ownShip();
        storageMax = 0;
        await expect(land(own.id)).rejects.toThrow('Not enough colony storage capacity');
        expect(await fitOf(own.id)).toEqual(own.fit);
      });

      it('lands once when pressed twice at the same time', async () => {
        const own = await ownShip();
        const results = await Promise.allSettled([land(own.id), land(own.id)]);
        expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
        expect(await hulls()).toMatchObject({ amount: 1, landedShips: [{ name: 'Rot 5' }] });
      });
    });

    it('allows one colony ship per player, and it starts without crew', async () => {
      hull = await saveHull('REBEL_COLONIZER_ICARUS');
      const def = gameData.getHangarShipDef(hull.key)!;
      await db.getRepository(ColonyChangeable).update({ colonyId }, { energy: 1000 });
      await db.getRepository(ColonyStorage).delete({ colonyId });
      await db.getRepository(ColonyStorage).save({ colonyId, commodityId: def.hangarCommodityId, amount: 2 });
      for (const cost of def.startCosts ?? []) await db.getRepository(ColonyStorage).save({ colonyId, commodityId: cost.commodityId, amount: 9 * cost.amount });
      const results = await Promise.allSettled([start(), start()]);
      expect(results.filter((result) => result.status === 'rejected')).toMatchObject([{ reason: { message: expect.stringContaining('nur ein Schiff') } }]);
      expect(await db.getRepository(Spacecraft).find()).toMatchObject([{ crew: 0, crewRequired: 0 }]);
    });
  });
});
