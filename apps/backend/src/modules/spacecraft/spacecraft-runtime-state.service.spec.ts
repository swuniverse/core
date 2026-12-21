jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
}));

import {
  getRuntimeSystemsForModule,
  installSpecialAbilitySystems,
  isCoolingDown,
  isMatrixScannerHealthy,
  SpacecraftRuntimeStateService,
  specialAbilitySystems,
} from './spacecraft-runtime-state.service';

describe('SpacecraftRuntimeStateService', () => {
  describe('special ability systems (STU stu_modules_specials / SpacecraftSystemCreation)', () => {
    const defs = [
      { name: 'Matrixsensoren', specialAbility: 'MATRIX_SENSOR' as const },
      { name: 'Sensorphalanx', specialAbility: null },
    ];
    const matrix = { category: 'SPECIAL', moduleType: 'Matrixsensoren', isActive: true, integrity: 100, cooldown: 0 };

    it('takes the system from the DB ability, not from the module name', () => {
      expect([...specialAbilitySystems([matrix], defs)]).toEqual(['MATRIX_SCANNER']);
      expect([...specialAbilitySystems([matrix], [{ name: 'Matrixsensoren', specialAbility: null }])]).toEqual([]);
      expect([...specialAbilitySystems([{ moduleType: 'Neuer Scanner' }], [{ name: 'Neuer Scanner', specialAbility: 'MATRIX_SENSOR' }])])
        .toEqual(['MATRIX_SCANNER']);
      expect(getRuntimeSystemsForModule(matrix)).not.toContain('MATRIX_SCANNER');
    });

    it('installs the system off and whole, keeps its state and removes it once no module provides it', () => {
      const ship = { modules: [matrix], runtimeSystems: {} } as never as { modules: unknown[]; runtimeSystems: Record<string, any> };
      installSpecialAbilitySystems(ship as never, specialAbilitySystems([matrix], defs));
      expect(ship.runtimeSystems.MATRIX_SCANNER).toEqual({ active: false, cooldown: 0, integrity: 100 });

      ship.runtimeSystems.MATRIX_SCANNER.integrity = 40;
      const systems = new SpacecraftRuntimeStateService().initialize(ship as never);
      expect(systems.MATRIX_SCANNER).toMatchObject({ integrity: 40 });
      expect(systems.LONG_RANGE_SENSORS).toBeUndefined();
      expect(isMatrixScannerHealthy(systems)).toBe(true);

      installSpecialAbilitySystems(ship as never, new Set());
      expect(ship.runtimeSystems.MATRIX_SCANNER).toBeUndefined();
    });

    it('never grants an ability system to a ship without stored state', () => {
      const service = new SpacecraftRuntimeStateService();
      expect(isMatrixScannerHealthy(service.initialize({ modules: [matrix], runtimeSystems: {} } as never))).toBe(false);
      expect(service.initialize({ runtimeSystems: {} } as never).MATRIX_SCANNER).toBeUndefined();
      expect(isMatrixScannerHealthy({ MATRIX_SCANNER: { active: false, cooldown: 0, integrity: 0 } })).toBe(false);
    });
  });
  it('preserves the shield regeneration timer and drops the stale shield/EPS mirror', () => {
    // spacecraft.shields/energy are the only source; old rows carried a copy that went stale after combat.
    const ship = { shields: 20, shieldsMax: 100, energy: 5, modules: [
      { category: 'SHIELDS', moduleType: 'Schilde', isActive: true },
      { category: 'SPECIAL', moduleType: 'Energieverteiler', isActive: true },
    ], runtimeSystems: {
      SHIELDS: { active: false, integrity: 90, cooldown: 0, regenerationStartedAt: 1800000000000, current: 155, max: 175 },
      EPS: { active: true, integrity: 100, cooldown: 0, current: 99, max: 99 },
    } } as never;
    const systems = new SpacecraftRuntimeStateService().initialize(ship);
    expect(systems.SHIELDS).toEqual({ active: false, integrity: 90, cooldown: 0, regenerationStartedAt: 1800000000000 });
    expect(systems.EPS).not.toHaveProperty('current');
    expect(systems.EPS).not.toHaveProperty('max');
  });
  it('uses explicit STU startup modes while leaving installation health intact', () => {
    const modules = [
      ['COMPUTER', 'Computer'], ['SPECIAL', 'Hypermaterie-Reaktor'],
      ['SPECIAL', 'Energieverteiler'], ['SPECIAL', 'Hypermaterie-Transferkoppler'],
      ['SHIELDS', 'Schilde'], ['HYPERDRIVE', 'Hyperantrieb'],
      ['SENSORS', 'Sensoren'], ['SUBLIGHT_ENGINE', 'Triebwerk'],
      ['ENERGY_WEAPON', 'Laser'], ['PROJECTILE', 'Torpedobank'],
      ['SPECIAL', 'Subraumfeldsensoren'], ['SPECIAL', 'Gravitationswellenscanner'],
      ['SPECIAL', 'Shuttlerampe'], ['SPECIAL', 'Matrixsensoren'],
    ].map(([category, moduleType]) => ({ category, moduleType, isActive: true, integrity: 100, cooldown: 0 }));
    const systems = new SpacecraftRuntimeStateService().initialize({ modules, runtimeSystems: {} } as never);
    expect(Object.entries(systems).filter(([, state]) => state?.active).map(([key]) => key).sort()).toEqual([
      'COMPUTER', 'EPS', 'LIFE_SUPPORT', 'REACTOR', 'REACTOR_CHARGE_TRANSFER',
    ]);
    expect(systems.SUBSPACE_SCANNER).toMatchObject({ active: false, integrity: 100 });
    expect(systems.TACHYON_SCANNER).toMatchObject({ active: false, integrity: 100 });
    expect(modules.every((module) => module.isActive)).toBe(true);
  });

  it('does not invent scanner capabilities without modules and preserves deliberate activation on reads', () => {
    const service = new SpacecraftRuntimeStateService();
    const empty = service.initialize({ runtimeSystems: {} } as never);
    expect(empty.SUBSPACE_SCANNER).toBeUndefined();
    expect(empty.TACHYON_SCANNER).toBeUndefined();
    for (const modules of [undefined, [
      { category: 'SPECIAL', moduleType: 'Subraumfeldsensoren' },
      { category: 'SPECIAL', moduleType: 'Gravitationswellenscanner' },
    ]]) {
      const state = { active: true, cooldown: 2, integrity: 75, lastScanAt: 123 };
      const ship = { modules, runtimeSystems: { SUBSPACE_SCANNER: { ...state }, TACHYON_SCANNER: { ...state } } } as never;
      expect(service.initialize(ship).SUBSPACE_SCANNER).toEqual(state);
      expect(service.initialize(ship).TACHYON_SCANNER).toEqual(state);
    }
  });
  it('creates an OFF uplink only for sensor stations and preserves shutdown on reads', () => {
    const service = new SpacecraftRuntimeStateService();
    for (const modules of [undefined, []]) {
      const station = { kind: 'STATION', stationRole: 'SENSOR', modules, runtimeSystems: {} } as never;
      expect(service.initialize(station).UPLINK).toMatchObject({ active: false, integrity: 100 });
      expect(service.initialize({ kind: 'STATION', stationRole: 'BASE', modules, runtimeSystems: {} } as never).UPLINK).toBeUndefined();
      expect(service.initialize({ kind: 'SHIP', stationRole: 'SENSOR', modules, runtimeSystems: {} } as never).UPLINK).toBeUndefined();
    }
    expect(service.initialize({ kind: 'STATION', stationRole: 'SENSOR', modules: [], runtimeSystems: { UPLINK: { active: false, cooldown: 0, integrity: 20 } } } as never).UPLINK).toMatchObject({ active: false, integrity: 20 });
  });
  it('adds the STU beamblocker only to stations, with or without hydrated modules', () => {
    const service = new SpacecraftRuntimeStateService();
    for (const modules of [undefined, []]) {
      const station = { kind: 'STATION', crew: 2, crewRequired: 2, modules, runtimeSystems: {} } as never;
      expect(service.initialize(station).BEAM_BLOCKER).toEqual({ active: false, cooldown: 0, integrity: 100 });
      const ship = { kind: 'SHIP', modules, runtimeSystems: { BEAM_BLOCKER: { active: true, cooldown: 0, integrity: 100 } } } as never;
      expect(service.initialize(ship).BEAM_BLOCKER).toBeUndefined();
    }
  });

  it('preserves beamblocker shutdown and damage, and creates an inactive default without sufficient crew', () => {
    const service = new SpacecraftRuntimeStateService();
    for (const integrity of [0, 75]) {
      const station = { kind: 'STATION', modules: [], crew: 2, crewRequired: 1, runtimeSystems: { BEAM_BLOCKER: { active: false, cooldown: 0, integrity } } } as never;
      expect(service.initialize(station).BEAM_BLOCKER).toEqual({ active: false, cooldown: 0, integrity });
    }
    expect(service.initialize({ kind: 'STATION', modules: [], crew: 0, crewRequired: 1, runtimeSystems: {} } as never).BEAM_BLOCKER?.active).toBe(false);
    expect(service.initialize({ kind: 'STATION', status: 'UNDER_SCRAPPING', modules: [], runtimeSystems: {} } as never).BEAM_BLOCKER).toBeUndefined();
  });
  it('initializes life support and preserves existing runtime state', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      energy: 4,
      energyMax: 10,
      epsMax: 10,
      warpdrive: 0,
      warpdriveMax: 5,
      reactorOutput: 3,
      shields: 1,
      shieldsMax: 2,
      runtimeSystems: {
        SENSORS: { active: false, cooldown: 2, integrity: 75 },
      },
    } as never;
    const systems = service.initialize(ship);
    expect(systems.LIFE_SUPPORT).toEqual({
      active: true,
      cooldown: 0,
      integrity: 100,
    });
    expect(systems.LONG_RANGE_SENSORS).toEqual({
      active: false,
      cooldown: 2,
      integrity: 75,
    });
    expect(systems.SHORT_RANGE_SENSORS).toEqual({
      active: false,
      cooldown: 2,
      integrity: 75,
    });
    expect((systems as Record<string, unknown>).SENSORS).toBeUndefined();
    expect(service.validateActivation(systems, 'LONG_RANGE_SENSORS')).toBe(
      'Cooldown 2',
    );
  });

  it('only creates STU runtime systems backed by installed modules', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      energy: 4,
      energyMax: 10,
      epsMax: 10,
      warpdrive: 0,
      warpdriveMax: 5,
      reactorOutput: 3,
      shields: 1,
      shieldsMax: 2,
      modules: [
        {
          category: 'SENSORS',
          moduleType: 'Sensorphalanx',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
        {
          category: 'SUBLIGHT_DRIVE',
          moduleType: 'Sublicht-Ionenantrieb',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
      ],
      runtimeSystems: {
        TORPEDO_BANK: { active: true, cooldown: 0, integrity: 100 },
      },
    } as never;

    const systems = service.initialize(ship);

    expect(systems.LONG_RANGE_SENSORS).toBeDefined();
    expect(systems.SHORT_RANGE_SENSORS).toBeDefined();
    expect(systems.SUBLIGHT_DRIVE).toBeDefined();
    expect(systems.LIFE_SUPPORT).toBeDefined();
    expect(systems.TORPEDO_BANK).toBeUndefined();
    expect(systems.WEAPONS).toBeUndefined();
    expect(systems.SPECIAL).toBeUndefined();
  });

  it('maps only Astrometrie-Labor to its dedicated runtime capability', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      energy: 4,
      energyMax: 10,
      epsMax: 10,
      warpdrive: 0,
      warpdriveMax: 5,
      reactorOutput: 3,
      shields: 1,
      shieldsMax: 2,
      modules: [
        {
          category: 'SPECIAL',
          moduleType: 'Astrometrie-Labor',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
        {
          category: 'SPECIAL',
          moduleType: 'Tarnfeld-Generator',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
      ],
      runtimeSystems: {},
    } as never;

    const systems = service.initialize(ship);

    expect(systems.ASTROMETRY_LAB).toBeDefined();
    expect(systems.SPECIAL).toBeDefined();
  });

  it('maps the tracking beacon to an initially inactive runtime system', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      modules: [
        {
          category: 'SPECIAL',
          moduleType: 'Peilsender',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
      ],
      runtimeSystems: {},
    } as never;

    const systems = service.initialize(ship);

    expect(systems.TRACKER).toMatchObject({ active: false, integrity: 100 });
    expect(systems.SPECIAL).toBeUndefined();
  });

  it('maps tractor beam modules to an initially inactive runtime system', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      modules: [
        {
          category: 'TRACTOR_BEAM',
          moduleType: 'Standard-Traktorstrahl',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
      ],
      runtimeSystems: {},
    } as never;

    const systems = service.initialize(ship);

    expect(systems.TRACTOR_BEAM).toMatchObject({ active: false, integrity: 100 });
  });

  it('gives every non-small craft an inactive default tractor beam like STU', () => {
    const service = new SpacecraftRuntimeStateService();
    const init = (extra: Record<string, unknown>) =>
      service.initialize({ modules: [], runtimeSystems: {}, ...extra } as never);

    expect(init({ shipClass: { role: 'ESCORT' } }).TRACTOR_BEAM).toMatchObject({
      active: false,
      integrity: 100,
    });
    expect(init({ kind: 'STATION', shipClass: { role: 'STATION' } }).TRACTOR_BEAM).toBeDefined();
    expect(init({ shipClass: { role: 'SHUTTLE' } }).TRACTOR_BEAM).toBeUndefined();
    expect(init({ shipClass: { role: 'WORKBEE' } }).TRACTOR_BEAM).toBeUndefined();
    expect(init({ shuttleCommodityId: 800000374 }).TRACTOR_BEAM).toBeUndefined();
  });

  it('maps the Tarnvorrichtung module to an initially inactive CLOAK system', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      modules: [
        {
          category: 'SPECIAL',
          moduleType: 'Tarnvorrichtung',
          isActive: true,
          cooldown: 0,
          integrity: 100,
        },
      ],
      runtimeSystems: {},
    } as never;

    const systems = service.initialize(ship);

    expect(systems.CLOAK).toMatchObject({ active: false, integrity: 100 });
    expect(systems.SPECIAL).toBeUndefined();
  });

  it('uses installed module state and category aliases consistently', () => {
    const service = new SpacecraftRuntimeStateService();
    const ship = {
      energy: 4,
      energyMax: 10,
      epsMax: 10,
      warpdrive: 0,
      warpdriveMax: 5,
      reactorOutput: 3,
      shields: 1,
      shieldsMax: 2,
      modules: [
        {
          category: 'SUBLIGHT_ENGINE',
          moduleType: 'Sublicht-Ionenantrieb',
          isActive: false,
          cooldown: 2,
          integrity: 60,
        },
        {
          category: 'SPECIAL',
          moduleType: 'Hypermaterie-Reaktor',
          isActive: true,
          cooldown: 0,
          integrity: 80,
        },
        {
          category: 'SPECIAL',
          moduleType: 'Energieverteiler',
          isActive: true,
          cooldown: 0,
          integrity: 90,
        },
      ],
      runtimeSystems: {},
    } as never;

    const systems = service.initialize(ship);

    expect(systems.SUBLIGHT_DRIVE).toMatchObject({
      active: false,
      cooldown: 2,
      integrity: 60,
    });
    expect(systems.REACTOR?.integrity).toBe(80);
    expect(systems.EPS?.integrity).toBe(90);
    expect(systems.SPECIAL).toBeUndefined();
  });

  it('treats small cooldowns as ticks and large ones as STU epoch-ms deadlines', () => {
    const now = 1_800_000_000_000;
    expect(isCoolingDown({ cooldown: 0 }, now)).toBe(false);
    expect(isCoolingDown({ cooldown: 2 }, now)).toBe(true);
    expect(isCoolingDown({ cooldown: now + 60_000 }, now)).toBe(true);
    expect(isCoolingDown({ cooldown: now - 1 }, now)).toBe(false);
    expect(isCoolingDown(undefined, now)).toBe(false);
  });

  it('rejects activation until an ion storm drive deadline has passed', () => {
    const service = new SpacecraftRuntimeStateService();
    const deadline = Date.now() + 10 * 60_000;
    const blocked = service.validateActivation(
      { WARPDRIVE: { active: false, cooldown: deadline, integrity: 100 } },
      'WARPDRIVE',
    );
    expect(blocked).toMatch(/^Cooldown noch (9|10) Min\.$/);
    expect(
      service.validateActivation(
        { WARPDRIVE: { active: false, cooldown: Date.now() - 1, integrity: 100 } },
        'WARPDRIVE',
      ),
    ).toBeNull();
  });
});
