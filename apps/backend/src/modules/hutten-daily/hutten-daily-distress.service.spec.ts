jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { HUTT_CARTEL: 'HUTT_CARTEL' } }));
jest.mock('../order-broadcast/order-broadcast.service', () => ({ OrderBroadcastService: class OrderBroadcastService {} }));
jest.mock('../spacecraft/entities/spacecraft-wreck.entity', () => ({ SpacecraftWreck: class SpacecraftWreck {} }));
jest.mock('../spacecraft/movement-reaction.port', () => ({ MOVEMENT_REACTIONS: 'MR' }));
jest.mock('./hutten-daily-roost-deal.service', () => ({ HuttenDailyRoostDealService: class HuttenDailyRoostDealService {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { HuttenDailyDistressService, hintMessage, sectorNumberOf } from './hutten-daily-distress.service';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';

const mission = HUTTEN_DAILY_POOL.find((m) => m.key === 'distress-signal')!;
const assignment = (params: object, id = 1) => ({ id, userId: 7, drawId: 1, missionKey: 'distress-signal', status: 'ACCEPTED', params }) as any;
const baseSector = { layerId: 4, sectorX: 0, sectorY: 0, number: 1 };

describe('Notsignal: Hilfsfunktionen', () => {
  it('nummeriert Sektoren wie die Karte', () => {
    const layer = { width: 48, height: 48, sectorSize: 12 };
    expect(sectorNumberOf(layer, 0, 0)).toBe(1);
    expect(sectorNumberOf(layer, 0, 1)).toBe(5);
    expect(sectorNumberOf(layer, 3, 3)).toBe(16);
  });
  it('formuliert die Order 66 des Hutten', () => {
    expect(hintMessage(7)).toBe('Gut gemacht, scheinbar stammt das Signal von Sektor 7.');
  });
});

/** Abwechslungsreicher Zufall, damit verschiedene Sektoren gewürfelt werden. */
function noise() {
  let i = 0;
  return () => ((i += 1) * 0.37) % 1;
}

describe('HuttenDailyDistressService', () => {
  function setup(rowsPerSector: number[][]) {
    let call = 0;
    const wrecks: any[] = [];
    const manager = {
      save: jest.fn(async (_e: any, row: any) => ({ ...row, id: 50 + wrecks.push(row) })),
      create: jest.fn((_e: any, row: any) => row),
      query: jest.fn().mockResolvedValue([]),
    };
    const dataSource: any = {
      getRepository: () => ({ findOneBy: async () => ({ id: 4, width: 48, height: 48, sectorSize: 12 }) }),
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM ship_class_defs')) return [{ id: 3 }];
        const rows = rowsPerSector[Math.min(call, rowsPerSector.length - 1)] ?? [];
        call += 1;
        return rows.map((locationId) => ({ locationId }));
      }),
      transaction: jest.fn(async (fn: any) => fn(manager)),
    };
    const npcFleet = {
      spawnPrivateShip: jest.fn().mockResolvedValue({ id: 900 }),
      removePrivateShip: jest.fn().mockResolvedValue(undefined),
    };
    const orders = { send: jest.fn().mockResolvedValue({}) };
    const service = new HuttenDailyDistressService(dataSource, npcFleet as any, { open: jest.fn() } as any, orders as any, [], noise());
    return { service, npcFleet, wrecks, dataSource, orders };
  }

  it('legt n Hinweis-Trümmerfelder in verschiedenen Sektoren und den Frachter an', async () => {
    const { service, npcFleet, wrecks } = setup([[11], [21], [31], [41]]);
    const params = await service.start(assignment({ sector: baseSector, stages: 3 }), mission);
    expect(wrecks).toHaveLength(3);
    expect(wrecks.every((w) => w.ownerUserId === 7 && w.cargo[0].commodityId === 800000391)).toBe(true);
    const distress = params.distress!;
    expect(distress.hints).toHaveLength(3);
    expect(distress.hints[0].sectorNumber).toBe(1);
    const numbers = [...distress.hints.map((h) => h.sectorNumber), distress.freighter.sectorNumber];
    expect(new Set(numbers).size).toBe(4);
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(
      expect.objectContaining({
        visibleTo: 7,
        cargo: [{ commodityId: 800000390, amount: 1 }, { commodityId: 800000391, amount: 1 }],
      }),
    );
    expect(params.stages).toBe(3);
  });

  it('bricht ohne Platz im ersten Sektor ab und legt nichts an', async () => {
    const { service, npcFleet, wrecks } = setup([[]]);
    await expect(service.start(assignment({ sector: baseSector, stages: 2 }), mission)).rejects.toThrow('kein Platz');
    expect(wrecks).toHaveLength(0);
    expect(npcFleet.spawnPrivateShip).not.toHaveBeenCalled();
  });

  it('räumt Frachter, Wracks, Deals und beide Waren ab', async () => {
    const { service, npcFleet, dataSource } = setup([[1]]);
    await service.cleanup(
      assignment({
        distress: { hints: [], freighter: { shipId: 900, locationId: 1, sectorNumber: 4 }, handedOver: true, dealIds: [3, 4], dealsTaken: 0 },
      }),
    );
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(900, 7);
    expect(dataSource.transaction).toHaveBeenCalled();
  });
});
