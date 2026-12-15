jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { PIRATES: 'PIRATES' } }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ AlertState: { RED: 'RED', GREEN: 'GREEN' } }));
jest.mock('./hutten-daily-roost-deal.service', () => ({ HuttenDailyRoostDealService: class HuttenDailyRoostDealService {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { HuttenDailyHuntService, PIRATE_HULL_KEY, PIRATE_PLAN_HULL_KEY } from './hutten-daily-hunt.service';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

const mission = (key: string) => HUTTEN_DAILY_POOL.find((m) => m.key === key)!;
const sector = { layerId: 4, sectorX: 0, sectorY: 0, number: 1 };

function setup(locations: number[], options: { failAt?: number } = {}) {
  let created = 0;
  const repoRows: any[] = [];
  const dataSource: any = {
    getRepository: (entity: any) =>
      entity?.name === 'Layer'
        ? { findOneBy: async () => ({ id: 4, width: 48, height: 48, sectorSize: 12 }) }
        : {
            query: jest.fn().mockImplementation(async () => repoRows.map((a) => ({ id: a.id }))),
            findOneByOrFail: async () => repoRows[0],
            save: async (row: any) => row,
          },
    query: jest.fn().mockResolvedValue(locations.map((locationId) => ({ locationId }))),
    transaction: jest.fn(async (fn: any) => fn({ query: jest.fn().mockResolvedValue([]) })),
  };
  const npcFleet = {
    spawnPrivateShip: jest.fn(async () => {
      created += 1;
      if (options.failAt === created) throw new Error('Spawn fehlgeschlagen');
      return { id: 100 + created };
    }),
    removePrivateShip: jest.fn().mockResolvedValue(undefined),
  };
  const roostDeal = { open: jest.fn().mockResolvedValue(55) };
  const service = new HuttenDailyHuntService(dataSource, npcFleet as any, roostDeal as any, () => 0);
  return { service, npcFleet, roostDeal, repoRows, dataSource };
}

const assignment = (hunt?: object) => ({ id: 1, userId: 7, drawId: 1, missionKey: 'hunt-pirates', status: 'ACCEPTED', params: { sector, hunt } }) as any;

describe('HuttenDailyHuntService', () => {
  it('Auftrag 04: ein Piratenschiff, Alarmrot, privat, mit der Beute', async () => {
    const { service, npcFleet } = setup([11, 12, 13]);
    const params = await service.start(assignment(), mission('hunt-pirate'));
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledTimes(1);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: 'PIRATES',
        hullKey: PIRATE_HULL_KEY,
        planHullKey: PIRATE_PLAN_HULL_KEY,
        visibleTo: 7,
        alert: 'RED',
        cargo: [{ commodityId: 800000395, amount: 1 }],
      }),
    );
    expect(params.hunt).toMatchObject({ targets: 1, recovered: 0, dealId: null, commodityId: 800000395 });
  });

  it('Auftrag 09: drei Schiffe auf verschiedenen Feldern', async () => {
    const { service, npcFleet } = setup([11, 12, 13, 14]);
    const params = await service.start(assignment(), mission('hunt-pirates'));
    const locations = npcFleet.spawnPrivateShip.mock.calls.map((call: any[]) => call[0].locationId);
    expect(new Set(locations).size).toBe(3);
    expect(params.hunt?.shipIds).toHaveLength(3);
    expect(params.hunt?.targets).toBe(3);
  });

  it('bricht ab, wenn im Sektor zu wenig Platz ist', async () => {
    const { service, npcFleet } = setup([11, 12]);
    await expect(service.start(assignment(), mission('hunt-pirates'))).rejects.toThrow('kein Platz');
    expect(npcFleet.spawnPrivateShip).not.toHaveBeenCalled();
  });

  it('entfernt schon angelegte Schiffe, wenn ein Spawn fehlschlägt', async () => {
    const { service, npcFleet } = setup([11, 12, 13], { failAt: 3 });
    await expect(service.start(assignment(), mission('hunt-pirates'))).rejects.toThrow('Spawn fehlgeschlagen');
    expect(npcFleet.removePrivateShip).toHaveBeenCalledTimes(2);
  });

  it('der Deal am Roost erscheint erst, wenn alle geforderten Waren geborgen sind', async () => {
    const { service, roostDeal, repoRows } = setup([]);
    const row = assignment({ shipIds: [1, 2, 3], locationIds: [], commodityId: 800000395, targets: 3, recovered: 0, dealId: null });
    repoRows.push(row);
    await service.onRecovered({ userId: 7, wreckId: 1, commodityId: 800000395, amount: 1 });
    await service.onRecovered({ userId: 7, wreckId: 2, commodityId: 800000395, amount: 1 });
    expect(roostDeal.open).not.toHaveBeenCalled();
    expect(row.params.hunt.recovered).toBe(2);
    await service.onRecovered({ userId: 7, wreckId: 3, commodityId: 800000395, amount: 1 });
    expect(roostDeal.open).toHaveBeenCalledWith(row, expect.objectContaining({ key: 'hunt-pirates' }), 800000395, 3);
    expect(row.params.hunt).toMatchObject({ recovered: 3, dealId: 55 });
  });

  it('räumt Schiffe, Wracks, Deal und Ware ab', async () => {
    const { service, npcFleet } = setup([]);
    await service.cleanup(assignment({ shipIds: [101, 102], locationIds: [], commodityId: 800000395, targets: 3, recovered: 1, dealId: null }));
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(101, 7);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(102, 7);
  });
});
