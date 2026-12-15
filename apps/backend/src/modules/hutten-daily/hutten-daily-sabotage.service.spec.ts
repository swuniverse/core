jest.mock('../alert-reaction/alert-reaction.service', () => ({ AlertReactionService: class AlertReactionService {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ AlertState: { RED: 'RED', GREEN: 'GREEN' } }));
jest.mock('../spacecraft/movement-reaction.port', () => ({ MOVEMENT_REACTIONS: 'MR' }));
jest.mock('../spacecraft/spacecraft-destruction.service', () => ({ SpacecraftDestructionService: class SpacecraftDestructionService {} }));
jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { REBEL_SUPPLY: 'REBEL_SUPPLY', EMPIRE_SUPPLY: 'EMPIRE_SUPPLY' } }));
jest.mock('./hutten-daily-roost-deal.service', () => ({ HuttenDailyRoostDealService: class HuttenDailyRoostDealService {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { enemySideOf } from './hutten-daily-enemy';
import { HuttenDailySabotageService } from './hutten-daily-sabotage.service';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

const mission = HUTTEN_DAILY_POOL.find((m) => m.key === 'sabotage')!;
const sector = { layerId: 4, sectorX: 0, sectorY: 0, number: 1 };

const sabotageParams = (extra: object = {}) => ({
  scoutId: 900, locationId: 11, commodityId: 800000391, escortShipIds: [801, 802, 803],
  scoutDestroyed: false, destroyedLocationId: null,
  reinforcements: { size: 3, spawned: false, shipIds: [], followShipId: null },
  recovered: false, dealId: null, ...extra,
});

function setup(options: { assignment?: any; faction?: string; alive?: number[] } = {}) {
  let id = 1000;
  const row: any = options.assignment ?? { id: 1, userId: 7, drawId: 1, missionKey: 'sabotage', status: 'ACCEPTED', params: { sector, sabotage: sabotageParams() } };
  const updates: any[] = [];
  const repo = {
    query: jest.fn(async (sql: string) => (sql.includes('UPDATE hutten_daily_assignments') ? [[{ id: 1 }], 1] : [{ id: 1 }])),
    findOneBy: jest.fn(async () => ({ id: 4, width: 48, height: 48, sectorSize: 12 })),
    findOneByOrFail: jest.fn(async () => row),
    save: jest.fn(async (r: any) => r),
  };
  const dataSource: any = {
    getRepository: () => repo,
    query: jest.fn(async (sql: string, params: any[]) => {
      if (sql.includes('SELECT faction')) return [{ faction: options.faction ?? 'REBEL_ALLIANCE' }];
      if (sql.includes('FROM spacecraft_wrecks')) return [{ locationId: 11 }];
      if (sql.includes('SELECT id FROM spacecraft WHERE id = ANY')) return (options.alive ?? []).map((x) => ({ id: x }));
      if (sql.includes('UPDATE spacecraft SET "locationId"')) updates.push(params);
      if (sql.includes('galaxy_fields g')) return [{ locationId: 11 }, { locationId: 12 }];
      return [];
    }),
    transaction: jest.fn(async (fn: any) => fn({ query: jest.fn().mockResolvedValue([]) })),
  };
  const npcFleet = {
    spawnPrivateShip: jest.fn(async () => ({ id: (id += 1) })),
    removePrivateShip: jest.fn().mockResolvedValue(undefined),
    removePublicNpcShip: jest.fn().mockResolvedValue(undefined),
  };
  const roostDeal = { open: jest.fn().mockResolvedValue(44) };
  const alertReaction = { afterTransition: jest.fn().mockResolvedValue({ reports: [], changedParticipants: true }) };
  const destruction = { registerPrivateShipDestroyedListener: jest.fn() };
  const reactions: any[] = [];
  const service = new HuttenDailySabotageService(dataSource, npcFleet as any, roostDeal as any, alertReaction as any, destruction as any, reactions, () => 0.5);
  return { service, row, npcFleet, roostDeal, alertReaction, destruction, reactions, updates };
}

describe('HuttenDailySabotageService', () => {
  it('Gegner Rebellen-Spieler: IGV-55 Listener, Imperium-Spieler: Braha\'tok', () => {
    expect(enemySideOf('REBEL_ALLIANCE').scoutHullKey).toBe('EMPIRE_CORVETTE_LISTENER');
    expect(enemySideOf('GALACTIC_EMPIRE').scoutHullKey).toBe('REBEL_CORVETTE_BRAHATOK');
  });

  it('legt einen privaten roten Scout mit dem Datenspeicher und 3 bis 5 öffentliche Schutzjäger an', async () => {
    const { service, npcFleet } = setup();
    const params = await service.start({ userId: 7, params: { sector } } as any, mission);
    const calls = npcFleet.spawnPrivateShip.mock.calls.map((c: any[]) => c[0]);
    const scout = calls[0];
    expect(scout).toMatchObject({ owner: 'EMPIRE_SUPPLY', hullKey: 'EMPIRE_CORVETTE_LISTENER', visibleTo: 7, alert: 'RED', cargo: [{ commodityId: 800000391, amount: 1 }] });
    const guards = calls.slice(1);
    expect(guards.length).toBeGreaterThanOrEqual(3);
    expect(guards.length).toBeLessThanOrEqual(5);
    expect(guards.every((g: any) => g.visibleTo === null && g.alert === 'RED' && g.hullKey === 'EMPIRE_FIGHTER_TIE_LN' && g.locationId === scout.locationId)).toBe(true);
    const sab = params.sabotage!;
    expect(sab.reinforcements.size).toBeGreaterThanOrEqual(2);
    expect(sab.reinforcements.size).toBeLessThanOrEqual(4);
    expect(sab.escortShipIds.length + sab.reinforcements.size).toBeLessThanOrEqual(10);
  });

  it('meldet sich an die Haken an', () => {
    const { service, reactions, destruction } = setup();
    service.onModuleInit();
    expect(reactions).toEqual([service]);
    expect(destruction.registerPrivateShipDestroyedListener).toHaveBeenCalledTimes(1);
  });

  it('merkt sich die Zerstörung des Scouts samt Feld des Wracks, ignoriert fremde Schiffe', async () => {
    const { service, row } = setup();
    await service.onScoutDestroyed(900, 7);
    expect(row.params.sabotage).toMatchObject({ scoutDestroyed: true, destroyedLocationId: 11 });
    const other = setup();
    await other.service.onScoutDestroyed(900, null);
    expect(other.row.params.sabotage.scoutDestroyed).toBe(false);
  });

  const destroyed = (extra: object = {}) => ({ id: 1, userId: 7, drawId: 1, missionKey: 'sabotage', status: 'ACCEPTED', params: { sector, sabotage: sabotageParams({ scoutDestroyed: true, destroyedLocationId: 11, ...extra }) } });

  it('Verstärkung erst ein Feld weg vom Wrack: 2 bis 4 rote Jäger, sofortiger Angriff', async () => {
    const { service, npcFleet, alertReaction, row } = setup({ assignment: destroyed() });
    const context = { participants: [{ id: 24, userId: 7, locationId: 11 }] } as any;
    await service.afterTransition(context); // noch auf dem Feld des Wracks
    expect(npcFleet.spawnPrivateShip).not.toHaveBeenCalled();
    const next = { participants: [{ id: 24, userId: 7, locationId: 12 }] } as any;
    const outcome = await service.afterTransition(next);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledTimes(3);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(expect.objectContaining({ locationId: 12, visibleTo: null, alert: 'RED' }));
    expect(alertReaction.afterTransition).toHaveBeenCalledWith(next);
    expect(outcome).toEqual({ reports: [], changedParticipants: true });
    expect(row.params.sabotage.reinforcements).toMatchObject({ spawned: true, followShipId: 24 });
    expect(row.params.sabotage.reinforcements.shipIds).toHaveLength(3);
  });

  it('die Verstärkung verfolgt das auslösende Schiff, kein anderes', async () => {
    const spawned = { reinforcements: { size: 3, spawned: true, shipIds: [1001, 1002], followShipId: 24 } };
    const mine = setup({ assignment: destroyed(spawned), alive: [1001] });
    await mine.service.afterTransition({ participants: [{ id: 24, userId: 7, locationId: 13 }] } as any);
    expect(mine.updates).toContainEqual([[1001], 13]);
    expect(mine.alertReaction.afterTransition).toHaveBeenCalledTimes(1);
    const other = setup({ assignment: destroyed(spawned), alive: [1001] });
    await other.service.afterTransition({ participants: [{ id: 99, userId: 7, locationId: 13 }] } as any);
    expect(other.updates).toHaveLength(0);
  });

  it('der Deal entsteht erst beim Bergen des Datenspeichers, nur einmal', async () => {
    const { service, roostDeal, row } = setup({ assignment: destroyed() });
    await service.onRecovered({ userId: 7, wreckId: 5, commodityId: 800000395, amount: 1 }); // falsche Ware
    expect(roostDeal.open).not.toHaveBeenCalled();
    await service.onRecovered({ userId: 7, wreckId: 5, commodityId: 800000391, amount: 1 });
    expect(roostDeal.open).toHaveBeenCalledWith(row, mission, 800000391);
    expect(row.params.sabotage.dealId).toBe(44);
  });

  it('räumt Scout, Schutzjäger, Verstärkung, Deal und Ware ab', async () => {
    const { service, npcFleet } = setup();
    await service.cleanup({ id: 1, userId: 7, params: { sabotage: sabotageParams({ reinforcements: { size: 2, spawned: true, shipIds: [1001, 1002], followShipId: 24 }, dealId: 44 }) } } as any);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(900, 7);
    for (const id of [801, 802, 803, 1001, 1002]) expect(npcFleet.removePublicNpcShip).toHaveBeenCalledWith(id, 'EMPIRE_SUPPLY');
  });
});
