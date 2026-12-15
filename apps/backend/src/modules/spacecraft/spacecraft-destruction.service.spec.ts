import { leaveFleetOnDestruction } from './fleet-leadership';
jest.mock('./fleet-leadership', () => ({
  leaveFleetOnDestruction: jest.fn(async () => async () => undefined),
}));
jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../faction/entities/faction.entity', () => ({
  FactionEntity: class FactionEntity {},
}));
jest.mock('../starmap/entities/star-system.entity', () => ({
  StarSystem: class StarSystem {},
}));
jest.mock('../starmap/entities/celestial-object.entity', () => ({
  CelestialObject: class CelestialObject {},
}));
jest.mock('../starmap/entities/layer.entity', () => ({
  Layer: class Layer {},
}));
jest.mock('./entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('./entities/fleet.entity', () => ({ Fleet: class Fleet {} }));

jest.mock('./escape-pod.service', () => ({
  EscapePodService: class EscapePodService {},
  isEscapePod: (ship: { shipClass?: { category?: string } }) => ship.shipClass?.category === 'ESCAPE_POD',
}));

import { BadRequestException } from '@nestjs/common';
import { SpacecraftDestructionService, selfDestructCode } from './spacecraft-destruction.service';
import { SpacecraftDestructionCause } from './spacecraft-destruction-cause';

function setup(
  overrides = {},
  assignments: Array<{ crewId: number }> = [{ crewId: 9 }],
) {
  const ship = {
    id: 2,
    userId: 1,
    name: 'Opfer',
    status: 'IN_COMBAT',
    hull: 20,
    hullMax: 100,
    shipClassId: 7,
    shipClass: { name: 'X-Wing Jäger', prestige: 6 },
    locationId: 42,
    location: {
      id: 42,
      kind: 'GALAXY_FIELD',
      galaxyField: { id: 20, layerId: 1, cx: 5, cy: 6 },
    },
    crew: assignments.length,
    fleetId: 4,
    targetSystemId: 8,
    targetX: 9,
    targetY: 10,
    runtimeSystems: {
      SHIELDS: { active: true, cooldown: 0, integrity: 100 },
    } as Record<string, any>,
    ...overrides,
  };
  const distress = { id: 5, spacecraftId: 2, active: true, stoppedAt: null };
  const manager = {
    findOne: jest.fn(async (entity, options) => {
      if (entity.name === 'Spacecraft') return options?.where?.tractoredShipId != null ? null : ship;
      if (entity.name === 'SpaceLocation') return ship.location ?? null;
      if (entity.name === 'ShipDistressSignal') return distress;
      if (entity.name === 'User') return destroyer;
      return null;
    }),
    find: jest.fn(async (entity) =>
      entity.name === 'CrewAssignment' ? assignments : [],
    ),
    save: jest.fn(async (value) => value),
    remove: jest.fn(async () => undefined),
    create: jest.fn((_entity, value) => value),
  };
  const towed = { id: 5, name: 'Beute' };
  const dataSource = {
    transaction: jest.fn(async (work) => work(manager)),
    manager,
    getRepository: jest.fn(() => ({
      findOneBy: jest.fn().mockResolvedValue(ship),
      findOne: jest.fn(async ({ where }) => (where.id === towed.id ? towed : null)),
    })),
  };
  const transitions = { reactInPlace: jest.fn(async () => []) };
  const runtime = { initialize: jest.fn((value) => value.runtimeSystems) };
  const gateway = { emitToUser: jest.fn(), emitToAll: jest.fn() };
  const messaging = { sendSystem: jest.fn(async () => undefined), sendFromPlayer: jest.fn(async () => undefined) };
  const gameEvents = { recordSpacecraft: jest.fn(async () => undefined) };
  const destroyer = { id: 9, username: 'Sieger' };
  const prestige = { change: jest.fn(async () => undefined) };
  const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
  const escapePods = {
    launchForShip: jest.fn(async (_manager: unknown, value: any) =>
      value.crew > 0
        ? { crewCount: value.crew, line: '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!' }
        : null,
    ),
  };
  const trackerService = {
    clearTrackingTarget: jest.fn(async () => undefined),
  };
  const playerTradePosts = {
    destroyForStation: jest.fn(async () => [{ commodityId: 800000353, amount: 3 }, { commodityId: 9, amount: 4 }]),
  };
  const gameData = {
    // 999 stands for a non-beamable commodity such as a stored shuttle.
    getCommodity: jest.fn((id: number) => ({ id, isBeamable: id !== 999 })),
    getAllFabricationItems: jest.fn(() => [
      {
        queueType: 'MODULE',
        moduleType: 'LASER_CANNON',
        shipyardType: 'ENERGY_WEAPON',
        moduleLevel: 1,
        outputCommodityId: 10_101,
      },
      {
        queueType: 'MODULE',
        moduleType: 'SHIELD_GENERATOR',
        shipyardType: 'SHIELD',
        moduleLevel: 1,
        outputCommodityId: 10_201,
      },
      ...['SENSOR', 'REACTOR'].map((moduleType, index) => ({
        queueType: 'MODULE',
        moduleType,
        shipyardType: moduleType,
        moduleLevel: 1,
        outputCommodityId: 10_301 + index,
      })),
    ]),
  };
  return {
    service: new SpacecraftDestructionService(
      dataSource as any,
      runtime as any,
      gateway as any,
      messaging as any,
      gameEvents as any,
      prestige as any,
      gameData as any,
      crewEnhancement as any,
      escapePods as any,
      undefined,
      trackerService as any,
      playerTradePosts as never,
      undefined,
      undefined,
      transitions as never,
    ),
    transitions,
    towed,
    escapePods,
    playerTradePosts,
    ship,
    distress,
    manager,
    gateway,
    messaging,
    prestige,
    gameEvents,
    crewEnhancement,
  };
}

const wreckOf = (manager: { save: jest.Mock }) =>
  manager.save.mock.calls.map(([value]) => value).find((value) => Array.isArray(value?.modules));

describe('SpacecraftDestructionService', () => {
  it('destroys through an anomaly inside the caller transaction and notifies after commit', async () => {
    const { service, manager, escapePods, gateway, ship } = setup();
    const afterCommit: Array<() => void> = [];

    await service.destroyInManager(manager as never, ship.id, 'ANOMALY', {
      manager: manager as never,
      afterCommit,
    });

    expect(escapePods.launchForShip).toHaveBeenCalledWith(
      manager,
      ship,
    );
    expect(manager.remove).toHaveBeenCalledWith(ship);
    expect(gateway.emitToUser).not.toHaveBeenCalled();
    afterCommit.forEach((notify) => notify());
    expect(gateway.emitToUser).toHaveBeenCalledWith(1, expect.anything(), {
      shipId: 2,
      type: 'DESTROYED',
      detail: 'Durch eine Anomalie zerstört',
    });
  });

  it('hands over the fleet before the destroyed row is removed', async () => {
    const leave = jest.mocked(leaveFleetOnDestruction);
    leave.mockClear();
    let fleetAtHandover: number | null | undefined;
    leave.mockImplementationOnce(async (_manager, value) => {
      fleetAtHandover = value.fleetId;
      return async () => undefined;
    });
    {
      const { service, manager, ship } = setup();
      ship.fleetId = 7;

      await service.destroyInManager(manager as never, ship.id, 'ANOMALY', {
        manager: manager as never,
        afterCommit: [],
      });

      expect(leave).toHaveBeenCalledWith(manager, expect.objectContaining({ id: ship.id }), undefined);
      expect(fleetAtHandover).toBe(7);
      const removal = (manager.remove.mock.calls as unknown[][]).findIndex(([value]) => value === ship);
      expect(leave.mock.invocationCallOrder[0]).toBeLessThan(
        manager.remove.mock.invocationCallOrder[removal],
      );
    }
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('runs the alert check for a ship released from a puller in hyperspace (%s) like STU SelfDestruct', async (warped, checks) => {
    const { service, transitions, towed } = setup({
      tractoredShipId: 5,
      runtimeSystems: { WARPDRIVE: { active: warped, cooldown: 0, integrity: 100 } },
    });

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    expect(transitions.reactInPlace).toHaveBeenCalledTimes(checks);
    if (checks) expect(transitions.reactInPlace).toHaveBeenCalledWith(towed);
  });

  it('derives the STU confirmation code from the ship name', () => {
    expect(selfDestructCode('Opfer')).toBe('5b0e56'); // md5('Opfer') starts with 5b0e56
  });

  it('refuses a wrong confirmation code and keeps the ship', async () => {
    const { service, ship } = setup();
    await expect(service.selfDestruct(2, 1, 'falsch')).rejects.toThrow(
      'Der Selbstzerstörungscode war fehlerhaft',
    );
    expect(ship.status).not.toBe('DESTROYED');
  });

  it('accepts the code with surrounding spaces like STU trim()', async () => {
    const { service } = setup();
    const result = await service.selfDestruct(2, 1, ` ${selfDestructCode('Opfer')} `);
    expect(result.alreadyDestroyed).toBe(false);
  });

  it('replaces a crewed ship with a wreck at its current field', async () => {
    const { service, ship, distress, manager, escapePods } =
      setup();
    const result = await service.selfDestruct(2, 1, selfDestructCode('Opfer'));
    expect(result).toEqual({
      spacecraftId: 2,
      status: 'DESTROYED',
      alreadyDestroyed: false,
    });
    expect(ship).toMatchObject({
      status: 'DESTROYED',
      hull: 0,
      fleetId: null,
    });
    expect(ship.runtimeSystems.SHIELDS.active).toBe(false);
    expect(distress.active).toBe(false);
    expect(escapePods.launchForShip).toHaveBeenCalledWith(
      manager,
      ship,
    );
    expect(manager.remove).not.toHaveBeenCalledWith([{ crewId: 9 }]);
    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        formerShipClassId: 7,
        locationId: 42,
        location: ship.location,
        hull: 5,
        crewCount: 0,
      }),
    );
    expect(manager.remove).toHaveBeenCalledWith(ship);
  });

  it('turns the trade post of a destroyed station into salvage on its wreck (tmw-T12c)', async () => {
    const { service, ship, manager, playerTradePosts } = setup({ kind: 'STATION' });
    (manager.find as jest.Mock).mockImplementation(async (entity) =>
      entity.name === 'CargoItem' ? [{ commodityId: 800000353, amount: 2 }] : entity.name === 'CrewAssignment' ? [{ crewId: 9 }] : [],
    );

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(playerTradePosts.destroyForStation).toHaveBeenCalledWith(
      manager,
      ship,
      expect.objectContaining({ manager, afterCommit: expect.any(Array) }),
    );
    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        cargo: [
          { commodityId: 800000353, amount: 5 },
          { commodityId: 9, amount: 4 },
        ],
      }),
    );
  });

  it('leaves trade posts alone when a ship is destroyed', async () => {
    const { service, ship, playerTradePosts } = setup();

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(playerTradePosts.destroyForStation).not.toHaveBeenCalled();
  });

  it('clears trackers that point to a destroyed ship', async () => {
    const { service, ship } = setup();
    const trackerService = (service as any).trackerService;

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(trackerService.clearTrackingTarget).toHaveBeenCalledWith(
      expect.anything(),
      ship.id,
    );
  });

  it('releases tractor beams involving a destroyed ship', async () => {
    const { service, ship, manager } = setup({ tractoredShipId: 3 });
    const puller = { id: 4, userId: 5, name: 'Zieher', status: 'IDLE', tractoredShipId: ship.id, runtimeSystems: {} };
    (manager.findOne as jest.Mock).mockImplementation(async (entity, options) => {
      if (entity.name === 'Spacecraft' && options.where.id === ship.id) return ship;
      if (entity.name === 'Spacecraft' && options.where.tractoredShipId === ship.id)
        return puller;
      if (entity.name === 'SpaceLocation') return ship.location;
      if (entity.name === 'ShipDistressSignal') return null;
      return null;
    });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect((ship as typeof ship & { tractoredShipId: number | null }).tractoredShipId).toBeNull();
    expect(puller.tractoredShipId).toBeNull();
    expect(manager.save).toHaveBeenCalledWith(puller);
  });

  it('tells the held ship owner that the destroyed puller let go (STU TractorBeamShipSystem::handleDestruction)', async () => {
    const { service, ship, manager, messaging } = setup({ tractoredShipId: 3 });
    const held = { id: 3, userId: 8, name: 'Beute' };
    (manager.findOne as jest.Mock).mockImplementation(async (entity, options) => {
      if (entity.name === 'Spacecraft' && options.where.id === ship.id) return ship;
      if (entity.name === 'Spacecraft' && options.where.id === held.id) return held;
      if (entity.name === 'SpaceLocation') return ship.location;
      return null;
    });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      1,
      8,
      'Der auf die Beute gerichtete Traktorstrahl wurde in Sektor 5|6 deaktiviert',
      'SHIP',
    );
  });

  it('tells the tractoring owner that the held ship was destroyed (STU ClearTractoringBeam)', async () => {
    const { service, ship, manager, messaging } = setup();
    const puller = { id: 4, userId: 5, name: 'Zieher', status: 'IDLE', tractoredShipId: ship.id, runtimeSystems: {} };
    (manager.findOne as jest.Mock).mockImplementation(async (entity, options) => {
      if (entity.name === 'Spacecraft' && options.where.id === ship.id) return ship;
      if (entity.name === 'Spacecraft' && options.where.tractoredShipId === ship.id) return puller;
      if (entity.name === 'SpaceLocation') return ship.location;
      return null;
    });

    await service.destroyFromCombat(ship.id, { userId: 9, name: 'Rächer' });

    expect(messaging.sendSystem).toHaveBeenCalledWith(
      5,
      'Die im Traktorstrahl der Zieher befindliche Opfer wurde zerstört',
      undefined,
      'SHIP',
      { kind: 'SPACECRAFT', id: 4 },
    );
  });

  it('sends the destroyer a system message with the red value only for negative prestige (STU PrestigeGain)', async () => {
    const { service, manager, prestige, messaging } = setup({
      shipClass: { name: 'Frachter', prestige: -3 },
    });

    await service.destroyFromCombat(2, { userId: 9, name: 'Rächer' });

    expect(prestige.change).toHaveBeenCalledWith(
      9,
      -3,
      '-3 Ansehen erhalten für die Zerstörung von: Frachter',
      manager,
    );
    expect(messaging.sendSystem).toHaveBeenCalledWith(
      9,
      '[b][color=red]-3[/color][/b] Ansehen erhalten für die Zerstörung von: Frachter',
    );
  });

  it('sends no prestige message for a positive gain', async () => {
    const { service, messaging } = setup();

    await service.destroyFromCombat(2, { userId: 9, name: 'Rächer' });

    expect(messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('awards combat prestige and stores half of the intact modules', async () => {
    const { service, manager, prestige } = setup({
      shipClass: { name: 'X-Wing Jäger', prestige: 6 },
    });
    (manager.find as jest.Mock).mockImplementation(async (entity) => {
      if (entity.name === 'SpacecraftModule') {
        return [
          {
            id: 1,
            moduleType: 'LASER_CANNON',
            category: 'ENERGY_WEAPON',
            level: 1,
            integrity: 100,
          },
          {
            id: 2,
            moduleType: 'SHIELD_GENERATOR',
            category: 'SHIELD',
            level: 1,
            integrity: 40,
          },
          {
            id: 3,
            moduleType: 'BROKEN',
            category: 'SHIELD',
            level: 1,
            integrity: 0,
          },
        ];
      }
      return [];
    });

    await service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' });

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        modules: [
          expect.objectContaining({
            commodityId: expect.any(Number),
            amount: 1,
          }),
        ],
      }),
    );
    // STU `LeaveIntactModules`: only fully intact modules count, so the damaged shield never drops.
    expect(wreckOf(manager).modules).toEqual([{ commodityId: 10_101, amount: 1 }]);
    expect(prestige.change).toHaveBeenCalledWith(
      9,
      6,
      '6 Ansehen erhalten für die Zerstörung von: X-Wing Jäger',
      manager,
    );
  });

  const laser = { moduleType: 'LASER_CANNON', category: 'ENERGY_WEAPON', level: 1, integrity: 100 };
  const shield = { moduleType: 'SHIELD_GENERATOR', category: 'SHIELD', level: 1, integrity: 100 };
  const withRows = (manager: { find: jest.Mock }, rows: Record<string, unknown[]>) =>
    manager.find.mockImplementation(async (entity: { name: string }) => rows[entity.name] ?? []);

  it('leaves only beamable cargo and no torpedoes on the wreck (STU TransformToTrumfield, ClearTorpedo)', async () => {
    const { service, ship, manager } = setup();
    withRows(manager as never, {
      CargoItem: [{ commodityId: 800000353, amount: 2 }, { commodityId: 999, amount: 1 }],
      SpacecraftTorpedoStorage: [{ torpedoTypeId: 1, commodityId: 30, amount: 4 }],
    });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(wreckOf(manager)).toMatchObject({ cargo: [{ commodityId: 800000353, amount: 2 }], torpedoes: [] });
  });

  it('counts the same module once', async () => {
    const { service, ship, manager } = setup();
    withRows(manager as never, { SpacecraftModule: [laser, { ...laser }] });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(wreckOf(manager).modules).toEqual([{ commodityId: 10_101, amount: 1 }]);
  });

  it('leaves no modules for a shuttle', async () => {
    const { service, ship, manager } = setup({ shipClass: { name: 'Shuttle', prestige: 0, role: 'SHUTTLE' } });
    withRows(manager as never, { SpacecraftModule: [laser, shield] });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(wreckOf(manager).modules).toEqual([]);
  });

  it('leaves at most one module for a pirate ship', async () => {
    const fourModules = [laser, shield, ...['SENSOR', 'REACTOR'].map((type) => ({ ...laser, moduleType: type, category: type }))];
    const { service, ship, manager } = setup();
    withRows(manager as never, { SpacecraftModule: fourModules });
    const findOne = manager.findOne.getMockImplementation()!;
    (manager.findOne as jest.Mock).mockImplementation(async (entity, options) =>
      entity.name === 'User' ? { id: ship.userId, npcKey: 'PIRATES' } : findOne(entity, options),
    );
    await service.destroyFromCombat(ship.id, { userId: 9, name: 'Rächer' });
    expect(wreckOf(manager).modules).toHaveLength(1);

    const regular = setup();
    withRows(regular.manager as never, { SpacecraftModule: fourModules });
    await regular.service.destroyFromCombat(regular.ship.id, { userId: 9, name: 'Rächer' });
    expect(wreckOf(regular.manager).modules).toHaveLength(2);
  });

  it('tells owners of ships docked at a destroyed station that they were undocked (STU ShipUndocking)', async () => {
    const { service, ship, manager, messaging } = setup({ kind: 'STATION', name: 'Basis' });
    withRows(manager as never, {
      CrewAssignment: [{ crewId: 9 }],
      Spacecraft: [{ id: 30, userId: 8, name: 'Gast', kind: 'SHIP' }],
    });

    await service.selfDestruct(ship.id, ship.userId, selfDestructCode(ship.name));

    expect(manager.find).toHaveBeenCalledWith(expect.anything(), { where: { dockedAtId: ship.id } });
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      1,
      8,
      'Die Gast wurde von der Basis abgedockt',
      'SHIP',
      { kind: 'SPACECRAFT', id: 30 },
    );
  });

  it('records the STU history text with sector and destroyer ship at the ship position', async () => {
    const { service, gameEvents, manager } = setup();

    await service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' });

    expect(gameEvents.recordSpacecraft).toHaveBeenCalledWith(
      'Die Opfer (X-Wing Jäger) wurde in Sektor 5|6 von der Rächer zerstört',
      expect.objectContaining({
        id: 2,
        location: expect.objectContaining({ galaxyField: expect.objectContaining({ cx: 5, cy: 6 }) }),
      }),
      manager,
    );
  });

  it('prefixes the history text by alert cause and names the system sector', async () => {
    const { service, gameEvents } = setup({ location: undefined });
    const systemLocation = {
      id: 42,
      kind: 'SYSTEM_FIELD',
      systemField: { starSystemId: 8, sx: 3, sy: 4, starSystem: { name: 'Yavin' } },
    };
    const { manager } = (service as any).dataSource;
    const findOne = manager.findOne.getMockImplementation();
    manager.findOne.mockImplementation(async (entity: { name: string }, options: unknown) =>
      entity.name === 'SpaceLocation' ? systemLocation : findOne(entity, options),
    );

    await service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' }, SpacecraftDestructionCause.ALERT_RED);

    expect(gameEvents.recordSpacecraft).toHaveBeenCalledWith(
      '[b][color=red]Alarm Rot:[/color][/b] Die Opfer (X-Wing Jäger) wurde in Sektor 3|4 (Yavin-System) von der Rächer zerstört',
      expect.objectContaining({ location: systemLocation }),
      expect.anything(),
    );
  });

  it('gives the destroying ship prestige x 100 percent crew experience', async () => {
    const { service, manager, crewEnhancement } = setup();

    await service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' });

    expect(crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(11, 'SPACECRAFT_DESTRUCTION', manager, 600);
  });

  it('gives no crew experience for a hull without prestige or without a destroying ship', async () => {
    const zero = setup({ shipClass: { name: 'Shuttle', prestige: 0 } });
    await zero.service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' });
    expect(zero.crewEnhancement.enhanceSpacecraft).not.toHaveBeenCalled();

    const noShip = setup();
    await noShip.service.destroyFromCombat(2, { userId: 9, name: 'Kolonie' });
    expect(noShip.crewEnhancement.enhanceSpacecraft).not.toHaveBeenCalled();
  });

  it('reports the evacuation for the combat log instead of a system message', async () => {
    const crewed = setup();
    await expect(crewed.service.destroyFromCombat(2, { userId: 9, shipId: 11, name: 'Rächer' })).resolves.toEqual([
      '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!',
    ]);
    expect(crewed.messaging.sendSystem).not.toHaveBeenCalled();

    const empty = setup({ crew: 0 }, []);
    await expect(empty.service.destroyFromCombat(2)).resolves.toEqual([]);
  });

  it('records anomaly and field damage destructions in the history', async () => {
    const anomaly = setup();
    await anomaly.service.destroyInManager(anomaly.manager as never, 2, 'ANOMALY', undefined, undefined, 'Ionensturm');
    expect(anomaly.gameEvents.recordSpacecraft).toHaveBeenCalledWith(
      'Die Opfer (X-Wing Jäger) wurde beim Einflug in Sektor 5|6 durch die Anomalie Ionensturm zerstört',
      expect.objectContaining({ id: 2 }),
      anomaly.manager,
    );

    const field = setup();
    await field.service.destroyInManager(field.manager as never, 2, 'FIELD_DAMAGE');
    expect(field.gameEvents.recordSpacecraft).toHaveBeenCalledWith(
      'Die Opfer (X-Wing Jäger) wurde beim Einflug in Sektor 5|6 zerstört',
      expect.objectContaining({ id: 2 }),
      field.manager,
    );
  });

  it('sends the STU self-destruction prestige message and history text', async () => {
    const { service, messaging, gameEvents } = setup();

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    expect(messaging.sendSystem).toHaveBeenCalledWith(
      1,
      '[b][color=red]-6[/color][/b] Ansehen erhalten für die Selbstzerstörung von: X-Wing Jäger',
    );
    expect(gameEvents.recordSpacecraft).toHaveBeenCalledWith(
      'Die Opfer (X-Wing Jäger) hat sich in Sektor 5|6 selbst zerstört',
      expect.objectContaining({ id: 2 }),
      expect.anything(),
    );
  });

  it('deducts the hull prestige from the owner in the destruction transaction', async () => {
    const { service, manager, prestige } = setup({
      shipClass: { name: 'X-Wing Jäger', prestige: 6 },
    });

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    // STU: no gain for anyone, only the owner's loss.
    expect(prestige.change).toHaveBeenCalledTimes(1);
    expect(prestige.change).toHaveBeenCalledWith(
      1,
      -6,
      '-6 Ansehen erhalten für die Selbstzerstörung von: X-Wing Jäger',
      manager,
    );
  });

  it('books nothing for a hull without prestige', async () => {
    const { service, prestige } = setup({
      shipClass: { name: 'Shuttle', prestige: 0 },
    });

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    expect(prestige.change).not.toHaveBeenCalled();
  });

  it('locks the ship row without loading nullable location relations', async () => {
    const { service, manager } = setup();

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    expect(manager.findOne).toHaveBeenCalledWith(expect.anything(), {
      where: { id: 2, userId: 1 },
      relations: ['shipClass'],
      lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
    });
  });

  it('requires an actual crew assignment', async () => {
    const { service } = setup({ crewRequired: 1 }, []);
    await expect(service.selfDestruct(2, 1, selfDestructCode('Opfer'))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows a crew-free ship to self-destruct without assignments', async () => {
    const { service, manager } = setup({ crewRequired: 0 }, []);

    await expect(service.selfDestruct(2, 1, selfDestructCode('Opfer'))).resolves.toMatchObject({
      spacecraftId: 2,
      status: 'DESTROYED',
    });
    expect(manager.remove).not.toHaveBeenCalledWith([]);
  });

  it('preserves the canonical location on the wreck', async () => {
    const { service, manager } = setup({
      location: {
        id: 42,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 8, sx: 9, sy: 10 },
      },
    });

    await service.selfDestruct(2, 1, selfDestructCode('Opfer'));

    expect(manager.save).toHaveBeenCalledWith(
      expect.objectContaining({
        locationId: 42,
        location: expect.objectContaining({ id: 42, kind: 'SYSTEM_FIELD' }),
      }),
    );
    expect(manager.findOne).toHaveBeenCalledWith(expect.anything(), {
      where: { id: 42 },
      relations: ['galaxyField', 'systemField', 'systemField.starSystem'],
    });
  });

  it('propagates persistence failure so the transaction can roll back', async () => {
    const { service, manager } = setup();
    manager.save.mockRejectedValueOnce(new Error('database failure'));
    await expect(service.selfDestruct(2, 1, selfDestructCode('Opfer'))).rejects.toThrow(
      'database failure',
    );
  });

  it('is idempotent for an already destroyed ship', async () => {
    const { service, manager } = setup({ status: 'DESTROYED' });
    await expect(service.selfDestruct(2, 1, selfDestructCode('Opfer'))).resolves.toEqual({
      spacecraftId: 2,
      status: 'DESTROYED',
      alreadyDestroyed: true,
    });
    expect(manager.find).not.toHaveBeenCalled();
  });

  it('does not overwrite a concurrently destroyed combat survivor', async () => {
    const { service, manager } = setup({ status: 'DESTROYED' });
    await expect(service.saveCombatSurvivor({ id: 2 } as any)).resolves.toBe(
      false,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('does not overwrite a concurrently destroyed ship action', async () => {
    const { service, manager } = setup({ status: 'DESTROYED' });
    await expect(service.saveUnlessDestroyed({ id: 2 } as any)).resolves.toBe(
      false,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });
});
