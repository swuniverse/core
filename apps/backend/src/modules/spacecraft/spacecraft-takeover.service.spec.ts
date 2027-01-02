jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftKind: { SHIP: 'SHIP' },
  SpacecraftStatus: { IDLE: 'IDLE' },
}));
jest.mock('./entities/spacecraft-takeover.entity', () => ({ SpacecraftTakeover: class SpacecraftTakeover {} }));
jest.mock('../events/game-event.service', () => ({ GameEventService: class GameEventService {} }));

import { SpacecraftTakeoverService } from './spacecraft-takeover.service';
import { SpacecraftKind, SpacecraftStatus } from './entities/spacecraft.entity';

describe('SpacecraftTakeoverService', () => {
  const attacker = { id: 1, userId: 10, name: 'Angreifer', kind: SpacecraftKind.SHIP, status: SpacecraftStatus.IDLE, locationId: 7, energy: 1, crew: 2, crewRequired: 2, modules: [], user: { prestige: 20, isNpc: false }, runtimeSystems: {} };
  const target = { id: 2, userId: 20, name: 'Ziel', kind: SpacecraftKind.SHIP, status: SpacecraftStatus.IDLE, locationId: 7, crew: 0, modules: [{ level: 2 }, { level: 1 }], user: { prestige: 20, isNpc: false }, runtimeSystems: {}, fleetId: 9, tractoredShipId: null };

  function setup() {
    let takeover: any = null;
    target.fleetId = 9;
    const manager: any = {
      find: jest.fn().mockResolvedValue([attacker, target]),
      count: jest.fn().mockResolvedValue(2),
      findOne: jest.fn(async (entity: any, options: any) => {
        if (entity.name === 'SpacecraftTakeover') return takeover;
        if (entity.name === 'Fleet') return { id: 9, leaderId: 5 };
        return options.where?.id === 2 ? target : attacker;
      }),
      create: jest.fn((_entity, value) => value),
      save: jest.fn(async (value) => { if ('ticksRemaining' in value && 'attackerId' in value) takeover = value; return value; }),
      remove: jest.fn(async () => { takeover = null; }),
      update: jest.fn(),
      query: jest.fn(),
      findOneBy: jest.fn(async (entity: any, where: any) => {
        if (entity.name === 'ShipClassDef') return { id: where.id, name: 'Hammerhead' };
        return { 10: { displayName: 'Kellan' }, 20: { username: 'saboti' } }[where.id as 10 | 20] ?? null;
      }),
    };
    const prestige = { change: jest.fn() };
    const messaging = { sendSystem: jest.fn(), sendFromPlayer: jest.fn() };
    const gameEvents = { recordSpacecraft: jest.fn() };
    const service = new SpacecraftTakeoverService(
      { transaction: (fn: any) => fn(manager) } as any,
      prestige as any,
      messaging as any,
      gameEvents as any,
      { enhanceSpacecraft: jest.fn() } as any,
    );
    return { service, manager, prestige, messaging, gameEvents, setTakeover: (value: any) => { takeover = value; } };
  }

  it('rejects a takeover without EPS before charging prestige', async () => {
    const { service, manager, prestige } = setup();
    manager.find.mockResolvedValueOnce([{ ...attacker, energy: 0 }, target]);
    await expect(service.start(1, 2, 10)).rejects.toThrow('Energie');
    expect(prestige.change).not.toHaveBeenCalled();
  });

  it('starts for ten ticks and charges base plus three per target module level', async () => {
    const { service, prestige } = setup();
    await expect(service.start(1, 2, 10)).resolves.toMatchObject({ ticksRemaining: 10, totalTicks: 10, prestigeCost: 14 });
    expect(prestige.change).toHaveBeenCalledWith(10, -14, expect.any(String), expect.anything());
  });

  it('tells only the target owner that the takeover began and the target left its fleet (STU sendStartPm)', async () => {
    const { service, manager, messaging } = setup();
    attacker.user = { prestige: 20, isNpc: false, displayName: 'Kellan' } as never;
    await service.start(1, 2, 10);
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
      10, 20,
      'Die Angreifer von Spieler Kellan hat mit der Übernahme der Ziel begonnen.\nDie Flotte wurde daher verlassen.\n\nÜbernahme erfolgt in 10 Runden.',
      'SHIP', { kind: 'SPACECRAFT', id: 2 },
    );
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), 2, { fleetId: null });
    expect(messaging.sendSystem).not.toHaveBeenCalled();
  });

  it('reports the remaining rounds to both owners each tick (STU sendRemainingPm)', async () => {
    const { service, manager, messaging, setTakeover } = setup();
    setTakeover({ attackerId: 1, targetId: 2, attackerUserId: 10, targetUserId: 20, ticksRemaining: 9, prestigeCost: 14 });
    manager.find.mockResolvedValue([{ id: 1, name: 'Angreifer' }, { id: 2, name: 'Ziel' }] as never);

    await service.processTick(1);

    const text = 'Die Übernahme der Ziel durch die Angreifer erfolgt in 8 Runde(n).';
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(10, 20, text, 'SHIP', { kind: 'SPACECRAFT', id: 2 });
    expect(messaging.sendSystem).toHaveBeenCalledWith(10, text, undefined, 'SHIP', { kind: 'SPACECRAFT', id: 1 });
  });

  it('refunds the attacker when cancelled', async () => {
    const { service, manager, prestige } = setup();
    manager.find.mockResolvedValue([{ attackerId: 1, targetId: 2, attackerUserId: 10, targetUserId: 20, ticksRemaining: 8, prestigeCost: 14 }] as never);
    await service.cancelForShipsInTransaction([2], { manager, afterCommit: [] } as never);
    expect(prestige.change).toHaveBeenCalledWith(10, 14, expect.any(String), expect.anything());
  });

  describe('cancellation like STU ShipTakeoverManager', () => {
    const running = { attackerId: 1, targetId: 2, attackerUserId: 10, targetUserId: 20, ticksRemaining: 8, prestigeCost: 14 };

    it('names the target and gives the cause only for its side (STU cancelBothTakeover)', async () => {
      const { service, manager, messaging } = setup();
      manager.find.mockResolvedValue([running] as never);
      await service.cancelForShipsInTransaction([2], { manager, afterCommit: [] } as never, { cause: ', da das Schiff bewegt wurde' });
      expect(messaging.sendSystem).toHaveBeenCalledWith(
        10,
        'Die Übernahme der Ziel wurde abgebrochen, da das Schiff bewegt wurde. Das eingesetzte Ansehen wurde erstattet.',
        undefined, 'SHIP', expect.anything(), false, expect.anything(),
      );

      messaging.sendSystem.mockClear();
      manager.find.mockResolvedValue([running] as never);
      await service.cancelForShipsInTransaction([1], { manager, afterCommit: [] } as never, { cause: ', da das Schiff bewegt wurde' });
      expect(messaging.sendSystem).toHaveBeenCalledWith(
        20,
        'Die Übernahme der Ziel wurde abgebrochen. Das eingesetzte Ansehen wurde erstattet.',
        undefined, 'SHIP', undefined, false, expect.anything(),
      );
    });

    it('keeps a takeover whose attacker tows its target when asked to (STU flight without force)', async () => {
      const { service, manager, prestige } = setup();
      manager.find.mockResolvedValue([running] as never);
      manager.findOne.mockImplementation(async (_entity: any, options: any) =>
        options.where?.id === 1 ? { id: 1, tractoredShipId: 2 } : { id: 2, name: 'Ziel' },
      );
      await service.cancelForShipsInTransaction([1], { manager, afterCommit: [] } as never, { keepTowed: true });
      expect(manager.remove).not.toHaveBeenCalled();
      expect(prestige.change).not.toHaveBeenCalled();

      await service.cancelForShipsInTransaction([1], { manager, afterCommit: [] } as never);
      expect(manager.remove).toHaveBeenCalledWith(running);
    });

    it('looks only for takeovers of the ships when passive only (STU TroopTransferUtility)', async () => {
      const { service, manager } = setup();
      manager.find.mockResolvedValue([] as never);
      await service.cancelForShipsInTransaction([2], { manager, afterCommit: [] } as never, { passiveOnly: true });
      expect(manager.find).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ where: [{ targetId: expect.anything() }] }));
    });
  });
  it('reports every tractor beam the takeover releases (STU TractorBeamShipSystem::deactivate)', async () => {
    const { service, manager, messaging, gameEvents, setTakeover } = setup();
    const taken = { ...target, modules: undefined, tractoredShipId: 4, location: { galaxyField: { cx: 5, cy: 6 } } };
    const puller = { id: 3, userId: 30, name: 'Zieher', tractoredShipId: 2, runtimeSystems: {}, location: { galaxyField: { cx: 5, cy: 6 } } };
    const held = { id: 4, userId: 40, name: 'Beute' };
    manager.findOne.mockImplementation(async (entity: any, options: any) => {
      if (entity.name === 'SpacecraftTakeover') return { attackerId: 1, targetId: 2, attackerUserId: 10, targetUserId: 20, ticksRemaining: 1, prestigeCost: 14 };
      if (options.where?.tractoredShipId === 2) return puller;
      if (options.where?.id === 2) return taken;
      if (options.where?.id === 4) return held;
      return attacker;
    });
    setTakeover(null);

    await service.processTick(1);

    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(30, 10, 'Der auf die Ziel gerichtete Traktorstrahl wurde in Sektor 5|6 deaktiviert', 'SHIP');
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(10, 40, 'Der auf die Beute gerichtete Traktorstrahl wurde in Sektor 5|6 deaktiviert', 'SHIP');
    // STU finishTakeover: one message to each owner and the history entry.
    expect(messaging.sendFromPlayer).toHaveBeenCalledWith(10, 20, 'Die Ziel wurde von Spieler Kellan übernommen', 'SHIP');
    expect(messaging.sendSystem).toHaveBeenCalledWith(10, 'Die Ziel von Spieler saboti wurde übernommen', undefined, 'SHIP', { kind: 'SPACECRAFT', id: 2 });
    expect(gameEvents.recordSpacecraft).toHaveBeenCalledWith('Die Ziel (Hammerhead) von Spieler saboti wurde in Sektor 5|6 durch Kellan übernommen', expect.anything());
  });
});
