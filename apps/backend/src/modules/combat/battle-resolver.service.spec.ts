jest.mock('../spacecraft/spacecraft-torpedo.service', () => ({
  SpacecraftTorpedoService: class SpacecraftTorpedoService {},
}));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftOperatingMode: { NORMAL: 'NORMAL', STANDBY: 'STANDBY' },
  AlertState: { GREEN: 'GREEN', YELLOW: 'YELLOW', RED: 'RED' },
  SpacecraftStatus: {
    IDLE: 'IDLE',
    IN_COMBAT: 'IN_COMBAT',
    DESTROYED: 'DESTROYED',
  },
}));
jest.mock('../spacecraft/entities/spacecraft-module.entity', () => ({
  SpacecraftModule: class SpacecraftModule {},
}));
jest.mock('../spacecraft/spacecraft-crew.service', () => ({
  SpacecraftCrewService: class SpacecraftCrewService {},
}));
jest.mock('../spacecraft/spacecraft-destruction.service', () => ({
  SpacecraftDestructionService: class SpacecraftDestructionService {},
}));
import { WsEventType } from '@swuniverse/shared';
import { CombatCause } from './combat-cause';
import { BattleResolverService } from './battle-resolver.service';
import {
  COMBATS_EVENT,
  DESTROYED_SHIPS_EVENT,
} from '../statistics/statistic-events';

const ship = (id: number, userId: number): any => ({
  id,
  userId,
  name: `Schiff ${id}`,
  location: { kind: 'SYSTEM_FIELD', systemField: {} },
});

function createResolver(destroyedShipIds: number[]) {
  const modules = [{ spacecraftId: 1 }, { spacecraftId: 3 }];
  const moduleRepo = {
    find: jest.fn(async () => modules),
    save: jest.fn(async (value) => value),
    manager: { find: jest.fn(async () => [{ id: 99 }]) },
  };
  const engine = {
    resolveBattle: jest.fn(async () => ({
      rounds: [],
      winner: 'draw',
      destroyedShipIds,
      attackerShipIds: [1],
      defenderShipIds: [2, 3],
    })),
  };
  const gateway = { emitToUser: jest.fn() };
  const destructionService = {
    destroyFromCombat: jest.fn(async () => [] as string[]),
    saveCombatSurvivor: jest.fn(async () => true),
  };
  const reportFormatter = { formatBattle: jest.fn(() => ({ report: true })) };
  const statistics = { countEvent: jest.fn(async () => undefined) };
  const preparation = { prepare: jest.fn(async () => [] as any[]) };
  const crewEnhancement = { enhanceSpacecraft: jest.fn(async () => undefined) };
  const resolver = new BattleResolverService(
    moduleRepo as any,
    engine as any,
    gateway as any,
    destructionService as any,
    reportFormatter as any,
    statistics as any,
    preparation as any,
    undefined,
    crewEnhancement as any,
  );
  return {
    crewEnhancement,
    resolver,
    preparation,
    moduleRepo,
    engine,
    gateway,
    destructionService,
    reportFormatter,
    statistics,
    modules,
  };
}

describe('BattleResolverService', () => {
  it('trains the navigators of a missed target once per miss, before any destruction (STU EVADE_ATTACK)', async () => {
    const t = createResolver([2]);
    t.engine.resolveBattle.mockResolvedValue({
      rounds: [
        {
          round: 1,
          log: [
            { action: 'ENERGY_MISS', sourceId: 1, targetId: 2 },
            { action: 'PROJECTILE_MISS', sourceId: 1, targetId: 2 },
            { action: 'ENERGY_HIT', sourceId: 2, targetId: 1 },
            { action: 'ENERGY_MISS', sourceId: 2, targetId: 1 },
          ],
        },
      ],
      winner: 'attacker',
      destroyedShipIds: [2],
      attackerShipIds: [1],
      defenderShipIds: [2],
    } as never);

    await t.resolver.resolve({
      attackers: [ship(1, 10)],
      defenders: [ship(2, 20)],
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
    });

    expect(t.crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(2, 'EVADE_ATTACK', undefined, 200);
    expect(t.crewEnhancement.enhanceSpacecraft).toHaveBeenCalledWith(1, 'EVADE_ATTACK', undefined, 100);
    expect(t.crewEnhancement.enhanceSpacecraft.mock.invocationCallOrder[0]).toBeLessThan(
      t.destructionService.destroyFromCombat.mock.invocationCallOrder[0],
    );
  });

  it('leaves destroyed escape pods out of the destroyed ships statistic', async () => {
    const t = createResolver([2, 3]);
    await t.resolver.resolve({
      attackers: [ship(1, 10)],
      defenders: [ship(2, 20), { ...ship(3, 30), shipClassId: 99 }],
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
    });
    expect(t.statistics.countEvent).toHaveBeenCalledWith(DESTROYED_SHIPS_EVENT, 1);
  });
  it('finishes preparation before the engine and prepends readiness failures to the report', async () => {
    const t = createResolver([]);
    const log = {
      action: 'PREPARATION',
      source: 'defender',
      sourceId: 2,
      detail: 'Schilde konnten nicht aktiviert werden: Nicht genügend EPS',
    };
    t.preparation.prepare.mockResolvedValue([log]);
    await t.resolver.resolve({
      attackers: [ship(1, 10)],
      defenders: [ship(2, 20)],
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
    });
    expect(t.preparation.prepare.mock.invocationCallOrder[0]).toBeLessThan(
      t.engine.resolveBattle.mock.invocationCallOrder[0],
    );
    expect(t.reportFormatter.formatBattle).toHaveBeenCalledWith(
      expect.objectContaining({ rounds: [{ round: 1, log: [log] }] }),
      expect.anything(),
      expect.anything(),
    );
  });
  it('passes one-way causes and per-ship energy targeting modes through to the engine', async () => {
    const t = createResolver([]);
    await t.resolver.resolve({
      attackers: [ship(1, 10)],
      defenders: [ship(2, 20)],
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
      cause: CombatCause.ACTIVATE_TRACTOR,
      energyFiringModes: { 1: 'RANDOM' },
    });
    expect(t.engine.resolveBattle).toHaveBeenCalledWith(
      [expect.objectContaining({ energyFiringMode: 'RANDOM' })],
      [expect.objectContaining({ ship: expect.objectContaining({ id: 2 }) })],
      CombatCause.ACTIVATE_TRACTOR,
    );
  });
  it('resolves preassembled parties without any actor or ownership check', async () => {
    const t = createResolver([1, 3]);
    const attackers = [ship(1, 10)];
    const defenders = [ship(2, 20), ship(3, 30)];

    const report = await t.resolver.resolve({
      attackers,
      defenders,
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
    });

    expect(report).toEqual({ report: true });
    expect(t.engine.resolveBattle).toHaveBeenCalledWith(
      [expect.objectContaining({ ship: attackers[0] })],
      [
        expect.objectContaining({ ship: defenders[0] }),
        expect.objectContaining({ ship: defenders[1] }),
      ],
      CombatCause.SHIP_FIGHT,
    );
    for (const owner of [10, 20, 30]) {
      expect(t.gateway.emitToUser).toHaveBeenCalledWith(
        owner,
        WsEventType.COMBAT_FINISHED,
        { attackerId: 1, defenderId: 2 },
      );
    }
    // Clients refetch on the signal, so it must follow the persisted outcome.
    expect(
      (t.gateway.emitToUser as jest.Mock).mock.invocationCallOrder[0],
    ).toBeGreaterThan((t.moduleRepo.save as jest.Mock).mock.invocationCallOrder[0]);
    // Without a logged hit the opposing initiator/target stands in as destroyer.
    expect(t.destructionService.destroyFromCombat).toHaveBeenCalledWith(1, { userId: 20, name: 'Schiff 2' }, 'SHIP_FIGHT');
    expect(t.destructionService.destroyFromCombat).toHaveBeenCalledWith(3, { userId: 10, name: 'Schiff 1' }, 'SHIP_FIGHT');
    expect(t.destructionService.saveCombatSurvivor).toHaveBeenCalledWith(
      defenders[0],
    );
    expect(defenders[0].lastCombatReport).toEqual(report);
    expect(attackers[0].lastCombatReport).toBeUndefined();
    expect(t.moduleRepo.save).toHaveBeenCalledWith(t.modules);
    expect(t.statistics.countEvent).toHaveBeenCalledWith(COMBATS_EVENT);
    expect(t.statistics.countEvent).toHaveBeenCalledWith(
      DESTROYED_SHIPS_EVENT,
      2,
    );
    expect(t.reportFormatter.formatBattle).toHaveBeenCalledWith(
      expect.anything(),
      attackers,
      defenders,
    );
  });
  it('credits the ship that fired the killing shot, keeps the alert cause and logs the evacuation', async () => {
    const t = createResolver([3]);
    const log = [
      { action: 'ENERGY_HIT', source: 'defender', sourceId: 2, targetId: 1 },
      { action: 'ENERGY_HIT', source: 'attacker', sourceId: 1, targetId: 3 },
      { action: 'DESTROYED', source: 'defender', sourceId: 3 },
      { action: 'ENERGY_HIT', source: 'defender', sourceId: 2, targetId: 1 },
    ];
    t.engine.resolveBattle.mockResolvedValue({
      rounds: [{ round: 1, log }],
      winner: 'draw',
      destroyedShipIds: [3],
      attackerShipIds: [1],
      defenderShipIds: [2, 3],
    } as any);
    t.destructionService.destroyFromCombat.mockResolvedValue([
      '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!',
    ] as any);

    await t.resolver.resolve({
      attackers: [ship(1, 10)],
      defenders: [ship(2, 20), ship(3, 30)],
      initiatorShipId: 1,
      targetShipId: 2,
      attackerUserId: 10,
      defenderUserId: 20,
      cause: CombatCause.ALERT_RED,
    });

    expect(t.destructionService.destroyFromCombat).toHaveBeenCalledWith(
      3,
      { userId: 10, shipId: 1, name: 'Schiff 1' },
      'ALERT_RED',
    );
    const formatted = t.reportFormatter.formatBattle.mock.calls[0] as unknown as [{ rounds: Array<{ log: unknown[] }> }];
    expect(formatted[0].rounds[0].log.slice(2, 4)).toEqual([
      { action: 'DESTROYED', source: 'defender', sourceId: 3 },
      {
        action: 'DESTROYED',
        source: 'defender',
        sourceId: 3,
        detail: '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!',
      },
    ]);
  });
});
