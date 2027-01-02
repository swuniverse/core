import { MessageTargetKind } from '@swuniverse/shared';
jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../faction/entities/faction.entity', () => ({
  FactionEntity: class FactionEntity {},
}));
jest.mock('../faction/entities/faction-modifier.entity', () => ({
  FactionModifier: class FactionModifier {},
}));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../starmap/entities/star-system.entity', () => ({
  StarSystem: class StarSystem {},
}));
jest.mock('../starmap/entities/layer.entity', () => ({
  Layer: class Layer {},
}));
jest.mock('../starmap/entities/celestial-object.entity', () => ({
  CelestialObject: class CelestialObject {},
}));
jest.mock('../starmap/entities/galaxy-field.entity', () => ({
  GalaxyField: class GalaxyField {},
}));
jest.mock('../starmap/entities/system-field.entity', () => ({
  SystemField: class SystemField {},
}));
jest.mock('../starmap/generator/planet-generator.service', () => ({
  PlanetGeneratorService: class PlanetGeneratorService {},
}));
jest.mock('../starmap/generator/stu-planet-surface.generator', () => ({
  supportsStuSurface: jest.fn(() => true),
}));
jest.mock('./entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('./entities/fleet.entity', () => ({ Fleet: class Fleet {} }));
jest.mock('./entities/ship-class-def.entity', () => ({
  ShipClassDef: class ShipClassDef {},
}));
jest.mock('./entities/spacecraft.entity', () => ({
  AlertState: { GREEN: 'GREEN', YELLOW: 'YELLOW', RED: 'RED' },
  SpacecraftOperatingMode: { NORMAL: 'NORMAL', STANDBY: 'STANDBY' },
  SpacecraftLssMode: {
    DISABLED: 'DISABLED',
    TERRITORY: 'TERRITORY',
    IMPASSABLE: 'IMPASSABLE',
    CARTOGRAPHY: 'CARTOGRAPHY',
  },
  SpacecraftStatus: {
    IDLE: 'IDLE',
    IN_FLIGHT: 'IN_FLIGHT',
    IN_COMBAT: 'IN_COMBAT',
    DESTROYED: 'DESTROYED',
  },
  SpacecraftKind: { SHIP: 'SHIP', STATION: 'STATION' },
  Spacecraft: class Spacecraft {},
}));

import {
  AlertState,
  SpacecraftOperatingMode,
} from './entities/spacecraft.entity';
import { SpacecraftService } from './spacecraft.service';

function createService() {
  const ship = {
    id: 2,
    lssMode: 'DISABLED',
    userId: 1,
    name: 'Falke',
    shipClassId: 3,
    alertState: AlertState.GREEN,
    operatingMode: SpacecraftOperatingMode.NORMAL,
    modules: [],
    runtimeSystems: {},
    energy: 20,
    energyMax: 50,
    epsMax: 50,
    warpdrive: 2,
    warpdriveMax: 10,
    battery: 3,
    batteryMax: 5,
    reactorOutput: 8,
    reactorWarpSplit: 100,
    reactorAutoCarryOver: false,
    shields: 10,
    shieldsMax: 20,
    hull: 30,
    hullMax: 30,
    crew: 1,
    crewMax: 4,
    cargoMax: 8,
    evadeChance: 0,
    posX: 1,
    posY: 1,
  };
  const shipRepo = {
    save: jest.fn(async (value) => value),
    findOneBy: jest.fn(async () => null),
    findOne: jest.fn(async () => null),
  };
  const runtime = {
    initialize: jest.fn((value) => {
      const systems = value.runtimeSystems as Record<string, any>;
      for (const key of [
        'EPS',
        'LIFE_SUPPORT',
        'COMPUTER',
        'LONG_RANGE_SENSORS',
        'SHORT_RANGE_SENSORS',
        'SHIELDS',
        'WEAPONS',
        'TORPEDO_BANK',
      ]) {
        systems[key] ??= { active: true, cooldown: 0, integrity: 100 };
      }
      return systems;
    }),
    requireActivation: jest.fn(),
    validateActivation: jest.fn((systems, key) => {
      const value = systems[key];
      if (!value) return 'System nicht verfügbar';
      if (value.cooldown > 0) return `Cooldown ${value.cooldown}`;
      if (value.integrity <= 0) return 'System zerstört';
      return null;
    }),
  };
  const resourceFlow = {
    calculate: jest.fn(() => ({ reactorOutput: 8 })),
    getSystemCost: jest.fn(() => 1),
    recharge: jest.fn(),
  };
  const service = new SpacecraftService(
    shipRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    { getAllModules: () => [] } as any,
    { findById: jest.fn(async () => ({ crewMin: 1 })) } as any,
    {} as any,
    {} as any,
    {} as any,
    {
      calculateStats: jest.fn(() => ({
        hullMax: 30,
        shieldsMax: 20,
        energyMax: 50,
        warpdriveMax: 10,
        batteryMax: 5,
        reactorOutput: 8,
        cargoMax: 8,
        crewMax: 4,
        evadeChance: 0,
      })),
    } as any,
    {
      getAssignedCrew: jest.fn(async () => []),
      getAssignedCrewCount: jest.fn(async () => 0),
      hasEnoughCrew: jest.fn(async () => true),
      getRequiredCrew: jest.fn(async () => 1),
    } as any,
    {} as any,
    resourceFlow as any,
    runtime as any,
    { emitToUser: jest.fn() } as any,
    {} as any,
    { saveUnlessDestroyed: jest.fn(async () => true) } as any,
    {} as any,
    {} as any,
    {
      apply: jest.fn(() => ({
        applied: true,
        systems: ship.runtimeSystems,
        rejections: [],
        messages: [],
      })),
    } as any,
    {
      getPlan: jest.fn(),
      getPlanForFinalizingSpacecraft: jest.fn(async (spacecraftId: number) =>
        spacecraftId === ship.id ? { starSystemId: 44 } : null,
      ),
      createPlan: jest.fn(),
      startFinalization: jest.fn(async () => ({
        id: 8,
        starSystemId: 44,
        status: 'FINISHING',
        remainingFieldIds: [],
        finalizationStartedAt: new Date(),
        finalizationTick: 0,
        finalizingSpacecraftId: ship.id,
        completedAt: null,
      })),
      resetFinishingForSpacecraft: jest.fn(),
      progressFinalization: jest.fn(async () => ({
        completed: false,
        userId: null,
        starSystemId: null,
      })),
    } as any,
    { sendSystem: jest.fn() } as any,
    { change: jest.fn() } as any,
  );
  jest.spyOn(service, 'findOne').mockResolvedValue(ship as any);
  jest.spyOn(service, 'getSensorRange').mockResolvedValue(3);
  return { service, ship, shipRepo, resourceFlow };
}

describe('spacecraft core detail controls', () => {
  it('serves the same capped, rounded-up regeneration rate in list and detail and suppresses blockers', async () => {
    const { service, ship, resourceFlow } = createService();
    Object.assign(ship, { shields: 90, shieldsMax: 101, status: 'IDLE', locationId: 1,
      location: { kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: 1, cy: 1, fieldType: { effects: [] } } },
      runtimeSystems: { SHIELDS: { active: false, integrity: 100, cooldown: 0 } },
    });
    (service as any).moduleRepo.count = jest.fn(async () => 0);
    (service as any).galaxyFieldRepo.findOne = jest.fn(async () => null);
    (service as any).spacecraftCrewService.getAssignedCrew.mockResolvedValue([{}, {}, {}]);
    (service as any).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(3);
    (service as any).anomalyQuery = { findAtLocation: jest.fn(async () => []) };
    resourceFlow.calculate.mockReturnValue({ energy: { max: 50 }, warpdrive: {}, reactorFuel: {}, battery: {} } as any);
    const rates = async () => [
      (await service.getDetails(2, 1)).shieldRegeneration,
      (await (service as any).toShipListDto(ship)).shieldRegeneration,
    ];
    expect(await rates()).toEqual([11, 11]);
    ship.shields = 100;
    expect(await rates()).toEqual([1, 1]);
    (service as any).anomalyQuery.findAtLocation.mockResolvedValue([{ type: 'ION_STORM' }]);
    expect(await rates()).toEqual([0, 0]);
    (service as any).anomalyQuery.findAtLocation.mockResolvedValue([]);
    (ship.runtimeSystems as any).SHIELDS.active = true;
    expect(await rates()).toEqual([0, 0]);
    (ship.runtimeSystems as any).SHIELDS.active = false;
    (ship.runtimeSystems as any).SHIELDS.regenerationStartedAt = Date.now();
    expect(await rates()).toEqual([0, 0]);
  });
  it('charges only once and undocks when raising shields manually', async () => {
    const { service, ship } = createService();
    Object.assign(ship, { dockedAtId: 9 });
    ship.runtimeSystems = { SHIELDS: { active: false, integrity: 100, cooldown: 0 } };
    await service.toggleSystem(2, 1, 'SHIELDS', true);
    await service.toggleSystem(2, 1, 'SHIELDS', true);
    expect(ship).toMatchObject({ dockedAtId: null, energy: 19, runtimeSystems: { SHIELDS: { active: true } } });
  });

  it.each([{ shields: 0 }, { energy: 0 }, { tractoredShipId: 4 }])('keeps the dock on shield rejection %j', async overrides => {
    const { service, ship } = createService();
    Object.assign(ship, { dockedAtId: 9 }, overrides);
    const energy = ship.energy;
    ship.runtimeSystems = { SHIELDS: { active: false, integrity: 100, cooldown: 0 } };
    await expect(service.toggleSystem(2, 1, 'SHIELDS', true)).rejects.toThrow();
    expect(ship).toMatchObject({ dockedAtId: 9, energy, runtimeSystems: { SHIELDS: { active: false } } });
  });

  it.each(['SHORT_RANGE_SENSORS', 'LONG_RANGE_SENSORS'] as const)('protects %s while tracking', async key => {
    const { service, ship } = createService();
    ship.runtimeSystems = { TRACKER: { active: true, targetId: 4 } };
    await expect(service.toggleSystem(2, 1, key, false)).rejects.toThrow('Peilsender');
  });

  it('checks each fleet member before charging and releasing its dock', async () => {
    const { service, ship, shipRepo } = createService();
    Object.assign(ship, { dockedAtId: 9 });
    ship.runtimeSystems = { SHIELDS: { active: false, integrity: 100, cooldown: 0 } };
    const held = { ...structuredClone(ship), id: 3, name: 'Held' };
    Object.assign(service, { requireFleet: async () => ({ leaderId: ship.id }) });
    Object.assign(shipRepo, {
      find: async () => [ship, held],
      findOneBy: async ({ tractoredShipId }: any) => tractoredShipId === held.id ? { id: 7 } : null,
    });
    jest.spyOn(service, 'findOne').mockImplementation(async id => (id === ship.id ? ship : held) as any);
    const result = await service.toggleFleetSystem(1, 4, 'SHIELDS', true);
    expect(result.applied).toEqual([{ shipId: ship.id, shipName: ship.name }]);
    expect(result.failed).toEqual([expect.objectContaining({ shipId: held.id, reason: expect.stringContaining('Traktorstrahl') })]);
    expect(ship).toMatchObject({ dockedAtId: null, energy: 19 });
    expect(held).toMatchObject({ dockedAtId: 9, energy: 20 });
  });

  it.each(['ION_STORM', 'SUBSPACE_ELLIPSE'])('blocks manual shields in %s', async type => {
    const { service, ship, shipRepo } = createService();
    Object.assign(service, { anomalyQuery: { findAtLocation: async () => [{ type }] } });
    ship.runtimeSystems = { SHIELDS: { active: false, integrity: 100, cooldown: 0 } };
    await expect(service.toggleSystem(2, 1, 'SHIELDS', true)).rejects.toThrow('Ionensturm');
    expect(shipRepo.save).not.toHaveBeenCalled();
  });

  it('requires a working reactor before engaging hyperdrive and undocking', async () => {
    const { service, ship } = createService();
    Object.assign(ship, { dockedAtId: 9 });
    const reactor = { active: true, integrity: 0, cooldown: 0 };
    ship.runtimeSystems = { REACTOR: reactor, WARPDRIVE: { active: false, integrity: 100, cooldown: 0 } };
    await expect(service.toggleSystem(2, 1, 'WARPDRIVE', true)).rejects.toThrow('Reaktor');
    expect(ship).toMatchObject({ dockedAtId: 9, energy: 20 });
    reactor.integrity = 100;
    await service.toggleSystem(2, 1, 'WARPDRIVE', true);
    expect(ship).toMatchObject({ dockedAtId: null, energy: 19 });
  });

  it('does not raise red alert while cloaked', async () => {
    const { service, ship } = createService();
    ship.runtimeSystems = { CLOAK: { active: true, integrity: 100, cooldown: 0 } };
    await expect(service.setAlertState(2, 1, AlertState.RED)).rejects.toThrow('Tarnung');
    expect(ship).toMatchObject({ alertState: 'GREEN', energy: 20 });
  });

  it('refuses a manual alert change or activation without crew', async () => {
    const { service, ship } = createService();
    (service as any).spacecraftCrewService.hasEnoughCrew.mockResolvedValue(false);
    ship.runtimeSystems = { SHIELDS: { active: false, integrity: 100, cooldown: 0 } };
    await expect(service.setAlertState(2, 1, AlertState.YELLOW)).rejects.toThrow('Crew');
    await expect(service.toggleSystem(2, 1, 'SHIELDS', true)).rejects.toThrow('Crew');
    expect(ship.energy).toBe(20);
  });

  it('drops target links on standby, preserving tracker cooldown and the computer', async () => {
    const { service, ship } = createService();
    Object.assign(ship, { alertState: AlertState.RED, tractoredShipId: 7 });
    ship.runtimeSystems = { TRACKER: { active: true, targetId: 5, ticksRemaining: 3, cooldown: 0 } };
    const { systems } = await service.setOperatingMode(2, 1, SpacecraftOperatingMode.STANDBY);
    expect(ship).toMatchObject({ alertState: AlertState.GREEN, tractoredShipId: null });
    expect(systems.TRACKER).toMatchObject({ active: false, targetId: undefined, cooldown: 1 });
    expect(systems.COMPUTER?.active).toBe(true);
  });

  it('enters standby with life support and automatic systems preserved', async () => {
    const { service, ship } = createService();
    const result = await service.setOperatingMode(
      2,
      1,
      SpacecraftOperatingMode.STANDBY,
    );
    expect(result.operatingMode).toBe('STANDBY');
    expect(result.systems.LIFE_SUPPORT?.active).toBe(true);
    expect(result.systems.SHIELDS?.active).toBe(false);
    expect(ship.operatingMode).toBe('STANDBY');
  });

  it('returns the alert fight of a standby out of hyperspace with the systems it left', async () => {
    const { service, ship } = createService();
    ship.runtimeSystems = { WARPDRIVE: { active: true, cooldown: 0, integrity: 100 } };
    const report = { rounds: [] } as any;
    const damaged = { ...ship, runtimeSystems: { SHIELDS: { active: false, cooldown: 0, integrity: 40 } } };
    jest
      .spyOn((service as any).fieldTransitionExecutor, 'reactInPlace')
      .mockImplementation(async () => {
        (service.findOne as jest.Mock).mockResolvedValue(damaged);
        return [report];
      });

    const result = await service.setOperatingMode(2, 1, SpacecraftOperatingMode.STANDBY);

    expect(result.combatReports).toEqual([report]);
    expect(result.systems).toEqual(damaged.runtimeSystems);
  });

  it('returns the alert fight of a hyperdrive switched off with the systems it left', async () => {
    const { service, ship } = createService();
    ship.runtimeSystems = { WARPDRIVE: { active: true, cooldown: 0, integrity: 100 } };
    const report = { rounds: [] } as any;
    const damaged = { ...ship, runtimeSystems: { WARPDRIVE: { active: false, cooldown: 0, integrity: 10 } } };
    jest
      .spyOn((service as any).fieldTransitionExecutor, 'reactInPlace')
      .mockImplementation(async () => {
        (service.findOne as jest.Mock).mockResolvedValue(damaged);
        return [report];
      });

    const result = await service.toggleSystem(2, 1, 'WARPDRIVE', false);

    expect(result).toEqual({ systems: damaged.runtimeSystems, combatReports: [report] });
  });

  it('resets a running cartography finalization when standby powers down its laboratory', async () => {
    const { service, ship } = createService();
    ship.runtimeSystems = {
      ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
      SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
      LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
      LIFE_SUPPORT: { active: true, cooldown: 0, integrity: 100 },
    };

    await service.setOperatingMode(2, 1, SpacecraftOperatingMode.STANDBY);

    expect(
      (service as any).cartographyPlanService.resetFinishingForSpacecraft,
    ).toHaveBeenCalledWith(2);
    expect((ship.runtimeSystems as any).ASTROMETRY_LAB.active).toBe(false);
  });

  it('changes alert state without changing active systems', async () => {
    const { service, ship, shipRepo } = createService();
    (ship.runtimeSystems as Record<string, any>).LONG_RANGE_SENSORS = {
      active: true,
      cooldown: 0,
      integrity: 100,
    };
    (ship.runtimeSystems as Record<string, any>).SHIELDS = {
      active: false,
      cooldown: 2,
      integrity: 100,
    };
    const result = await service.setAlertState(2, 1, AlertState.GREEN);
    expect(result.applied).toBe(true);
    expect(result.rejections).toEqual([]);
    expect(result.systems.LONG_RANGE_SENSORS?.active).toBe(true);
    expect(result.systems.SHIELDS?.active).toBe(false);
    expect(ship.alertState).toBe('GREEN');
    expect(shipRepo.save).toHaveBeenCalled();
  });

  it('trains the captain only on an actual change to yellow or red (STU AlertStateManager)', async () => {
    const { service, ship } = createService();
    const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
    (service as any).crewEnhancementService = crewEnhancement;
    const manager = { save: jest.fn(), find: jest.fn(async () => []) };
    const cancelTasks = jest.fn(async () => []);
    Object.assign(service, {
      repairService: { cancelTasks },
      dataSource: {
        getRepository: () => ({ count: async () => 1 }),
        transaction: (work: (manager: unknown) => Promise<void>) => work(manager),
      },
    });
    (service as any).spacecraftCrewService = { hasEnoughCrew: async () => true };
    (service as any).spacecraftAlertService.apply = jest.fn((target, state) => {
      target.alertState = state;
      return { messages: [], systems: {}, rejections: [] };
    });
    ship.alertState = AlertState.GREEN;

    await service.setAlertState(2, 1, AlertState.YELLOW);
    await service.setAlertState(2, 1, AlertState.YELLOW);
    await service.setAlertState(2, 1, AlertState.GREEN);

    expect(cancelTasks).toHaveBeenCalledTimes(1);
    expect(cancelTasks).toHaveBeenCalledWith(manager, [2]);
    expect(manager.find).toHaveBeenCalledTimes(1);
    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledTimes(1);
    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(2, 'SET_ALERT_YELLOW_OR_RED');
  });

  describe('ship scan (STU ShowScan / showshipscan.twig)', () => {
    const healthy = { active: false, cooldown: 0, integrity: 100 };

    function setupScan(targetOverrides: Record<string, unknown> = {}, tractoring: { id: number; name: string } | null = null) {
      const created = createService();
      const { service, ship, shipRepo } = created;
      const location = {
        id: 5, kind: 'SYSTEM_FIELD',
        systemField: { id: 5, sx: 3, sy: 4, starSystem: { name: 'Hoth' } },
      };
      Object.assign(ship, { locationId: 5, location, status: 'IDLE' });
      const target = {
        id: 9, userId: 4, name: 'Ziel', kind: 'SHIP', shipClassId: 3, locationId: 5, location, status: 'IDLE',
        crew: 2, crewMax: 4, energy: 7, battery: 1, shields: 5, shieldsMax: 10, reactorFuel: 0, reactorFuelMax: 0,
        alertState: AlertState.GREEN, runtimeSystems: {},
        modules: [{ moduleType: 'Deflektor', category: 'SHIELDS', integrity: 100, isActive: true }],
        user: { id: 4, username: 'Han' },
        ...targetOverrides,
      };
      (shipRepo.findOne as jest.Mock).mockImplementation(async (options: any) =>
        options?.where?.tractoredShipId === target.id ? tractoring : target,
      );
      const foreignCrewExperience = { grant: jest.fn(async () => undefined) };
      const discover = jest.fn(async () => ({ discovered: true, prestigeAwarded: 0, name: 'Korvette' }));
      const sendFromPlayer = jest.fn(async () => undefined);
      const query = { where: () => query, andWhere: () => query, orderBy: () => query, addOrderBy: () => query, getMany: async () => [] };
      Object.assign(service as any, {
        foreignCrewExperience,
        shipClassDiscoveryService: { discover },
        stationClassDiscoveryService: { discover },
        messagingService: { sendFromPlayer },
        userRepo: { findOneBy: async () => ({ id: 1, username: 'luke', displayName: 'Luke' }) },
        dataSource: { manager: { findOneBy: async () => null, getRepository: () => ({ createQueryBuilder: () => query }) } },
        spacecraftCrewService: { getScanCrew: async () => [] },
      });
      return { ...created, target, foreignCrewExperience, discover, sendFromPlayer };
    }

    it('judges a ship scan for crew experience against the target owner', async () => {
      const { service, ship, foreignCrewExperience } = setupScan();

      await service.scanNearbyTarget(2, 1, 9);

      expect(foreignCrewExperience.grant).toHaveBeenCalledWith(ship, 4, 'FOREIGN_SPACECRAFT_SCAN');
    });

    it('withholds the details without matrix sensors', async () => {
      const { service } = setupScan();

      const result = await service.scanNearbyTarget(2, 1, 9);

      expect(result.details).toBeNull();
      expect(result.runtimeSystems).toBeDefined();
    });

    it('shows details, modules and the tractoring ship with healthy matrix sensors', async () => {
      const { service, ship } = setupScan({}, { id: 11, name: '[color=#ff0000]Sklave I[/color]' });
      ship.runtimeSystems = { MATRIX_SCANNER: healthy };

      const result = await service.scanNearbyTarget(2, 1, 9);

      expect(result.details).toMatchObject({
        crew: 2,
        energy: 7,
        modules: [{ moduleType: 'Deflektor', category: 'SHIELDS', integrity: 100, isActive: true }],
        tractoredBy: '[color=#ff0000]Sklave I[/color]',
      });
    });

    it('withholds the details while the scanner is cloaked', async () => {
      const { service, ship } = setupScan();
      ship.runtimeSystems = { MATRIX_SCANNER: healthy, CLOAK: { active: true, cooldown: 0, integrity: 100 } };

      expect((await service.scanNearbyTarget(2, 1, 9)).details).toBeNull();
    });

    it('withholds the details with destroyed matrix sensors', async () => {
      const { service, ship } = setupScan();
      ship.runtimeSystems = { MATRIX_SCANNER: { ...healthy, integrity: 0 } };

      expect((await service.scanNearbyTarget(2, 1, 9)).details).toBeNull();
    });

    it('scans with switched-off short-range sensors', async () => {
      const { service, ship } = setupScan();
      ship.runtimeSystems = { SHORT_RANGE_SENSORS: { active: false, cooldown: 0, integrity: 100 } };

      await expect(service.scanNearbyTarget(2, 1, 9)).resolves.toMatchObject({ id: 9 });
    });

    it('records the hull in the database for own ships too', async () => {
      const { service, discover } = setupScan({ userId: 1 });

      const result = await service.scanNearbyTarget(2, 1, 9);

      expect(discover).toHaveBeenCalledWith({ userId: 1, shipClassId: 3, sourceSpacecraftId: 2, targetSpacecraftId: 9 });
      expect(result.discovery).toMatchObject({ discovered: true });
    });

    it('tells the target owner with the raw ship names', async () => {
      const { service, ship, sendFromPlayer } = setupScan({ name: '[color=#00ff00]Ziel[/color]' });
      ship.name = '[color=#ff0000]Falke[/color]';

      await service.scanNearbyTarget(2, 1, 9);

      expect(sendFromPlayer).toHaveBeenCalledWith(
        1,
        4,
        'Die [color=#ff0000]Falke[/color] von Spieler Luke hat dein Schiff [color=#00ff00]Ziel[/color] bei 3|4 (Hoth-System) gescannt.',
        'SHIP',
        { kind: MessageTargetKind.SPACECRAFT, id: 9 },
      );
    });

    it('files the notice for a station in the station folder', async () => {
      const { service, sendFromPlayer } = setupScan({ kind: 'STATION', name: 'Basis' });

      await service.scanNearbyTarget(2, 1, 9);

      expect(sendFromPlayer).toHaveBeenCalledWith(
        1, 4, expect.stringContaining('hat deine Station Basis bei'), 'STATION', expect.anything(),
      );
    });
  });

  it('persists reactor split and automatic energy transfer together', async () => {
    const { service, ship, shipRepo } = createService();

    await expect(
      service.setReactorDistribution(2, 1, 40, true),
    ).resolves.toEqual({
      reactorWarpSplit: 40,
      reactorAutoCarryOver: true,
    });
    expect(ship.reactorWarpSplit).toBe(40);
    expect(ship.reactorAutoCarryOver).toBe(true);
    expect(shipRepo.save).toHaveBeenCalledWith(ship);
  });

  it('serves authoritative details and energy flow', async () => {
    const { service, resourceFlow } = createService();
    const details = await service.getDetails(2, 1);
    expect(details.crewRoster).toEqual([]);
    expect(details.effectiveStats?.sensorRange).toBe(3);
    await service.getEnergyFlow(2, 1);
    expect(resourceFlow.calculate).toHaveBeenCalled();
  });

  describe('ship page visibility (STU canBeRepaired, map, hasStoredBuoy)', () => {
    function detailService() {
      const created = createService();
      Object.assign(created.ship, {
        location: { galaxyField: { layerId: 4 } },
        runtimeSystems: { SHIELDS: { active: false, cooldown: 0, integrity: 100 } },
      });
      return created;
    }

    it('hides repair, map and buoy on an intact ship in an unknown layer without buoys', async () => {
      const { service } = detailService();

      const { actions } = await service.getDetails(2, 1);

      expect(actions?.repair?.available).toBe(false);
      expect(actions?.starMap?.available).toBe(false);
      expect(actions?.dropBuoy?.available).toBe(false);
    });

    it('offers repair for a damaged module, the map in a known layer and a stored buoy', async () => {
      const { service, ship } = detailService();
      ship.modules = [{ integrity: 40 } as never];
      const knowledge = { get: jest.fn(async () => ({ status: 'KNOWN' })) };
      const cargo = { findOneBy: jest.fn(async () => ({ amount: 1 })) };
      Object.assign(service as any, { layerKnowledgeService: knowledge, cargoRepo: cargo });

      const { actions } = await service.getDetails(2, 1);

      expect(actions?.repair?.available).toBe(true);
      expect(actions?.starMap?.available).toBe(true);
      expect(actions?.dropBuoy?.available).toBe(true);
      expect(knowledge.get).toHaveBeenCalledWith(1, 4);
      expect(cargo.findOneBy).toHaveBeenCalledWith({ spacecraftId: 2, commodityId: 800000389 });
    });

    it.each([
      ['shields up', { SHIELDS: { active: true, cooldown: 0, integrity: 100 } }, AlertState.GREEN],
      ['cloaked', { SHIELDS: { active: false, cooldown: 0, integrity: 100 }, CLOAK: { active: true, cooldown: 0, integrity: 100 } }, AlertState.GREEN],
      ['yellow alert', { SHIELDS: { active: false, cooldown: 0, integrity: 100 } }, AlertState.YELLOW],
    ])('hides repair for a damaged hull while %s', async (_label, systems, alertState) => {
      const { service, ship } = detailService();
      Object.assign(ship, { hull: 10, runtimeSystems: systems, alertState });

      const { actions } = await service.getDetails(2, 1);

      expect(actions?.repair?.available).toBe(false);
    });
  });

  it('activates only a concrete Astrometrie-Labor after charging one EPS and requiring both sensors', async () => {
    const { service, ship } = createService();
    ship.modules = [
      {
        moduleType: 'Astrometrie-Labor',
        category: 'SPECIAL',
        isActive: false,
        integrity: 100,
      } as never,
    ];
    ship.runtimeSystems = {
      ASTROMETRY_LAB: { active: false, cooldown: 0, integrity: 100 },
      SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
      LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
    };

    (
      service as any
    ).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(1);

    await service.toggleSystem(2, 1, 'ASTROMETRY_LAB', true);

    expect(ship.energy).toBe(19);
    expect((ship.runtimeSystems as any).ASTROMETRY_LAB.active).toBe(true);
    expect(ship.lssMode).toBe('CARTOGRAPHY');

    await service.toggleSystem(2, 1, 'ASTROMETRY_LAB', false);
    expect(ship.lssMode).toBe('DISABLED');

    // Another view the player picked meanwhile stays.
    await service.toggleSystem(2, 1, 'ASTROMETRY_LAB', true);
    ship.lssMode = 'FRONT';
    await service.toggleSystem(2, 1, 'ASTROMETRY_LAB', false);
    expect(ship.lssMode).toBe('FRONT');
  });

  describe('weapons while unalerted (STU isUnalerted)', () => {
    const armed = (withComputer: boolean) => {
      const ctx = createService();
      const off = () => ({ active: false, cooldown: 0, integrity: 100 });
      ctx.ship.runtimeSystems = {
        EPS: { ...off(), active: true },
        WEAPONS: off(),
        TORPEDO_BANK: off(),
        ...(withComputer ? { COMPUTER: { ...off(), active: true } } : {}),
      };
      // The fixture's runtime mock always adds a computer; use the stored systems as-is.
      (ctx.service as any).spacecraftRuntimeStateService.initialize = jest.fn(
        (value: { runtimeSystems: object }) => value.runtimeSystems,
      );
      (ctx.service as any).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(1);
      return ctx;
    };

    it.each([
      ['WEAPONS', 'Strahlenwaffe'],
      ['TORPEDO_BANK', 'Projektilwaffe'],
    ] as const)('rejects %s on green alert with the STU message', async (key, label) => {
      const { service, ship } = armed(true);

      await expect(service.toggleSystem(2, 1, key, true)).rejects.toThrow(
        `Falke: System ${label} konnte nicht aktiviert werden, weil die Alarmstufe Grün ist`,
      );
      expect((ship.runtimeSystems as any)[key]?.active).not.toBe(true);
    });

    it('rejects weapons without a computer even on yellow alert', async () => {
      const { service, ship } = armed(false);
      ship.alertState = AlertState.YELLOW;

      await expect(service.toggleSystem(2, 1, 'WEAPONS', true)).rejects.toThrow(
        'weil die Alarmstufe Grün ist',
      );
    });

    it('requires loaded ammunition to activate the launcher', async () => {
      const { service, ship } = armed(true);
      ship.alertState = AlertState.YELLOW;
      const storage = [{ isActive: false, amount: 5 }];
      Object.assign(service, { spacecraftTorpedoService: { getStorage: async () => storage } });
      await expect(service.toggleSystem(2, 1, 'TORPEDO_BANK', true)).rejects.toThrow('Torpedos');
      storage[0].isActive = true;
      await service.toggleSystem(2, 1, 'TORPEDO_BANK', true);
      expect(ship.energy).toBe(19);
    });

    it('activates weapons on yellow alert with a computer', async () => {
      const { service, ship } = armed(true);
      ship.alertState = AlertState.YELLOW;

      await service.toggleSystem(2, 1, 'WEAPONS', true);

      expect((ship.runtimeSystems as any).WEAPONS.active).toBe(true);
    });
  });

  it('charges 30 EPS to activate the Subraumfeldsensoren and blocks it while cloaked', async () => {
    const { service, ship } = createService();
    ship.energy = 100;
    ship.modules = [
      {
        moduleType: 'Subraumfeldsensoren',
        category: 'SPECIAL',
        isActive: false,
        integrity: 100,
      } as never,
    ];
    ship.runtimeSystems = {
      SUBSPACE_SCANNER: { active: false, cooldown: 0, integrity: 100 },
      CLOAK: { active: false, cooldown: 0, integrity: 100 },
    };
    (service as any).userRepo = {
      findOneBy: jest.fn(async () => ({ id: 1, faction: 'GALACTIC_EMPIRE' })),
    };
    (
      service as any
    ).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(1);

    await service.toggleSystem(2, 1, 'SUBSPACE_SCANNER', true);

    expect(ship.energy).toBe(70);
    expect((ship.runtimeSystems as any).SUBSPACE_SCANNER.active).toBe(true);
    await service.toggleSystem(2, 1, 'SUBSPACE_SCANNER', true);
    expect(ship.energy).toBe(70);

    (ship.runtimeSystems as any).SUBSPACE_SCANNER.active = false;
    (ship.runtimeSystems as any).CLOAK.active = true;
    await expect(
      service.toggleSystem(2, 1, 'SUBSPACE_SCANNER', true),
    ).rejects.toThrow('Tarnung');
  });

  it('charges one EPS once for tachyon activation, permits cloak, and rejects insufficient EPS', async () => {
    const { service, ship } = createService();
    ship.energy = 1;
    ship.modules = [{ category: 'SPECIAL', moduleType: 'Gravitationswellenscanner', isActive: true, integrity: 100 } as never];
    ship.runtimeSystems = { TACHYON_SCANNER: { active: false, integrity: 100, cooldown: 0 }, CLOAK: { active: true, integrity: 100, cooldown: 0 } };
    (service as any).userRepo = { findOneBy: jest.fn(async () => ({ faction: 'GALACTIC_EMPIRE' })) };
    (service as any).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(1);
    await service.toggleSystem(2, 1, 'TACHYON_SCANNER', true);
    expect(ship.energy).toBe(0);
    await service.toggleSystem(2, 1, 'TACHYON_SCANNER', true);
    expect(ship.energy).toBe(0);
    await service.toggleSystem(2, 1, 'TACHYON_SCANNER', false);
    await expect(service.toggleSystem(2, 1, 'TACHYON_SCANNER', true)).rejects.toThrow('Nicht genug Energie');
    expect((ship.runtimeSystems as any).TACHYON_SCANNER.active).toBe(false);
  });

  it.each(['SHORT_RANGE_SENSORS', 'LONG_RANGE_SENSORS'] as const)(
    'resets a running cartography finalization when %s is deactivated',
    async (systemKey) => {
      const { service, ship } = createService();
      ship.runtimeSystems = {
        ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
        SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
      };

      await service.toggleSystem(2, 1, systemKey, false);
      expect((ship.runtimeSystems as any).ASTROMETRY_LAB.active).toBe(false);

      expect(
        (service as any).cartographyPlanService.resetFinishingForSpacecraft,
      ).toHaveBeenCalledWith(2);
      expect((service as any).messagingService.sendSystem).toHaveBeenCalledWith(
        1,
        expect.stringContaining('abgebrochen'),
        'cartography-finalization-aborted:2',
        undefined,
        { kind: MessageTargetKind.SPACECRAFT, id: 2 },
      );
    },
  );

  it('rejects laboratory activation when its required sensors are not active', async () => {
    const { service, ship } = createService();
    ship.runtimeSystems = {
      ASTROMETRY_LAB: { active: false, cooldown: 0, integrity: 100 },
      SHORT_RANGE_SENSORS: { active: false, cooldown: 0, integrity: 100 },
      LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
    };

    await expect(
      service.toggleSystem(2, 1, 'ASTROMETRY_LAB', true),
    ).rejects.toThrow(
      'Astrometrie-Labor benötigt aktive intakte Kurz- und Langstreckensensoren',
    );
  });

  it('blocks cartography finalization while the ship is in standby', async () => {
    const { service, ship } = createService();
    ship.operatingMode = SpacecraftOperatingMode.STANDBY;
    Object.assign(ship, {
      location: {
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 1, sy: 1 },
      },
    });

    await expect(service.startCartographyFinalization(2, 1)).rejects.toThrow(
      'Kartographie-Finalisierung ist in Bereitschaft nicht möglich',
    );
  });

  it('allows Icarus sensor activation without crew when STU crew requirement is zero', async () => {
    const { service, ship } = createService();
    ship.crew = 0;
    Object.assign(ship, { crewRequired: 0 });
    ship.modules = [
      {
        moduleType: 'Sensorphalanx',
        category: 'SENSORS',
        level: 1,
        isActive: true,
        integrity: 100,
      } as never,
    ];
    ship.runtimeSystems = {
      LONG_RANGE_SENSORS: { active: false, cooldown: 0, integrity: 100 },
    };
    (
      service as any
    ).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(0);
    (service as any).spacecraftCrewService.getRequiredCrew.mockImplementation(
      async (candidate: any) => candidate.crewRequired,
    );

    await expect(
      service.toggleSystem(2, 1, 'LONG_RANGE_SENSORS', true),
    ).resolves.toEqual(expect.objectContaining({ systems: expect.anything() }));
  });

  describe('cloak', () => {
    const cloakShip = (faction: string | null = 'GALACTIC_EMPIRE') => {
      const { service, ship } = createService();
      ship.modules = [
        {
          moduleType: 'Tarnvorrichtung',
          category: 'SPECIAL',
          isActive: false,
          integrity: 100,
        } as never,
      ];
      ship.runtimeSystems = {
        CLOAK: { active: false, cooldown: 0, integrity: 100 },
        SHIELDS: { active: true, cooldown: 0, integrity: 100 },
        WEAPONS: { active: true, cooldown: 0, integrity: 100 },
        TORPEDO_BANK: { active: true, cooldown: 0, integrity: 100 },
        ASTROMETRY_LAB: { active: true, cooldown: 0, integrity: 100 },
      };
      (ship as any).dockedAtId = 9;
      (service as any).userRepo = {
        findOneBy: jest.fn(async () => ({ id: 1, faction })),
      };
      (
        service as any
      ).spacecraftCrewService.getAssignedCrewCount.mockResolvedValue(1);
      return { service, ship: ship as any };
    };

    it.each(['TRACTOR_BEAM', 'SUBSPACE_SCANNER'])('refuses cloak with active %s', async key => {
      const { service, ship } = cloakShip();
      ship.runtimeSystems[key] = { active: true, integrity: 100, cooldown: 0 };
      await expect(service.toggleSystem(2, 1, 'CLOAK', true)).rejects.toThrow(/Traktor|Subraum/);
      expect(ship).toMatchObject({ dockedAtId: 9, energy: 20 });
    });

    it('shuts down shields, weapons and the laboratory, undocks and charges EPS', async () => {
      const { service, ship } = cloakShip();

      await service.toggleSystem(2, 1, 'CLOAK', true);

      expect(ship.runtimeSystems.CLOAK.active).toBe(true);
      for (const key of ['SHIELDS', 'WEAPONS', 'TORPEDO_BANK', 'ASTROMETRY_LAB']) {
        expect(ship.runtimeSystems[key].active).toBe(false);
      }
      expect(ship.dockedAtId).toBeNull();
      expect(ship.energy).toBe(10);
      expect(
        (service as any).cartographyPlanService.resetFinishingForSpacecraft,
      ).toHaveBeenCalledWith(2);
    });

    it('refuses activation for the Rebel Alliance and deactivates stored cloaks', async () => {
      const { service, ship } = cloakShip('REBEL_ALLIANCE');
      ship.runtimeSystems.CLOAK.active = true;

      await expect(service.toggleSystem(2, 1, 'CLOAK', true)).rejects.toThrow(
        'Galaktischen Imperium vorbehalten',
      );
      await service.toggleSystem(2, 1, 'SHIELDS', false);

      expect(ship.runtimeSystems.CLOAK.active).toBe(false);
    });

    it('refuses activation under red alert and without EPS', async () => {
      const { service, ship } = cloakShip();
      ship.alertState = AlertState.RED;
      await expect(service.toggleSystem(2, 1, 'CLOAK', true)).rejects.toThrow(
        'Alarmstufe Rot',
      );
      ship.alertState = AlertState.GREEN;
      ship.energy = 9;
      await expect(service.toggleSystem(2, 1, 'CLOAK', true)).rejects.toThrow(
        'Nicht genug Energie',
      );
    });

    it.each(['SHIELDS', 'WEAPONS', 'TORPEDO_BANK', 'ASTROMETRY_LAB'] as const)(
      'refuses %s activation while cloaked',
      async (key) => {
        const { service, ship } = cloakShip();
        ship.runtimeSystems.CLOAK.active = true;
        ship.runtimeSystems[key].active = false;

        await expect(service.toggleSystem(2, 1, key, true)).rejects.toThrow(
          'Tarnung',
        );
      },
    );
  });

  describe.each(['SYSTEM', 'GALAXY'])('cloak counts in %s LSS', (scope) => {
    afterEach(() => jest.useRealTimers());

    it('counts foreign cloaks only during detection without revealing ship details', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-11-16T12:00:00Z'));
      const { service, ship } = createService();
      // getLocalMap loads the viewer faction for the faction-coloured map signals.
      (service as any).userRepo = { findOne: jest.fn(async () => ({ id: 1, faction: 'REBEL_ALLIANCE' })) };
      const location = (x: number) => scope === 'SYSTEM'
        ? { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 1, sx: x, sy: 1, starSystem: { maxX: 5, maxY: 5 } } }
        : { kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: x, cy: 1 } };
      const fields = [1, 2].map((x) => ({ id: x, sx: x, sy: 1, cx: x, cy: 1, fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Raum' } }));
      const cloaked = { id: 8, name: 'Geheim', userId: 5, location: location(2), runtimeSystems: { CLOAK: { active: true } } };
      const query = (rows: unknown[]) => {
        const builder: any = { getMany: jest.fn(async () => rows), getRawMany: jest.fn(async () => []) };
        for (const method of ['leftJoinAndSelect', 'leftJoin', 'innerJoin', 'select', 'addSelect', 'where', 'andWhere', 'orderBy', 'addOrderBy']) builder[method] = jest.fn(() => builder);
        return builder;
      };
      Object.assign(ship, { locationId: 42, location: location(1), status: 'IDLE', runtimeSystems: {
        LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        TACHYON_SCANNER: { active: true, cooldown: 0, integrity: 100, lastScanAt: Date.now(), lastScanLocationId: 42 },
      } });
      Object.assign(service as any, {
        shipRepo: { findOne: jest.fn(async () => ship), createQueryBuilder: () => query([cloaked]) },
        systemFieldRepo: { createQueryBuilder: () => query(fields) },
        galaxyFieldRepo: { createQueryBuilder: () => query(fields) },
        objectRepo: { createQueryBuilder: () => query([]) },
        layerRepo: { findOneBy: jest.fn(async () => ({ width: 5, height: 5 })) },
        dataSource: { getRepository: () => ({ createQueryBuilder: () => query([]) }) },
        getSensorRange: jest.fn(async () => 3),
        buildLocalMapContext: jest.fn(async () => ({})),
      });
      const detected = await service.getLocalMap(2, 1);
      expect(detected.overlays.signatures).toContainEqual(expect.objectContaining({ x: 2, y: 1, state: 'COUNT', count: 1 }));
      expect(detected.ships).toEqual([]);
      expect(JSON.stringify(detected)).not.toContain('Geheim');
      jest.advanceTimersByTime(300_000);
      const expired = await service.getLocalMap(2, 1);
      expect(expired.overlays.signatures).not.toContainEqual(expect.objectContaining({ x: 2, y: 1, state: 'COUNT', count: 1 }));
      expect(expired.tachyonScanExpiresAt).toBeNull();
    });
  });

  it('shows mission targets only on fields the LSS see right now', async () => {
    const { service, ship } = createService();
    const fields = [1, 2, 3].map((x) => ({
      id: x, sx: x, sy: 1, effects: x === 2 ? ['LSS_BLOCKADE'] : null, fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Raum' },
    }));
    const query = (rows: unknown[]) => {
      const builder: any = { getMany: jest.fn(async () => rows), getRawMany: jest.fn(async () => []) };
      for (const method of ['leftJoinAndSelect', 'leftJoin', 'innerJoin', 'select', 'addSelect', 'where', 'andWhere', 'orderBy', 'addOrderBy']) builder[method] = jest.fn(() => builder);
      return builder;
    };
    Object.assign(ship, { status: 'IDLE', runtimeSystems: { LONG_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 } },
      location: { kind: 'SYSTEM_FIELD', systemField: { starSystemId: 226, sx: 1, sy: 1, starSystem: { maxX: 9, maxY: 9 } } } });
    Object.assign(service as any, {
      userRepo: { findOne: jest.fn(async () => ({ id: 1, faction: 'REBEL_ALLIANCE' })) },
      shipRepo: { findOne: jest.fn(async () => ship), createQueryBuilder: () => query([]) },
      systemFieldRepo: { createQueryBuilder: () => query(fields) },
      objectRepo: { createQueryBuilder: () => query([]) },
      dataSource: { getRepository: () => ({ createQueryBuilder: () => query([]) }) },
      getSensorRange: jest.fn(async () => 2),
      buildLocalMapContext: jest.fn(async () => ({})),
    });
    const target = (x: number) => ({ x, y: 1 });
    const source = jest.fn(async () => [1, 2, 3, 7].map(target));
    service.registerMissionTargetSource(source);

    // 2 is a sensor blockade, 3 lies behind it, 7 is out of range.
    const map = await service.getLocalMap(2, 1);
    expect(source).toHaveBeenCalledWith(1, 226);
    expect('missionTargets' in map && map.missionTargets).toEqual([target(1)]);
  });

  it('shows detected NBS contacts only until expiry and offers only the attack action', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-16T12:00:00Z'));
    try {
      const { service, ship } = createService();
      const location = { id: 100, kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: 1, cy: 1 } };
      Object.assign(ship, { locationId: 100, location, runtimeSystems: {
        TACHYON_SCANNER: { active: true, cooldown: 0, integrity: 100, lastScanAt: Date.now(), lastScanLocationId: 100 },
      } });
      const target = { id: 8, userId: 5, name: 'Getarnt', kind: 'SHIP', status: 'IDLE', locationId: 100, location, runtimeSystems: { CLOAK: { active: true } } };
      const query: any = { getMany: jest.fn(async () => [target]) };
      for (const method of ['leftJoinAndSelect', 'where', 'andWhere', 'leftJoin']) query[method] = jest.fn(() => query);
      (service as any).shipRepo.createQueryBuilder = jest.fn(() => query);
      (service as any).dataSource = { getRepository: () => ({ createQueryBuilder: () => ({ ...query, getMany: async () => [] }), find: async () => [] }) };
      (service as any).escapePodService = { listNearby: async () => [] };
      jest.spyOn(service, 'findOne').mockResolvedValue(ship as any);
      const result = await service.getNearby(2, 1);
      expect(result.ships).toHaveLength(1);
      expect(result.ships[0]).toMatchObject({ id: 8, cloaked: true, actions: { attack: true, scan: false, contact: false, transfer: false, energyTransfer: false, boarding: false } });
      jest.advanceTimersByTime(300_000);
      expect((await service.getNearby(2, 1)).ships).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  describe('nearby sensors and cloak', () => {
    it('lists foreign cloaked ships for nobody but their owner', async () => {
      const { service, ship } = createService();
      const query: any = {
        leftJoinAndSelect: jest.fn(() => query),
        where: jest.fn(() => query),
        andWhere: jest.fn(() => query),
        leftJoin: jest.fn(() => query),
        getMany: jest.fn(async () => [
          { id: 7, userId: 5, status: 'IDLE', runtimeSystems: {} },
          {
            id: 8,
            userId: 5,
            status: 'IDLE',
            runtimeSystems: { CLOAK: { active: true } },
          },
          {
            id: 9,
            userId: 1,
            status: 'IDLE',
            runtimeSystems: { CLOAK: { active: true } },
          },
        ]),
      };
      (ship as any).locationId = 100;
      (ship as any).location = {
        id: 100,
        kind: 'GALAXY_FIELD',
        galaxyField: { layerId: 1, cx: 1, cy: 1 },
        systemField: null,
      };
      (service as any).shipRepo.createQueryBuilder = jest.fn(() => query);
      (service as any).dataSource = {
        getRepository: jest.fn(() => ({
          createQueryBuilder: () => ({ ...query, getMany: async () => [] }),
          find: jest.fn(async () => []),
        })),
      };
      (service as any).escapePodService = { listNearby: jest.fn(async () => []) };
      jest.spyOn(service, 'findOne').mockResolvedValue(ship as any);
      const systems = (service as any).spacecraftRuntimeStateService;
      systems.initialize.mockImplementation((value: any) => ({
        SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        ...value.runtimeSystems,
      }));
      const result = await service.getNearby(2, 1);

      expect(result.ships.map((target) => target.id)).toEqual([7, 9]);
    });

    it('groups fleets from visible ships and hints at cloaks without revealing them', async () => {
      const { service, ship } = createService();
      const location = { id: 100, kind: 'GALAXY_FIELD', galaxyField: { layerId: 1, cx: 1, cy: 1 }, systemField: null };
      const fleet = { id: 3, name: 'Rotte', leaderId: 7, sort: 0 };
      const targets = [
        { id: 7, userId: 5, user: { username: 'Andere' }, fleetId: 3, fleet, kind: 'SHIP', status: 'IDLE', locationId: 100, location, runtimeSystems: {}, rpgPlotId: 4 },
        { id: 8, userId: 5, name: 'Geheim', fleetId: 3, fleet, kind: 'SHIP', status: 'IDLE', locationId: 100, location, runtimeSystems: { CLOAK: { active: true } } },
        { id: 9, userId: 5, name: 'Phantom', fleetId: 6, fleet: { id: 6, name: 'Unsichtbar', leaderId: 9 }, kind: 'SHIP', status: 'IDLE', locationId: 100, location, runtimeSystems: { CLOAK: { active: true } } },
      ];
      const query: any = { getMany: jest.fn(async () => targets) };
      for (const method of ['leftJoinAndSelect', 'where', 'andWhere', 'leftJoin']) query[method] = jest.fn(() => query);
      Object.assign(ship, { locationId: 100, location, fleetId: null, kind: 'SHIP', runtimeSystems: {
        SHORT_RANGE_SENSORS: { active: true, cooldown: 0, integrity: 100 },
        TACHYON_SCANNER: { active: true, cooldown: 0, integrity: 100 },
      } });
      (service as any).shipRepo.createQueryBuilder = jest.fn(() => query);
      (service as any).dataSource = {
        getRepository: jest.fn((entity: { name: string }) => ({
          createQueryBuilder: () => ({ ...query, getMany: async () => [] }),
          find: jest.fn(async () =>
            entity.name === 'ShipLogEntry' ? [{ spacecraftId: 7 }]
            : entity.name === 'ColonyOrbitAssignment' ? [{ fleetId: 3, mode: 'DEFEND' }]
            : []),
        })),
      };
      (service as any).escapePodService = { listNearby: jest.fn(async () => []) };
      jest.spyOn(service, 'findOne').mockResolvedValue(ship as any);
      (service as any).spacecraftRuntimeStateService.initialize.mockImplementation((value: any) => value.runtimeSystems);

      const result = await service.getNearby(2, 1);

      expect(result.ships.map((target) => target.id)).toEqual([7]);
      expect(result.ships[0]).toMatchObject({ hasLogBook: true, rpgActive: true });
      expect(result.fleets).toEqual([{ id: 3, name: 'Rotte', leadShipId: 7, username: 'Andere', isOwn: false, visibleShips: 1, defending: true, blocking: false, canJoin: false, canDockFleet: false }]);
      expect(result.cloakedShipsHint).toBe(true);
      expect(JSON.stringify(result)).not.toMatch(/Geheim|Phantom|Unsichtbar/);

      (ship.runtimeSystems as any).TACHYON_SCANNER = { active: true, cooldown: 0, integrity: 100, lastScanAt: Date.now(), lastScanLocationId: 100 } as any;
      const scanning = await service.getNearby(2, 1);
      expect(scanning.cloakedShipsHint).toBe(false);
      expect(scanning.fleets?.find((entry) => entry.id === 3)?.visibleShips).toBe(2);

      (ship.runtimeSystems as any).TACHYON_SCANNER = { active: false, cooldown: 0, integrity: 100 } as any;
      expect((await service.getNearby(2, 1)).cloakedShipsHint).toBe(false);
    });
  });
});
