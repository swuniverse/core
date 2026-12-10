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
  const attacker = { id: 1, userId: 10, name: 'Angreifer', kind: SpacecraftKind.SHIP, status: SpacecraftStatus.IDLE, locationId: 7, crew: 2, crewRequired: 2, modules: [], user: { prestige: 20, isNpc: false }, runtimeSystems: {} };
  const target = { id: 2, userId: 20, name: 'Ziel', kind: SpacecraftKind.SHIP, status: SpacecraftStatus.IDLE, locationId: 7, crew: 0, modules: [{ level: 2 }, { level: 1 }], user: { prestige: 20, isNpc: false }, runtimeSystems: {}, fleetId: 9, tractoredShipId: null };

  function setup() {
    let takeover: any = null;
    const manager: any = {
      find: jest.fn().mockResolvedValue([attacker, target]),
      count: jest.fn().mockResolvedValue(2),
      findOne: jest.fn(async (entity: any, options: any) => {
        if (entity.name === 'SpacecraftTakeover') return takeover;
        return options.where?.id === 2 ? target : attacker;
      }),
      create: jest.fn((_entity, value) => value),
      save: jest.fn(async (value) => { if ('ticksRemaining' in value && 'attackerId' in value) takeover = value; return value; }),
      remove: jest.fn(async () => { takeover = null; }),
      update: jest.fn(),
    };
    const prestige = { change: jest.fn() };
    const messaging = { sendSystem: jest.fn(), sendFromPlayer: jest.fn() };
    const service = new SpacecraftTakeoverService(
      { transaction: (fn: any) => fn(manager) } as any,
      prestige as any,
      messaging as any,
      { recordSpacecraft: jest.fn() } as any,
      { enhanceSpacecraft: jest.fn() } as any,
    );
    return { service, manager, prestige, messaging, setTakeover: (value: any) => { takeover = value; } };
  }

  it('starts for ten ticks and charges base plus three per target module level', async () => {
    const { service, prestige } = setup();
    await expect(service.start(1, 2, 10)).resolves.toMatchObject({ ticksRemaining: 10, totalTicks: 10, prestigeCost: 14 });
    expect(prestige.change).toHaveBeenCalledWith(10, -14, expect.any(String), expect.anything());
  });

  it('refunds the attacker when cancelled', async () => {
    const { service, manager, prestige } = setup();
    manager.find.mockResolvedValue([{ attackerId: 1, targetId: 2, attackerUserId: 10, targetUserId: 20, ticksRemaining: 8, prestigeCost: 14 }] as never);
    await service.cancelForShipsInTransaction([2], { manager, afterCommit: [] } as never);
    expect(prestige.change).toHaveBeenCalledWith(10, 14, expect.any(String), expect.anything());
  });
  it('reports every tractor beam the takeover releases (STU TractorBeamShipSystem::deactivate)', async () => {
    const { service, manager, messaging, setTakeover } = setup();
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
  });
});
