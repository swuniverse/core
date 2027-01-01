import { SpacecraftStatsService } from './spacecraft-stats.service';

function createService() {
  const modules = [
    {
      name: 'Durastahl-Panzerung',
      category: 'HULL',
      public: { baseHullPoints: 25, baseCrewCapacity: 0 },
      secret: {},
    },
    {
      name: 'Standard-Deflektorschild',
      category: 'SHIELDS',
      public: { baseCrewCapacity: 1 },
      secret: { baseShieldStrength: 20 },
    },
    {
      name: 'Energieverteiler',
      category: 'SPECIAL',
      public: { baseEpsCapacity: 10, baseBatteryCapacity: 3, baseCrewCapacity: 0 },
      secret: {},
    },
    {
      name: 'Hypermaterie-Reaktor',
      category: 'SPECIAL',
      public: { baseReactorOutput: 20, baseCrewCapacity: 1 },
      secret: {},
    },
    {
      name: 'Crewtransport-Modul',
      category: 'SPECIAL',
      public: { baseCrewCapacity: 10 },
      secret: {},
    },
    {
      name: 'Sublicht-Ionenantrieb',
      category: 'SUBLIGHT_ENGINE',
      public: { baseEvadeChance: 0, baseCrewCapacity: 1 },
      secret: {},
    },
    {
      name: 'Imperialer Zwillings-Ionenantrieb',
      category: 'SUBLIGHT_ENGINE',
      public: { baseEvadeChance: 10, baseCrewCapacity: 1 },
      secret: {},
    },
    {
      name: 'Standard-Hyperantrieb',
      category: 'HYPERDRIVE',
      public: { baseWarpdriveCapacity: 20, hyperdriveRating: 3, baseCrewCapacity: 1 },
      secret: {},
    },
    {
      name: 'Allianz-Hyperantrieb',
      category: 'HYPERDRIVE',
      public: { baseWarpdriveCapacity: 30, hyperdriveRating: 2, baseCrewCapacity: 2 },
      secret: {},
    },
    {
      name: 'Standard-Frachtraum',
      category: 'CARGO',
      public: { baseCargoCapacity: 50, baseCrewCapacity: 0 },
      secret: {},
    },
  ];
  const gameData = { getAllModules: jest.fn(() => modules) };
  return new SpacecraftStatsService(gameData as any);
}

describe('SpacecraftStatsService', () => {
  const shipClass = {
    hullBase: 100,
    shieldBase: 50,
    epsBase: 80,
    warpdriveBase: 2,
    crewMax: 10,
    cargoCapacity: 40,
    batteryBase: 5,
    reactorBase: 0,
    evadeBase: 0,
    hitChanceBase: 75,
    sensorRangeBase: 2,
    torpedoStorageBase: 0,
    flightEnergyCost: 1,
  } as any;

  it('keeps the hull of HULL classes fixed regardless of installed hull modules', () => {
    const service = createService();
    const hullModule = { moduleType: 'Durastahl-Panzerung', level: 3, integrity: 100, isActive: true } as never;
    expect(service.calculateStats({ ...shipClass, buildMode: 'HULL' }, [hullModule]).hullMax).toBe(100);
    expect(service.calculateStats({ ...shipClass, buildMode: 'MODULE' }, [hullModule]).hullMax).toBeGreaterThan(100);
  });

  it('gives mass-produced fighters shields and a hyperdrive only with the module, broken or not', () => {
    const service = createService();
    Object.assign((service as any).gameData, { isMassProduced: () => true });
    const shield = { moduleType: 'Standard-Deflektorschild', level: 1, integrity: 0, isActive: false } as never;
    expect(service.calculateStats(shipClass, [])).toMatchObject({ hullMax: 100, shieldsMax: 0, warpdriveMax: 0, warpSpeed: 0 });
    expect(service.calculateStats(shipClass, [shield])).toMatchObject({ shieldsMax: 50, warpdriveMax: 0 });
  });

  it('adds armour and shields in percent of the class, 3 points per level off the ship size', () => {
    const service = createService();
    const stats = (level: number, sizeClass: number, scale = 1) =>
      service.calculateStats({ ...shipClass, hullBase: 1000 * scale, shieldBase: 1000 * scale, sizeClass }, [
        { moduleType: 'Durastahl-Panzerung', level, integrity: 100, isActive: true },
        { moduleType: 'Standard-Deflektorschild', level, integrity: 100, isActive: true },
      ] as never);
    expect(stats(3, 3)).toMatchObject({ hullMax: 1250, shieldsMax: 1200 });
    expect(stats(5, 5, 10)).toMatchObject({ hullMax: 12500, shieldsMax: 12000 });
    expect(stats(4, 3)).toMatchObject({ hullMax: 1280, shieldsMax: 1230 });
    expect(stats(2, 3)).toMatchObject({ hullMax: 1220, shieldsMax: 1170 });
    // Size 0 takes level 1 as its standard; a module far too small adds nothing instead of taking away.
    expect(stats(1, 0)).toMatchObject({ hullMax: 1250, shieldsMax: 1200 });
    expect(stats(1, 20)).toMatchObject({ hullMax: 1000, shieldsMax: 1000 });
  });

  it('changes the hull evade value by 10 % per level in whole numbers, a faction drive gets 10 more', () => {
    const service = createService();
    const hull = { ...shipClass, evadeBase: 20, sizeClass: 2 };
    const evade = (moduleType: string, level: number, base = 20) =>
      service.calculateStats({ ...hull, evadeBase: base }, [{ moduleType, level, integrity: 100, isActive: true } as never]).evadeChance;
    expect(evade('Sublicht-Ionenantrieb', 2)).toBe(20);
    expect(evade('Sublicht-Ionenantrieb', 3)).toBe(22);
    expect(evade('Sublicht-Ionenantrieb', 1)).toBe(18);
    expect(evade('Imperialer Zwillings-Ionenantrieb', 1)).toBe(20);
    expect(evade('Imperialer Zwillings-Ionenantrieb', 2)).toBe(22);
    expect(evade('Imperialer Zwillings-Ionenantrieb', 3)).toBe(24);
    // Rounded away from zero: 10 % of 1 is still 1, and it never drops below 0.
    expect(evade('Sublicht-Ionenantrieb', 3, 1)).toBe(2);
    expect(evade('Sublicht-Ionenantrieb', 1, 1)).toBe(0);
    expect(service.calculateStats(hull, []).evadeChance).toBe(20);
  });

  it('calculates stats from class base values and active modules', () => {
    const service = createService();
    const stats = service.calculateStats(shipClass, [
      {
        moduleType: 'Durastahl-Panzerung',
        level: 1,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Standard-Deflektorschild',
        level: 2,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Energieverteiler',
        level: 1,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Hypermaterie-Reaktor',
        level: 1,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Imperialer Zwillings-Ionenantrieb',
        level: 1,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Allianz-Hyperantrieb',
        level: 1,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Standard-Frachtraum',
        level: 1,
        integrity: 100,
        isActive: true,
      },
    ] as any);

    expect(stats).toMatchObject({
      hullMax: 125,
      shieldsMax: 60,
      energyMax: 90,
      epsMax: 90,
      reactorOutput: 20,
      warpdriveMax: 32,
      evadeChance: 0, // the drive works relative to the hull value, and this hull has 0
      warpSpeed: 2,
      crewMax: 10,
      cargoMax: 90,
      batteryMax: 8,
    });
  });

  it('adds crew transport capacity using the installed module level', () => {
    const service = createService();

    const stats = service.calculateStats(shipClass, [
      {
        moduleType: 'Crewtransport-Modul',
        level: 3,
        integrity: 100,
        isActive: true,
      },
    ] as any);

    expect(stats.crewMax).toBe(40);
  });

  it('never lowers the maximum crew below the required crew (STU getMaxCrewCountByShip)', () => {
    const service = createService();
    const ship = { hull: 1, shields: 1, energy: 1, crew: 20, battery: 0, crewRequired: 25 } as any;

    service.applyStats(ship, shipClass, []);

    expect(ship.crewMax).toBe(25);
    expect(ship.crew).toBe(20);
  });

  it('keeps drive families separate from legacy warp speed and projects custom fields', () => {
    const service = createService();
    const ship = {
      hull: 200,
      shields: 200,
      energy: 200,
      crew: 50,
      battery: 999,
    } as any;

    service.applyStats(ship, shipClass, [
      {
        moduleType: 'Energieverteiler',
        level: 2,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Hypermaterie-Reaktor',
        level: 2,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Imperialer Zwillings-Ionenantrieb',
        level: 2,
        integrity: 100,
        isActive: true,
      },
      {
        moduleType: 'Allianz-Hyperantrieb',
        level: 2,
        integrity: 100,
        isActive: true,
      },
    ] as any);

    expect(ship).toMatchObject({
      energyMax: 92,
      warpSpeed: 2,
      batteryMax: 9,
      epsMax: 92,
      reactorOutput: 24,
      warpdriveMax: 38,
      evadeChance: 0,
    });
  });

  it('ignores inactive or destroyed modules and caps current values when applied', () => {
    const service = createService();
    const ship = {
      hull: 200,
      shields: 200,
      energy: 200,
      crew: 50,
      battery: 50,
    } as any;

    service.applyStats(ship, shipClass, [
      {
        moduleType: 'Durastahl-Panzerung',
        level: 1,
        integrity: 0,
        isActive: true,
      },
      {
        moduleType: 'Standard-Deflektorschild',
        level: 1,
        integrity: 100,
        isActive: false,
      },
    ] as any);

    expect(ship).toMatchObject({
      hullMax: 100,
      shieldsMax: 50,
      energyMax: 80,
      crewMax: 10,
      cargoMax: 40,
      hull: 100,
      shields: 50,
      energy: 80,
      crew: 10,
      battery: 5,
    });
  });
});
