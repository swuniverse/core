import { SpacecraftResourceFlowService } from './spacecraft-resource-flow.service';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';

describe('SpacecraftResourceFlowService', () => {
  it('uses the STU operating costs for shields, drive, tractor and deflector', () => {
    const service = createService();
    expect(service.getSystemCost('SHIELDS')).toBe(1);
    expect(service.getSystemCost('WARPDRIVE')).toBe(1);
    expect(service.getSystemCost('TRACTOR_BEAM')).toBe(2);
    expect(service.getSystemCost('DEFLECTOR')).toBe(0);
  });

  it('charges scanner EPS only after explicit activation, including the unhydrated fallback', () => {
    const service = createService();
    const modules = [
      { category: 'SPECIAL', moduleType: 'Subraumfeldsensoren', isActive: true },
      { category: 'SPECIAL', moduleType: 'Gravitationswellenscanner', isActive: true },
    ];
    const ship = makeShip({ modules, runtimeSystems: {} });
    const initial = service.calculate(ship as never);
    expect(initial.systems.filter((state) => state.systemKey.endsWith('_SCANNER'))).toEqual([
      { systemKey: 'SUBSPACE_SCANNER', label: 'Subraumfeldsensoren', active: false, epsPerTick: 0 },
      { systemKey: 'TACHYON_SCANNER', label: 'Gravitationswellenscanner', active: false, epsPerTick: 0 },
    ]);
    const systems = ship.runtimeSystems as any;
    systems.SUBSPACE_SCANNER.active = true;
    systems.TACHYON_SCANNER.active = true;
    expect(service.calculate(ship as never).totalSystemConsumption).toBe(initial.totalSystemConsumption + 18);
    const fallback = service.calculate(makeShip({ modules: undefined, runtimeSystems: {} }) as never);
    expect(fallback.systems.filter((state) => ['SUBSPACE_SCANNER', 'TACHYON_SCANNER'].includes(state.systemKey)).every((state) => state.epsPerTick === 0)).toBe(true);
    expect(fallback.totalSystemConsumption).toBe(1);
  });
  it('pays five EPS for uplink from stored energy and keeps guests on brownout', () => {
    const ship = makeShip({ kind: 'STATION', stationRole: 'SENSOR', reactorOutput: 0, reactorFuel: 0, energy: 10, battery: 0, modules: [], runtimeSystems: { LIFE_SUPPORT: { active: false, cooldown: 0, integrity: 100 }, UPLINK: { active: true, cooldown: 0, integrity: 100, current: 2 } } });
    const service = createService();
    service.recharge(ship as never);
    expect(ship.energy).toBe(5);
    service.recharge(ship as never);
    expect(ship.energy).toBe(0);
    expect(service.recharge(ship as never).deactivatedSystems).toContain('Kooperationsuplink');
    expect(ship.energy).toBe(0);
    expect((ship.runtimeSystems as any).UPLINK).toMatchObject({ active: false, current: 2 });
  });
  it('charges no additional tick EPS for the built-in station beamblocker', () => {
    const service = createService();
    const ship = makeShip();
    const station = makeShip({ kind: 'STATION', runtimeSystems: { ...ship.runtimeSystems, BEAM_BLOCKER: { active: true, cooldown: 0, integrity: 100 } } });
    expect(service.getSystemCost('BEAM_BLOCKER')).toBe(0);
    expect(service.calculate(station as never).totalSystemConsumption).toBe(service.calculate(ship as never).totalSystemConsumption);
    expect(service.calculate(station as never).systems).toContainEqual({ systemKey: 'BEAM_BLOCKER', label: 'Transferblocker', active: true, epsPerTick: 0 });
  });
  function createService() {
    return new SpacecraftResourceFlowService(
      new SpacecraftRuntimeStateService(),
    );
  }

  function makeShip(overrides = {}) {
    return {
      energy: 0,
      energyMax: 100,
      epsMax: 100,
      warpdrive: 0,
      warpdriveMax: 50,
      battery: 0,
      batteryMax: 20,
      reactorOutput: 10,
      reactorFuel: 100,
      reactorFuelMax: 100,
      reactorWarpSplit: 100,
      shields: 0,
      shieldsMax: 0,
      modules: [
        { category: 'SENSORS', moduleType: 'Sensorphalanx' },
        { category: 'WEAPONS', moduleType: 'Laserbank' },
        { category: 'TORPEDO_BANK', moduleType: 'Torpedobank' },
        { category: 'SPECIAL', moduleType: 'Mehrzweckmodul' },
      ],
      runtimeSystems: {
        LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        WEAPONS: { active: true, cooldown: 0, integrity: 100 },
        TORPEDO_BANK: { active: true, cooldown: 0, integrity: 100 },
        SPECIAL: { active: true, cooldown: 0, integrity: 100 },
        LIFE_SUPPORT: { active: true, cooldown: 0, integrity: 100 },
      },
      ...overrides,
    };
  }

  // The fixture explicitly stores running systems; reads preserve their switches.
  // Active costs: LSS + NBS + WEAPONS + TORPEDO_BANK + SPECIAL + LIFE_SUPPORT = 6.

  it('split=100 sends nothing to hyperdrive, all remaining to EPS', () => {
    const service = createService();
    const ship = makeShip({ reactorWarpSplit: 100, reactorOutput: 10 });
    service.recharge(ship as never, 2);

    expect(ship.energy).toBe(4);
    expect(ship.warpdrive).toBe(0);
  });

  it('split=0 sends maximum to hyperdrive', () => {
    const service = createService();
    const ship = makeShip({ reactorWarpSplit: 0, reactorOutput: 10 });
    service.recharge(ship as never, 2);

    expect(ship.energy).toBe(0);
    expect(ship.warpdrive).toBe(2);
  });

  it('split=50 distributes evenly', () => {
    const service = createService();
    const ship = makeShip({ reactorWarpSplit: 50, reactorOutput: 10 });
    service.recharge(ship as never, 2);

    expect(ship.energy).toBe(2);
    expect(ship.warpdrive).toBe(1);
  });

  it('does not automatically charge ship batteries from leftover reactor output', () => {
    const service = createService();
    const ship = makeShip({
      reactorWarpSplit: 100,
      reactorOutput: 20,
      energy: 98,
      epsMax: 100,
      energyMax: 100,
      warpdrive: 50,
      warpdriveMax: 50,
      battery: 0,
      batteryMax: 20,
    });
    service.recharge(ship as never, 1);

    expect(ship.energy).toBe(100);
    expect(ship.warpdrive).toBe(50);
    expect(ship.battery).toBe(0);
  });

  it('carries unused EPS allocation into hyperdrive when enabled', () => {
    const service = createService();
    const ship = makeShip({
      reactorWarpSplit: 100,
      reactorAutoCarryOver: true,
      reactorOutput: 20,
      energy: 100,
      epsMax: 100,
      energyMax: 100,
      warpdrive: 0,
      warpdriveMax: 50,
    });

    service.recharge(ship as never, 1);

    expect(ship.energy).toBe(100);
    expect(ship.warpdrive).toBe(14);
    expect(ship.reactorFuel).toBe(80);
  });

  it('carries unused hyperdrive allocation into EPS when enabled', () => {
    const service = createService();
    const ship = makeShip({
      reactorWarpSplit: 0,
      reactorAutoCarryOver: true,
      reactorOutput: 20,
      energy: 0,
      epsMax: 100,
      energyMax: 100,
      warpdrive: 50,
      warpdriveMax: 50,
    });

    service.recharge(ship as never, 1);

    expect(ship.energy).toBe(14);
    expect(ship.warpdrive).toBe(50);
    expect(ship.reactorFuel).toBe(80);
  });

  it('does not carry unused reactor output when automatic transfer is disabled', () => {
    const service = createService();
    const ship = makeShip({
      reactorWarpSplit: 100,
      reactorAutoCarryOver: false,
      reactorOutput: 20,
      energy: 100,
      epsMax: 100,
      energyMax: 100,
      warpdrive: 0,
      warpdriveMax: 50,
    });

    service.recharge(ship as never, 1);

    expect(ship.warpdrive).toBe(0);
    expect(ship.reactorFuel).toBe(94);
  });

  it('caps output by reactor load and consumes actual energy use', () => {
    const service = createService();
    const ship = makeShip({
      reactorOutput: 10,
      reactorFuel: 3,
      reactorWarpSplit: 100,
    });
    service.recharge(ship as never, 1);
    expect(ship.energy).toBe(0);
    expect(ship.reactorFuel).toBe(0);
  });

  it('does not consume reactor load for already full stores', () => {
    const service = createService();
    const ship = makeShip({
      energy: 100,
      epsMax: 100,
      energyMax: 100,
      warpdrive: 50,
      warpdriveMax: 50,
      battery: 20,
      batteryMax: 20,
    });
    service.recharge(ship as never, 1);
    expect(ship.reactorFuel).toBe(94);
  });

  it('brownout deactivates systems when reactor cannot cover usage', () => {
    const service = createService();
    const ship = makeShip({
      reactorWarpSplit: 100,
      reactorOutput: 3,
      energy: 0,
      battery: 0,
    });
    const result = service.recharge(ship as never, 1);

    // epsUsage=6, reactorOutput=3, so three non-critical systems brown out.
    // Deactivation: SPECIAL, TORPEDO_BANK, WEAPONS.
    const systems = ship.runtimeSystems as Record<string, { active: boolean }>;
    expect(systems.SPECIAL?.active).toBe(false);
    expect(systems.TORPEDO_BANK?.active).toBe(false);
    expect(systems.WEAPONS?.active).toBe(false);
    expect(systems.LONG_RANGE_SENSORS?.active).toBe(true);
    expect(systems.SHORT_RANGE_SENSORS?.active).toBe(true);
    expect(result.deactivatedSystems).toEqual([
      'Spezialsysteme',
      'Torpedobank',
      'Waffen',
    ]);
  });

  it('pays system usage from stored EPS before browning out with an empty reactor', () => {
    const service = createService();
    const ship = makeShip({ reactorFuel: 0, energy: 99 });
    const result = service.recharge(ship as never, 1);

    expect(result.deactivatedSystems).toEqual([]);
    expect(ship.energy).toBe(93);
    const systems = ship.runtimeSystems as Record<string, { active: boolean }>;
    expect(systems.WEAPONS?.active).toBe(true);
    expect(systems.LONG_RANGE_SENSORS?.active).toBe(true);
  });

  it('browns out only the systems stored EPS cannot cover', () => {
    const service = createService();
    const ship = makeShip({ reactorFuel: 0, energy: 4 });
    const result = service.recharge(ship as never, 1);

    // Usage 6 against 4 stored EPS: SPECIAL and TORPEDO_BANK go dark.
    expect(result.deactivatedSystems).toEqual(['Spezialsysteme', 'Torpedobank']);
    expect(ship.energy).toBe(0);
  });

  it('names the Astrometrie-Labor in brownout messages', () => {
    const service = createService();
    const ship = makeShip({
      reactorFuel: 0,
      energy: 0,
      modules: [{ category: 'SPECIAL', moduleType: 'Astrometrie-Labor', isActive: true, integrity: 100 }],
      runtimeSystems: {
        ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
      },
    });
    const result = service.recharge(ship as never, 1);
    expect(result.deactivatedSystems).toContain('Astrometrie-Labor');
  });

  it('reports no deactivated systems when no brownout occurs', () => {
    const service = createService();
    const ship = makeShip({ reactorOutput: 10 });

    expect(service.recharge(ship as never).deactivatedSystems).toEqual([]);
  });

  it('handles flightCost=0 gracefully (no warp production)', () => {
    const service = createService();
    const ship = makeShip({ reactorWarpSplit: 0, reactorOutput: 10 });
    service.recharge(ship as never, 0);

    // flightCost=0 → maxWarpGain=0 → warpProd=0
    expect(ship.energy).toBe(4);
    expect(ship.warpdrive).toBe(0);
  });

  it('uses the same calculation for the read model and recharge', () => {
    const service = createService();
    const ship = makeShip({ reactorWarpSplit: 100, reactorOutput: 10 });
    const flow = service.calculate(ship as never, 2);
    expect(flow.totalSystemConsumption).toBe(6);
    expect(flow.systems).toContainEqual(
      expect.objectContaining({ systemKey: 'LIFE_SUPPORT', epsPerTick: 1 }),
    );
    service.recharge(ship as never, 2);
    expect(ship.energy).toBe(flow.netEps);
  });

  it('charges an active Astrometrie-Labor every main tick without charging unrelated special modules twice', () => {
    const service = createService();
    const ship = makeShip({
      runtimeSystems: {
        ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
        SPECIAL: { active: true, cooldown: 0, integrity: 100 },
      },
      modules: [
        {
          category: 'SPECIAL',
          moduleType: 'Astrometrie-Labor',
          isActive: true,
          integrity: 100,
        },
        {
          category: 'SPECIAL',
          moduleType: 'Tarnfeld-Generator',
          isActive: true,
          integrity: 100,
        },
      ],
    });

    const flow = service.calculate(ship as never);

    expect(flow.systems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ systemKey: 'ASTROMETRY_LAB', epsPerTick: 1 }),
        expect.objectContaining({ systemKey: 'SPECIAL', epsPerTick: 1 }),
      ]),
    );
  });

  it('only charges systems created by the ship modules', () => {
    const service = createService();
    const ship = makeShip({
      modules: [
        { category: 'SENSORS', moduleType: 'Sensorphalanx' },
        { category: 'SUBLIGHT_DRIVE', moduleType: 'Sublicht-Ionenantrieb' },
      ],
      runtimeSystems: {
        WEAPONS: { active: true, cooldown: 0, integrity: 100 },
        TORPEDO_BANK: { active: true, cooldown: 0, integrity: 100 },
        SPECIAL: { active: true, cooldown: 0, integrity: 100 },
      },
    });

    const flow = service.calculate(ship as never);

    expect(flow.totalSystemConsumption).toBe(1);
    expect(flow.systems.map((system) => system.systemKey)).toEqual(
      expect.arrayContaining([
        'LIFE_SUPPORT',
        'LONG_RANGE_SENSORS',
        'SHORT_RANGE_SENSORS',
        'SUBLIGHT_DRIVE',
      ]),
    );
    expect(flow.systems.map((system) => system.systemKey)).not.toEqual(
      expect.arrayContaining(['WEAPONS', 'TORPEDO_BANK', 'SPECIAL']),
    );
  });
});
