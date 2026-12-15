jest.mock('../alert-reaction/alert-reaction.service', () => ({ COMBAT_RELATIONS: ['modules'] }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { HUTT_CARTEL: 'HUTT_CARTEL', PIRATES: 'PIRATES' } }));
jest.mock('../combat/battle-resolver.service', () => ({ BattleResolverService: class BattleResolverService {} }));
jest.mock('../combat/combat-cause', () => ({ CombatCause: { ALERT_RED: 'ALERT_RED' } }));
jest.mock('../combat/combat.service', () => ({ CombatService: class CombatService {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ AlertState: { YELLOW: 'YELLOW', RED: 'RED', GREEN: 'GREEN' }, Spacecraft: class Spacecraft {} }));
jest.mock('../spacecraft/movement-reaction.port', () => ({ MOVEMENT_REACTIONS: 'MR' }));
jest.mock('../spacecraft/spacecraft-destruction.service', () => ({ SpacecraftDestructionService: class SpacecraftDestructionService {} }));
jest.mock('./hutten-daily-roost-deal.service', () => ({ HuttenDailyRoostDealService: class HuttenDailyRoostDealService {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { HuttenDailyEscortService, ESCORT_FLIGHT_ENERGY } from './hutten-daily-escort.service';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

const mission = HUTTEN_DAILY_POOL.find((m) => m.key === 'escort')!;
const POST = 100;
const ROOST = 900;

const baseEscort = (extra: object = {}) => ({
  freighterId: 50, roostLocationId: ROOST, roostPostId: 5, commodityId: 800000390,
  joined: false, shipId: null, playerLocationId: null, fieldsMoved: 0,
  pirates: { plan: [1, 2], spawned: 0, nextWaveAt: 2, shipIds: [] },
  arrived: false, dealId: null, ...extra,
});

function setup(options: { freighterAt?: number; energy?: number; escort?: object; alive?: number[] } = {}) {
  const freighter = { locationId: options.freighterAt ?? POST, energy: options.energy ?? 100 };
  const row: any = { id: 1, userId: 7, drawId: 1, missionKey: 'escort', status: 'ACCEPTED', params: { escort: baseEscort(options.escort) } };
  const updates: any[] = [];
  const repo = {
    query: jest.fn(async () => [{ id: 1 }]),
    findOneByOrFail: jest.fn(async () => row),
    save: jest.fn(async (r: any) => r),
  };
  const dataSource: any = {
    getRepository: (entity: any) => (entity?.name === 'Spacecraft' ? { find: jest.fn(async () => [{ id: 50, userId: 100 }, { id: 301, userId: 103 }, { id: 302, userId: 103 }]) } : repo),
    query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.includes('SELECT id FROM spacecraft WHERE id = ANY')) return (options.alive ?? []).map((id) => ({ id }));
      if (sql.includes('FROM spacecraft WHERE id')) return [freighter];
      if (sql.includes('UPDATE spacecraft SET "locationId"')) {
        freighter.locationId = params[1];
        freighter.energy -= params[2];
        updates.push(params);
      }
      if (sql.includes('UPDATE spacecraft SET "locationId" = $2 WHERE id = ANY')) updates.push({ pirates: params });
      return [];
    }),
    transaction: jest.fn(async (fn: any) => fn({ query: jest.fn().mockResolvedValue([]) })),
  };
  const npcFleet = {
    spawnPrivateShip: jest.fn(async () => ({ id: 301 })),
    removePrivateShip: jest.fn().mockResolvedValue(undefined),
    removePublicNpcShip: jest.fn().mockResolvedValue(undefined),
  };
  const roostDeal = { open: jest.fn().mockResolvedValue(77) };
  const battleResolver = { resolve: jest.fn().mockResolvedValue({}) };
  const hutten = { failAssignment: jest.fn().mockResolvedValue(undefined) };
  const moduleRef = { get: jest.fn(() => hutten) };
  const destruction = { registerPrivateShipDestroyedListener: jest.fn() };
  const combat = { registerPrivateShipAttackListener: jest.fn() };
  const reactions: any[] = [];
  const service = new HuttenDailyEscortService(
    dataSource, moduleRef as any, npcFleet as any, roostDeal as any, battleResolver as any,
    destruction as any, combat as any, reactions, () => 0.5,
  );
  const move = (shipId: number, locationId: number) => service.afterTransition({ participants: [{ id: shipId, userId: 7, locationId }] } as any);
  return { service, row, freighter, updates, npcFleet, roostDeal, battleResolver, hutten, destruction, combat, reactions, move, dataSource };
}

describe('HuttenDailyEscortService', () => {
  it('meldet sich als Bewegungsreaktion und an den Haken für Zerstörung und Angriff an', () => {
    const { service, reactions, destruction, combat } = setup();
    service.onModuleInit();
    expect(reactions).toEqual([service]);
    expect(destruction.registerPrivateShipDestroyedListener).toHaveBeenCalledTimes(1);
    expect(combat.registerPrivateShipAttackListener).toHaveBeenCalledTimes(1);
  });

  it('legt beim Annehmen den Frachter am Fraktionsposten an', async () => {
    const { service, npcFleet, dataSource } = setup();
    dataSource.query = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT faction')) return [{ faction: 'REBEL_ALLIANCE' }];
      if (sql.includes('WHERE "networkId"')) return [{ locationId: POST }];
      if (sql.includes('npcKey')) return [{ id: 5, locationId: ROOST }];
      return [];
    });
    const params = await service.start({ userId: 7 } as any, mission);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'HUTT_CARTEL', locationId: POST, visibleTo: 7, cargo: [{ commodityId: 800000390, amount: 1 }] }),
    );
    const escort = params.escort!;
    expect(escort).toMatchObject({ roostLocationId: ROOST, joined: false, arrived: false });
    expect(escort.pirates.plan.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(6);
    expect(escort.pirates.nextWaveAt).toBeGreaterThanOrEqual(2);
    expect(escort.pirates.nextWaveAt).toBeLessThanOrEqual(8);
  });

  it('folgt erst, wenn der Spieler am Posten angekommen ist', async () => {
    const { move, freighter, row } = setup();
    await move(24, 555); // anderes Feld: noch nicht abgeholt
    expect(row.params.escort.joined).toBe(false);
    expect(freighter.locationId).toBe(POST);
    await move(24, POST); // Spieler auf dem Feld des Frachters
    expect(row.params.escort).toMatchObject({ joined: true, shipId: 24, playerLocationId: POST });
  });

  it('folgt dem Schiff Feld für Feld und verbraucht Energie', async () => {
    const { move, freighter, row } = setup({ escort: { joined: true, shipId: 24, playerLocationId: POST } });
    await move(24, 101);
    expect(freighter).toMatchObject({ locationId: 101, energy: 100 - ESCORT_FLIGHT_ENERGY });
    await move(24, 102);
    expect(freighter.locationId).toBe(102);
    expect(row.params.escort.fieldsMoved).toBe(2);
  });

  it('bleibt stehen, wenn die Energie nicht reicht oder ein anderes Schiff fliegt', async () => {
    const empty = setup({ energy: 1, escort: { joined: true, shipId: 24, playerLocationId: POST } });
    await empty.move(24, 101);
    expect(empty.freighter.locationId).toBe(POST);
    const other = setup({ escort: { joined: true, shipId: 24, playerLocationId: POST } });
    await other.move(99, 101);
    expect(other.freighter.locationId).toBe(POST);
  });

  it('folgt nicht, wenn er schon abgehängt war', async () => {
    const { move, freighter } = setup({ freighterAt: 101, escort: { joined: true, shipId: 24, playerLocationId: 105 } });
    await move(24, 106);
    expect(freighter.locationId).toBe(101);
  });

  it('Piraten greifen nach der geplanten Zahl Felder den Frachter an, nicht den Spieler', async () => {
    const { move, npcFleet, battleResolver, row } = setup({ escort: { joined: true, shipId: 24, playerLocationId: POST } });
    await move(24, 101);
    expect(battleResolver.resolve).not.toHaveBeenCalled();
    await move(24, 102); // zweites Feld: erste Welle
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(expect.objectContaining({ owner: 'PIRATES', alert: 'RED', visibleTo: null }));
    const input = battleResolver.resolve.mock.calls[0][0];
    expect(input.defenders.map((s: any) => s.id)).toEqual([50]);
    expect(input.attackers.every((s: any) => s.userId === 103)).toBe(true);
    expect(row.params.escort.pirates.spawned).toBe(1);
  });

  it('überlebende Piraten verfolgen den Frachter und greifen bei jedem Schritt erneut an', async () => {
    const { move, battleResolver, updates, npcFleet, row } = setup({
      alive: [301],
      escort: { joined: true, shipId: 24, playerLocationId: POST, fieldsMoved: 3, pirates: { plan: [1], spawned: 1, nextWaveAt: 99, shipIds: [301, 305] } },
    });
    await move(24, 101);
    expect(updates).toContainEqual({ pirates: [[301], 101] }); // der Verfolger folgt aufs neue Feld
    expect(npcFleet.spawnPrivateShip).not.toHaveBeenCalled(); // keine neue Welle
    expect(battleResolver.resolve).toHaveBeenCalledTimes(1);
    expect(row.params.escort.pirates.shipIds).toEqual([301]); // zerstörte Piraten fallen aus der Liste
  });

  it('am Roost: Ware ins Handelskonto, Deal, Frachter weg', async () => {
    const { move, dataSource, roostDeal, npcFleet, row } = setup({ freighterAt: 899, escort: { joined: true, shipId: 24, playerLocationId: 899 } });
    await move(24, ROOST);
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO trade_account_storage'), [5, 7, 800000390]);
    expect(roostDeal.open).toHaveBeenCalledTimes(1);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(50, 7);
    expect(row.params.escort).toMatchObject({ arrived: true, dealId: 77 });
  });

  it('der Auftrag scheitert bei Zerstörung und bei gezieltem Angriff des Spielers', async () => {
    const destroyed = setup();
    await destroyed.service.onFreighterDestroyed(50, 7);
    expect(destroyed.hutten.failAssignment).toHaveBeenCalledWith(1);
    const attacked = setup();
    await attacked.service.onFreighterAttacked(7, 50);
    expect(attacked.hutten.failAssignment).toHaveBeenCalledWith(1);
    const publicShip = setup();
    await publicShip.service.onFreighterDestroyed(50, null);
    expect(publicShip.hutten.failAssignment).not.toHaveBeenCalled();
  });

  it('räumt Frachter, Piraten, Deal und Ware ab', async () => {
    const { service, npcFleet } = setup();
    await service.cleanup({ id: 1, userId: 7, params: { escort: baseEscort({ pirates: { plan: [1], spawned: 1, nextWaveAt: 3, shipIds: [301, 302] }, dealId: 77 }) } } as any);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(50, 7);
    expect(npcFleet.removePublicNpcShip).toHaveBeenCalledWith(301, 'PIRATES');
    expect(npcFleet.removePublicNpcShip).toHaveBeenCalledWith(302, 'PIRATES');
  });
});
