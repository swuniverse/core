jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftKind: { SHIP: 'SHIP', STATION: 'STATION' },
  StationRole: {
    CONSTRUCTION: 'CONSTRUCTION',
    DEPOT_SMALL: 'DEPOT_LARGE',
    DEPOT_LARGE: 'DEPOT_LARGE',
    SHIPYARD: 'SHIPYARD',
    SENSOR: 'SENSOR',
    OUTPOST: 'OUTPOST',
    BASE: 'BASE',
  },
  SpacecraftStatus: { IDLE: 'IDLE', UNDER_CONSTRUCTION: 'UNDER_CONSTRUCTION' },
  AlertState: { GREEN: 'GREEN' },
  SpacecraftOperatingMode: { NORMAL: 'NORMAL' },
}));
jest.mock('./entities/cargo-item.entity', () => ({ CargoItem: class CargoItem {} }));
jest.mock('./entities/ship-class-def.entity', () => ({ ShipClassDef: class ShipClassDef {} }));
jest.mock('../colony/entities/crew-assignment.entity', () => ({ CrewAssignment: class CrewAssignment {} }));
jest.mock('./entities/spacecraft-module.entity', () => ({ SpacecraftModule: class SpacecraftModule {} }));

import { StationConstructionService, canShipBuildConstruction } from './station-construction.service';
import {
  Spacecraft,
  SpacecraftKind,
  StationRole,
  SpacecraftStatus,
} from './entities/spacecraft.entity';
import { withHold } from './testing/fake-hold';

function repository<T extends object>() {
  return {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    countBy: jest.fn(),
    find: jest.fn(),
    create: jest.fn((value: T) => value),
    save: jest.fn(async (value: T) => ({ id: 100, ...value })),
    remove: jest.fn(),
    delete: jest.fn(),
  };
}

describe('StationConstructionService', () => {
  const shipRepo = repository<Spacecraft>();
  const cargoRepo = repository<any>();
  const classRepo = repository<any>();
  const crewRepo = repository<any>();
  const moduleRepo = repository<any>();
  const manager: any = {
    getRepository: jest.fn((entity: { name: string }) => {
      if (entity.name === 'SpacecraftModule') return moduleRepo;
      if (entity.name === 'Spacecraft') return shipRepo;
      if (entity.name === 'CargoItem') return cargoRepo;
      if (entity.name === 'ShipClassDef') return classRepo;
      return crewRepo;
    }),
    create: (_entity: unknown, value: any) => ({ ...value }),
    save: async (entity: { name: string }, value: any) => Array.isArray(value) ? value : Object.assign(value, await (manager.getRepository(entity) as any).save(value)),
    query: async () => [],
  };
  let hold: Array<{ id?: number; spacecraftId?: number; commodityId: number; amount: number }> = [];
  const load = (rows: typeof hold) => {
    hold = rows;
    cargoRepo.find.mockResolvedValue(rows);
  };
  withHold(manager, () => hold);
  const dataSource = { transaction: jest.fn((run: (value: unknown) => unknown) => run(manager)) } as any;
  const gameData = {
    getHangarShipDef: () => undefined,
    getAllModules: () => [],
    getShipClassDefByKey: jest.fn(),
    getCommodity: jest.fn().mockReturnValue({ name: 'Stationsmodul' }),
    getFabricationItemByOutputCommodity: jest.fn((commodityId: number) => ({
      outputCommodityId: commodityId,
      displayName: `Modul ${commodityId}`,
      moduleType: `Typ ${commodityId}`,
      shipyardType: 'SPECIAL',
      moduleLevel: 3,
    })),
  };
  const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
  const service = new StationConstructionService(dataSource, gameData as any, undefined, undefined, crewEnhancement as any);

  beforeEach(() => {
    jest.clearAllMocks();
    gameData.getShipClassDefByKey.mockReturnValue({ buildCosts: [{commodityId:800000276,amount:100},{commodityId:800000284,amount:50}], station: {
      location: 'EVERYWHERE', buildLimit: 2, requiredWorkbees: 5, dockCapacity: 50, specialModuleCommodityIds: [],
    } });
    shipRepo.findOne.mockResolvedValue({
      id: 7,
      userId: 3,
      status: SpacecraftStatus.IDLE,
      kind: SpacecraftKind.SHIP,
      locationId: 44,
      location: { kind: 'SYSTEM_FIELD', systemField: { effects: [] } },
      user: { faction: 'REBEL_ALLIANCE' },
      energy: 120,
      crewRequired: 0,
      modules: [{category: 'SPECIAL', moduleType: 'Shuttlerampe', integrity:100,isActive:true}],
      shields: 0,
      runtimeSystems: { SHUTTLE_RAMP: { active: true, integrity: 100 } },
    });
    shipRepo.countBy.mockResolvedValue(0);
    classRepo.findOneBy
      .mockResolvedValueOnce({ id: 9, key: 'REBEL_WORKBEE_DROID', role: 'WORKBEE', buildMode: 'DROID', crewMin: 0, hullBase: 50, shieldBase: 0, epsBase: 20, crewMax: 1, cargoCapacity: 0, batteryBase: 20, reactorBase: 20, warpdriveBase: 0 })
      .mockResolvedValueOnce({ id: 10, key: 'REBEL_CONSTRUCTION', name: 'Konstrukt', role: 'CONSTRUCTION', hullBase: 500, shieldBase: 0, epsBase: 0, crewMax: 0, cargoCapacity: 100, batteryBase: 0, reactorBase: 0, warpdriveBase: 0 });
    load([
      { id: 1, commodityId: 800000278, amount: 5 },
      { id: 2, commodityId: 800000276, amount: 100 },
      { id: 3, commodityId: 800000284, amount: 50 },
    ]);
    crewRepo.find.mockResolvedValue([]);
    shipRepo.find.mockResolvedValue([]);
  });

  it('creates a construction and launches five docked Workbees atomically', async () => {
    const result = await service.build(7, 3);

    expect(result.station.stationRole).toBe(StationRole.CONSTRUCTION);
    expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({id:7,energy:20}));
    expect(shipRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: SpacecraftKind.STATION,
        stationRole: StationRole.CONSTRUCTION,
        dockCapacity: 50,
        hull: 500,
      }),
    );
    expect(shipRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ dockedAtId: 100, shipClassId: 9 }),
    );
    expect(hold.map((row) => row.amount)).toEqual([0, 0, 0]);
  });

  it('trains the technical crew of the building ship (STU CONSTRUCTION_CREATED)', async () => {
    crewEnhancement.enhanceSpacecraft.mockClear();

    await service.build(7, 3);

    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(7, 'CONSTRUCTION_CREATED', expect.anything());
  });

  it('uses edited construct requirements and empty costs without restoring defaults', async () => {
    gameData.getShipClassDefByKey.mockReturnValue({buildCosts:[],station:{
      location:'EVERYWHERE',buildLimit:null,requiredWorkbees:0,dockCapacity:7,specialModuleCommodityIds:[],
    }});
    load([]);
    const result = await service.build(7,3);
    expect(result.station).toMatchObject({dockCapacity:7});
    expect(result.workbees).toEqual([]);
    expect(hold).toEqual([]);
  });

  it('uses the edited location rule for a construct', async () => {
    gameData.getShipClassDefByKey.mockReturnValue({buildCosts:[],station:{
      location:'OVER_SYSTEM',buildLimit:null,requiredWorkbees:0,dockCapacity:7,specialModuleCommodityIds:[],
    }});
    await expect(service.build(7,3)).rejects.toThrow('nur über einem System');
    expect(shipRepo.save).not.toHaveBeenCalled();
  });

  it.each([
    ['another station is present', async () => shipRepo.find.mockResolvedValue([{ id: 8, kind: SpacecraftKind.STATION }]), 'Hier ist bereits eine Station errichtet'],
    ['the player owns two constructions', async () => shipRepo.countBy.mockResolvedValue(2), 'Es können nur 2 Konstrukte errichtet werden'],
    ['the field forbids stations', async () => shipRepo.findOne.mockResolvedValue({ ...(await shipRepo.findOne()), location: { kind: 'SYSTEM_FIELD', systemField: { effects: ['NO_STATION_CONSTRUCTION'] } } }), 'In diesem Sektor kann keine Station errichtet werden'],
  ])('rejects construction when %s', async (_name, arrange, message) => {
    await arrange();
    await expect(service.build(7, 3)).rejects.toThrow(message);
  });

  describe('station expansion', () => {
    const construction = {
      id: 100,
      userId: 3,
      user: { faction: 'REBEL_ALLIANCE' },
      kind: SpacecraftKind.STATION,
      stationRole: StationRole.CONSTRUCTION,
      status: SpacecraftStatus.IDLE,
      location: { kind: 'SYSTEM_FIELD', systemField: { starSystem: { id: 4 } } },
      locationId: 44,
    };
    const stationClass = {
      id: 20,
      key: 'REBEL_DEPOT_LARGE',
      name: 'Großes Versorgungsdepot',
      role: 'DEPOT_LARGE',
      category: 'STATION',
      buildTimeTicks: 30,
      hullBase: 1000,
      shieldBase: 2000,
      epsBase: 100,
      crewMax: 10,
      cargoCapacity: 50000,
      batteryBase: 25,
      reactorBase: 25,
      warpdriveBase: 0,
    };

    beforeEach(() => {
      gameData.getShipClassDefByKey.mockReturnValue({
        buildCosts: [{ commodityId: 800000010, amount: 4 }],
        station: {
          location: 'INSIDE_SYSTEM',
          buildLimit: 1,
          requiredWorkbees: 20,
          dockCapacity: 20,
          specialModuleCommodityIds: [],
        },
      });
      shipRepo.save.mockImplementation(async (value: any) => ({ id: value.id ?? 100, ...value }));
      shipRepo.findOne.mockResolvedValue({ ...construction });
      shipRepo.find.mockResolvedValue(Array.from({ length: 20 }, (_, index) => ({
        id: 200 + index,
        dockedAtId: 100,
        shipClass: { role: 'WORKBEE' },
      })));
      classRepo.findOneBy.mockReset().mockResolvedValue(stationClass);
      load([
        { id: 1, spacecraftId: 100, commodityId: 800000010, amount: 4 },
      ]);
    });

    it('returns costs and readiness for every faction station class', async () => {
      classRepo.find.mockResolvedValue([stationClass]);

      await expect(service.getExpansionOptions(100, 3)).resolves.toEqual([
        expect.objectContaining({
          classKey: 'REBEL_DEPOT_LARGE',
          role: 'DEPOT_LARGE',
          workbees: { docked: 20, required: 20, sufficient: true },
          location: { rule: 'INSIDE_SYSTEM', allowed: true },
          limit: { maximum: 1, current: 0, reached: false },
          modules: [
            expect.objectContaining({ commodityId: 800000010, stored: 4, required: 4, sufficient: true }),
          ],
          canStart: true,
        }),
      ]);
    });

    it('starts expansion only with valid location, limit, Workbees and modules', async () => {
      classRepo.find.mockResolvedValue([stationClass]);
      shipRepo.save.mockImplementation(async (value: any) => ({ id: value.id ?? 100, ...value }));

      const result = await service.expand(100, 3, 'REBEL_DEPOT_LARGE');

      expect(result.status).toBe(SpacecraftStatus.UNDER_CONSTRUCTION);
      expect(result.stationRole).toBe(StationRole.DEPOT_LARGE);
      expect(result.constructionTicksRemaining).toBe(30);
      expect(hold).toMatchObject([{ commodityId: 800000010, amount: 0 }]);
    });

    it('keeps explicit empty costs and modules and uses edited station requirements', async () => {
      gameData.getShipClassDefByKey.mockReturnValue({ buildCosts: [], station: {
        location: 'INSIDE_SYSTEM', buildLimit: 0, requiredWorkbees: 0, dockCapacity: 7, specialModuleCommodityIds: [],
      } });
      classRepo.find.mockResolvedValue([stationClass]);
      const [option] = await service.getExpansionOptions(100, 3);
      expect(option).toMatchObject({ modules: [], specialModules: [],
        workbees: { required: 0 }, limit: { maximum: 0, reached: true } });
    });

    it('rejects missing station data instead of applying role defaults', async () => {
      gameData.getShipClassDefByKey.mockReturnValue({ buildCosts: [] });
      classRepo.find.mockResolvedValue([stationClass]);
      await expect(service.getExpansionOptions(100, 3)).rejects.toThrow('Stationsdaten fehlen: REBEL_DEPOT_LARGE');
    });

    const enoughWorkbees = Array.from({ length: 20 }, (_, index) => ({
      id: 300 + index,
      shipClass: { role: 'WORKBEE' },
    }));

    it.each([
      ['wrong location', { ...construction, location: { kind: 'GALAXY_FIELD', galaxyField: { starSystem: null } } }, enoughWorkbees, 0, 'nur innerhalb eines Systems'],
      ['role limit', construction, enoughWorkbees, 1, 'limit'],
      ['too few Workbees', construction, [{ id: 201, shipClass: { role: 'WORKBEE' } }], 0, 'Nicht genügend Arbeitsdroiden'],
    ])('rejects expansion for %s', async (_name, station, workbees, count, message) => {
      shipRepo.findOne.mockResolvedValue({ ...construction, ...station, status: SpacecraftStatus.IDLE, stationRole: StationRole.CONSTRUCTION });
      shipRepo.find.mockResolvedValue(workbees);
      shipRepo.countBy.mockResolvedValue(count);
      await expect(service.expand(100, 3, 'REBEL_DEPOT_LARGE')).rejects.toThrow(message);
    });

    it('refuses an outpost on a field that already has a trade post', async () => {
      const posts = { locationTaken: jest.fn().mockResolvedValue(true) };
      const withPosts = new StationConstructionService(dataSource, gameData as never, undefined, posts as never);
      classRepo.findOneBy.mockResolvedValue({ ...stationClass, key: 'REBEL_OUTPOST', role: 'OUTPOST' });
      shipRepo.countBy.mockResolvedValue(0);

      await expect(withPosts.expand(100, 3, 'REBEL_OUTPOST')).rejects.toThrow('An diesem Ort befindet sich bereits ein Handelsposten');
      expect(posts.locationTaken).toHaveBeenCalledWith(manager, 44);

      posts.locationTaken.mockResolvedValue(false);
      await expect(withPosts.expand(100, 3, 'REBEL_OUTPOST')).resolves.toMatchObject({ stationRole: 'OUTPOST' });
    });

    describe('explicit station special modules', () => {
      const outpostClass = { ...stationClass, key: 'REBEL_OUTPOST', role: 'OUTPOST' };

      beforeEach(() => {
        gameData.getShipClassDefByKey.mockImplementation((key: string) => ({
          buildCosts: [],
          station: { location: 'EVERYWHERE', buildLimit: null, requiredWorkbees: 20, dockCapacity: 30,
            specialModuleCommodityIds: key === 'REBEL_OUTPOST'
              ? [800000262, 800000263, 800000265, 800000266, 800000267, 800000268]
              : key === 'EMPIRE_OUTPOST' ? [800000263, 800000265, 800000266, 800000267, 800000268] : [],
          },
        }));
        classRepo.findOneBy.mockReset().mockResolvedValue(outpostClass);
        load([
          { id: 1, spacecraftId: 100, commodityId: 800000262, amount: 1 },
          { id: 2, spacecraftId: 100, commodityId: 800000268, amount: 2 },
        ]);
      });

      it('offers each class module list with stored amounts, independently of the owner faction', async () => {
        classRepo.find.mockResolvedValue([outpostClass, stationClass]);

        const [outpost, depot] = await service.getExpansionOptions(100, 3);

        expect(outpost.specialModules.map((module) => module.commodityId)).toEqual([800000262, 800000263, 800000265, 800000266, 800000267, 800000268]);
        expect(outpost.specialModules).toContainEqual({ commodityId: 800000268, name: 'Modul 800000268', stored: 2 });
        expect(depot.specialModules).toEqual([]);

        shipRepo.findOne.mockResolvedValue({ ...construction, user: { faction: 'GALACTIC_EMPIRE' } });
        classRepo.find.mockResolvedValue([{ ...outpostClass, key: 'EMPIRE_OUTPOST' }]);
        const [empire] = await service.getExpansionOptions(100, 3);
        expect(empire.specialModules.map((module) => module.commodityId)).not.toContain(800000262);
      });

      it('consumes one of each chosen module and keeps the choice for completion', async () => {
        const result = await service.expand(100, 3, 'REBEL_OUTPOST', [800000262, 800000268]);

        expect(result.constructionModuleCommodityIds).toEqual([800000262, 800000268]);
        expect(hold).toMatchObject([{ commodityId: 800000262, amount: 0 }, { commodityId: 800000268, amount: 1 }]);
      });

      it.each([
        ['a module of another role', [800000264], 'Spezialmodul ist für diese Station nicht verfügbar'],
        ['a module twice', [800000268, 800000268], 'Spezialmodul ist für diese Station nicht verfügbar'],
        ['a module not in storage', [800000263], 'Nicht genügend Modul 800000263 geladen'],
      ])('rejects %s', async (_name, modules, message) => {
        await expect(service.expand(100, 3, 'REBEL_OUTPOST', modules)).rejects.toThrow(message);
        expect(shipRepo.save).not.toHaveBeenCalled();
      });

      it('installs the chosen modules when the station is finished', async () => {
        shipRepo.findOne.mockResolvedValue({
          ...construction,
          status: SpacecraftStatus.UNDER_CONSTRUCTION,
          stationRole: StationRole.OUTPOST,
          constructionTicksRemaining: 1,
          constructionModuleCommodityIds: [800000268],
          shipClass: outpostClass,
        });

        await service.processTick(100);

        expect(moduleRepo.save).toHaveBeenCalledWith([
          expect.objectContaining({ spacecraftId: 100, moduleType: 'Typ 800000268', category: 'SPECIAL', level: 3, integrity: 100 }),
        ]);
        expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({ constructionModuleCommodityIds: [] }));
      });
    });

    it('reports the construction progress with docked and required Workbees', async () => {
      shipRepo.findOne.mockResolvedValue({
        ...construction,
        status: SpacecraftStatus.UNDER_CONSTRUCTION,
        stationRole: StationRole.DEPOT_LARGE,
        constructionTicksRemaining: 12,
        shipClass: stationClass,
      });
      shipRepo.find.mockResolvedValue([{ id: 201, shipClass: { role: 'WORKBEE' } }, { id: 202, shipClass: { role: 'SHUTTLE' } }]);

      await expect(service.getProgress(100, 3)).resolves.toEqual({
        remainingTicks: 12,
        workbees: { docked: 1, required: 20, sufficient: false },
      });
      expect(shipRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 100, userId: 3 } }));
    });

    it('reports no progress for a station that is not under construction', async () => {
      shipRepo.findOne.mockResolvedValue({ ...construction, shipClass: stationClass });

      await expect(service.getProgress(100, 3)).rejects.toThrow('Station ist nicht im Bau');
    });

    it('pauses an expansion without enough docked Workbees', async () => {
      shipRepo.findOne.mockResolvedValue({
        ...construction,
        status: SpacecraftStatus.UNDER_CONSTRUCTION,
        stationRole: StationRole.DEPOT_SMALL,
        constructionTicksRemaining: 2,
        shipClass: stationClass,
      });
      shipRepo.find.mockResolvedValue([]);

      await expect(service.processTick(100)).resolves.toEqual(
        expect.objectContaining({ paused: true, completed: false }),
      );
      expect(shipRepo.save).not.toHaveBeenCalled();
    });

    it('finishes an expansion with full class values', async () => {
      shipRepo.findOne.mockResolvedValue({
        ...construction,
        status: SpacecraftStatus.UNDER_CONSTRUCTION,
        stationRole: StationRole.DEPOT_SMALL,
        constructionTicksRemaining: 1,
        shipClass: stationClass,
      });

      const result = await service.processTick(100);

      expect(result).toEqual(expect.objectContaining({ completed: true }));
      expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        status: SpacecraftStatus.IDLE,
        hull: 1000,
        hullMax: 1000,
        shields: 2000,
        shieldsMax: 2000,
        cargoMax: 50000,
        constructionTicksRemaining: 0,
      }));
    });
  });

  it('removes an owned construction and undocks its Workbees', async () => {
    shipRepo.findOne.mockResolvedValue({ id: 100, userId: 3, kind: SpacecraftKind.STATION, stationRole: StationRole.CONSTRUCTION });
    shipRepo.find.mockResolvedValue([{ id: 101, dockedAtId: 100 }]);

    await service.remove(100, 3);

    expect(shipRepo.save).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: 101, dockedAtId: null }),
      ]),
    );
    expect(shipRepo.remove).toHaveBeenCalledWith(expect.objectContaining({ id: 100 }));
  });
});

describe('canShipBuildConstruction', () => {
  const definition = { station: { location: 'EVERYWHERE' as const, buildLimit: 2, requiredWorkbees:5, dockCapacity:50,specialModuleCommodityIds:[] }, buildCosts: [{commodityId:800000276,amount:100},{commodityId:800000284,amount:50}] };
  const ready = [
    { commodityId: 800000278, amount: 3 },
    { commodityId: 800000279, amount: 2 },
    { commodityId: 800000276, amount: 100 },
    { commodityId: 800000284, amount: 50 },
  ];
  const ship = { kind: SpacecraftKind.SHIP, runtimeSystems: { SHUTTLE_RAMP: { integrity: 100 } } } as never;

  it('offers the construct with 5 workbees, 100 Doonium, 50 Durastahl and an intact shuttle ramp', () => {
    expect(canShipBuildConstruction(ship, ready, definition)).toBe(true);
  });

  it('uses edited workbee and material requirements in the availability view', () => {
    expect(canShipBuildConstruction(ship, [], { ...definition,buildCosts:[],station:{...definition.station,requiredWorkbees:0} })).toBe(true);
    expect(canShipBuildConstruction(ship, ready, undefined)).toBe(false);
  });

  it.each([
    ['4 workbees', ready.map((item) => (item.commodityId === 800000279 ? { ...item, amount: 1 } : item))],
    ['too little Doonium', ready.map((item) => (item.commodityId === 800000276 ? { ...item, amount: 99 } : item))],
    ['too little Durastahl', ready.map((item) => (item.commodityId === 800000284 ? { ...item, amount: 49 } : item))],
  ])('hides it with %s', (_label, cargo) => {
    expect(canShipBuildConstruction(ship, cargo, definition)).toBe(false);
  });

  it('hides it without an intact shuttle ramp or on a station', () => {
    expect(canShipBuildConstruction({ kind: SpacecraftKind.SHIP, runtimeSystems: { SHUTTLE_RAMP: { integrity: 0 } } } as never, ready, definition)).toBe(false);
    expect(canShipBuildConstruction({ kind: SpacecraftKind.SHIP, runtimeSystems: {} } as never, ready, definition)).toBe(false);
    expect(canShipBuildConstruction({ kind: SpacecraftKind.STATION, runtimeSystems: { SHUTTLE_RAMP: { integrity: 100 } } } as never, ready, definition)).toBe(false);
  });
});
