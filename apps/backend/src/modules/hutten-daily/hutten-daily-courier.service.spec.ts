jest.mock('../starmap/entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('../npc-fleet/npc-fleet.service', () => ({ NpcFleetService: class NpcFleetService {} }));
jest.mock('../auth/npc-account.service', () => ({ NpcKey: { HUTT_CARTEL: 'HUTT_CARTEL' } }));
jest.mock('../spacecraft/movement-reaction.port', () => ({ MOVEMENT_REACTIONS: 'MR' }));
jest.mock('../spacecraft/transfer.service', () => ({ TransferService: class TransferService {} }));
jest.mock('../spacecraft/entities/spacecraft-wreck.entity', () => ({ SpacecraftWreck: class SpacecraftWreck {} }));
jest.mock('../order-broadcast/order-broadcast.service', () => ({ OrderBroadcastService: class OrderBroadcastService {} }));
jest.mock('./hutten-daily-smuggle.service', () => ({ HuttenDailySmuggleService: class HuttenDailySmuggleService {} }));
jest.mock('./hutten-daily-roost-deal.service', () => ({ HuttenDailyRoostDealService: class HuttenDailyRoostDealService {} }));
jest.mock('./hutten-daily.service', () => ({ HUTTEN_DAILY_RANDOM: 'R', HuttenDailyService: class HuttenDailyService {} }));

import { HuttenDailyCourierService, COURIER_HULL_KEY } from './hutten-daily-courier.service';
import { HuttenDailyScenarioRouter } from './hutten-daily-scenario.router';
import { HUTTEN_DAILY_POOL } from './hutten-daily.pool';
import { withHold } from '../spacecraft/testing/fake-hold';

const courierMission = HUTTEN_DAILY_POOL.find((m) => m.key === 'data-courier')!;
const assignment = (params: object = {}) =>
  ({ id: 1, userId: 7, drawId: 1, missionKey: 'data-courier', status: 'ACCEPTED', params } as any);

function courierService(rows: Array<{ locationId: number }>) {
  const dataSource: any = {
    getRepository: () => ({ findOneBy: async () => ({ id: 4, width: 48, height: 48, sectorSize: 12 }) }),
    query: jest.fn().mockResolvedValue(rows),
    transaction: jest.fn(async (fn: any) => fn({ query: jest.fn().mockResolvedValue([]) })),
  };
  const npcFleet = {
    spawnPrivateShip: jest.fn().mockResolvedValue({ id: 99 }),
    removePrivateShip: jest.fn().mockResolvedValue(undefined),
  };
  const reactions: any[] = [];
  const service = new HuttenDailyCourierService(dataSource, npcFleet as any, { open: jest.fn() } as any, {} as any, { send: jest.fn() } as any, reactions, () => 0);
  return { service, npcFleet, dataSource, reactions };
}

describe('HuttenDailyCourierService', () => {
  it('legt beim Annehmen ein privates YT-1300-Kurierschiff mit dem Datenspeicher an', async () => {
    const { service, npcFleet } = courierService([{ locationId: 11 }, { locationId: 12 }]);
    const params = await service.start(
      assignment({ sector: { layerId: 4, sectorX: 0, sectorY: 0, number: 1 } }),
      courierMission,
    );
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: 'HUTT_CARTEL',
        hullKey: COURIER_HULL_KEY,
        locationId: 11,
        visibleTo: 7,
        cargo: [{ commodityId: 800000391, amount: 1 }],
      }),
    );
    expect(params.courier).toEqual({ shipId: 99, locationId: 11, commodityId: 800000391, handedOver: false, dealId: null });
  });

  it('bricht ab, wenn im Sektor kein Platz ist', async () => {
    const { service, npcFleet } = courierService([]);
    await expect(
      service.start(assignment({ sector: { layerId: 4, sectorX: 0, sectorY: 0, number: 1 } }), courierMission),
    ).rejects.toThrow('kein Platz');
    expect(npcFleet.spawnPrivateShip).not.toHaveBeenCalled();
  });

  it('meldet sich als Bewegungsreaktion an', () => {
    const { service, reactions } = courierService([]);
    service.onModuleInit();
    service.onModuleInit();
    expect(reactions).toEqual([service]);
  });

  it('räumt Schiff, Wracks und Ware ab', async () => {
    const { service, npcFleet } = courierService([]);
    await service.cleanup(assignment({ courier: { shipId: 99, locationId: 11, commodityId: 800000391, handedOver: true, dealId: 3 } }));
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(99, 7);
  });
});

describe('Übergabe des Kuriers', () => {
  const courierParams = { shipId: 99, locationId: 11, commodityId: 800000391, handedOver: false, dealId: null };

  function handoverSetup() {
    const row = assignment({ courier: { ...courierParams } });
    const hold = [{ spacecraftId: 99, commodityId: 800000391, amount: 1 }];
    let claims = 0;
    const managerQuery = jest.fn(async (sql: string) => {
      if (sql.includes('JOIN spacecraft p')) return [{ '?column?': 1 }];
      if (sql.includes('"cargoMax" AS max')) return [{ max: 5 }];
      if (sql.includes('UPDATE hutten_daily_assignments')) return (claims += 1) === 1 ? [{ id: 1 }] : [];
      return [];
    });
    const dataSource: any = {
      getRepository: () => ({
        query: jest.fn(async () => [{ id: 1 }]),
        findOneByOrFail: jest.fn(async () => row),
        save: jest.fn(async (r: any) => r),
      }),
      transaction: jest.fn(async (fn: any) => fn(withHold({ query: managerQuery }, () => hold))),
    };
    const npcFleet = { removePrivateShip: jest.fn().mockResolvedValue(undefined) };
    const roostDeal = { open: jest.fn().mockResolvedValue(8) };
    const service = new HuttenDailyCourierService(dataSource, npcFleet as any, roostDeal as any, {} as any, { send: jest.fn() } as any, [], () => 0);
    return { service, npcFleet, roostDeal, row };
  }

  it('übergibt genau einmal, legt den Deal an und entfernt den Kurier', async () => {
    const { service, npcFleet, roostDeal, row } = handoverSetup();
    const context: any = { participants: [{ id: 24, userId: 7 }] };
    await service.afterTransition(context);
    expect(roostDeal.open).toHaveBeenCalledTimes(1);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(99, 7);
    expect(row.params.courier).toMatchObject({ handedOver: true, dealId: 8 });
  });

  it('übergibt kein zweites Mal, auch wenn die Ankunft erneut gemeldet wird', async () => {
    const { service, npcFleet, roostDeal } = handoverSetup();
    const context: any = { participants: [{ id: 24, userId: 7 }] };
    await service.afterTransition(context);
    await service.afterTransition(context);
    expect(roostDeal.open).toHaveBeenCalledTimes(1);
    expect(npcFleet.removePrivateShip).toHaveBeenCalledTimes(1);
  });
});

describe('HuttenDailyScenarioRouter', () => {
  it('verteilt Start und Aufräumen nach Szenario', async () => {
    const transfer = { registerWreckRecoveryListener: jest.fn() };
    const salvage = { start: jest.fn().mockResolvedValue({ debris: 1 }), cleanup: jest.fn(), onRecovered: jest.fn() };
    const courier = { start: jest.fn().mockResolvedValue({ courier: 1 }), cleanup: jest.fn(), onRecovered: jest.fn() };
    const hunt = { start: jest.fn().mockResolvedValue({ hunt: 1 }), cleanup: jest.fn(), onRecovered: jest.fn() };
    const distress = { start: jest.fn().mockResolvedValue({ distress: 1 }), cleanup: jest.fn(), onRecovered: jest.fn() };
    const router = new HuttenDailyScenarioRouter(transfer as any, salvage as any, courier as any, hunt as any, distress as any, {} as any, {} as any, { onRecovered: jest.fn() } as any);
    const salvageMission = HUTTEN_DAILY_POOL.find((m) => m.key === 'salvage')!;
    expect(await router.start(assignment(), courierMission, new Date(), new Date())).toEqual({ courier: 1 });
    expect(await router.start(assignment(), salvageMission, new Date(), new Date())).toEqual({ debris: 1 });
    await router.cleanup(assignment({ courier: {} }), courierMission);
    await router.cleanup(assignment({ debris: {} }), salvageMission);
    await router.cleanup(assignment({ hunt: {} }), HUTTEN_DAILY_POOL.find((m) => m.key === 'hunt-pirate')!);
    expect(await router.start(assignment(), HUTTEN_DAILY_POOL.find((m) => m.key === 'hunt-pirate')!, new Date(), new Date())).toEqual({ hunt: 1 });
    expect(courier.cleanup).toHaveBeenCalledTimes(1);
    expect(salvage.cleanup).toHaveBeenCalledTimes(1);
    expect(hunt.cleanup).toHaveBeenCalledTimes(1);
    const notsignal = HUTTEN_DAILY_POOL.find((m) => m.key === 'distress-signal')!;
    expect(await router.start(assignment(), notsignal, new Date(), new Date())).toEqual({ distress: 1 });
    await router.cleanup(assignment({ distress: {} }), notsignal);
    expect(distress.cleanup).toHaveBeenCalledTimes(1);
  });

  it('leitet das Bergen aus Wracks an beide Szenarien weiter', async () => {
    const transfer = { registerWreckRecoveryListener: jest.fn() };
    const salvage = { onRecovered: jest.fn() };
    const courier = { onRecovered: jest.fn() };
    const hunt = { onRecovered: jest.fn() };
    const distress = { onRecovered: jest.fn() };
    const router = new HuttenDailyScenarioRouter(transfer as any, salvage as any, courier as any, hunt as any, distress as any, {} as any, {} as any, { onRecovered: jest.fn() } as any);
    router.onModuleInit();
    const listener = transfer.registerWreckRecoveryListener.mock.calls[0][0];
    const info = { userId: 7, wreckId: 1, commodityId: 800000391, amount: 1 };
    await listener(info);
    expect(salvage.onRecovered).toHaveBeenCalledWith(info);
    expect(courier.onRecovered).toHaveBeenCalledWith(info);
    expect(hunt.onRecovered).toHaveBeenCalledWith(info);
    expect(distress.onRecovered).toHaveBeenCalledWith(info);
  });
});

describe('Zweistufiger Schmuggel (Auftrag 06)', () => {
  const mission06 = HUTTEN_DAILY_POOL.find((m) => m.key === 'dangerous-spice-smuggle')!;
  const leg2 = { shipId: 77, locationId: 31, sectorNumber: 9, takeCommodityId: 800000393, giveCommodityId: 800000394, swapped: false };

  function swapSetup(opts: { hasRohspice?: boolean; sameField?: boolean } = {}) {
    const row: any = {
      id: 1, userId: 7, status: 'ACCEPTED', missionKey: 'dangerous-spice-smuggle',
      params: { courier: { shipId: 99, locationId: 11, commodityId: 800000393, handedOver: true, dealId: null }, chase: { plan: [3], spawned: 3, shipIds: [201, 202] }, leg2: { ...leg2 } },
    };
    const hold = [
      { spacecraftId: 24, commodityId: 800000393, amount: opts.hasRohspice === false ? 0 : 1 },
      { spacecraftId: 77, commodityId: 800000394, amount: 1 },
    ];
    let claims = 0;
    const managerQuery = jest.fn(async (sql: string) => {
      if (sql.includes('JOIN spacecraft p')) return opts.sameField === false ? [] : [{ x: 1 }];
      if (sql.includes('UPDATE hutten_daily_assignments')) return (claims += 1) === 1 ? [[{ id: 1 }], 1] : [[], 0];
      return [];
    });
    const dataSource: any = {
      getRepository: () => ({ query: jest.fn(async () => [{ id: 1 }]), findOneByOrFail: jest.fn(async () => row), save: jest.fn(async (r: any) => r) }),
      transaction: jest.fn(async (fn: any) => fn(withHold({ query: managerQuery }, () => hold))),
    };
    const npcFleet = { removePrivateShip: jest.fn().mockResolvedValue(undefined) };
    const roostDeal = { open: jest.fn().mockResolvedValue(12) };
    const smuggle = { start: jest.fn(() => ({ chase: { plan: [2, 2], spawned: 0, shipIds: [] } })) };
    const orders = { send: jest.fn() };
    const service = new HuttenDailyCourierService(dataSource, npcFleet as any, roostDeal as any, smuggle as any, orders as any, [], () => 0);
    return { service, row, npcFleet, roostDeal, smuggle, managerQuery, orders };
  }
  const context = { participants: [{ id: 24, userId: 7 }] } as any;

  it('startet mit dem Rohspice', async () => {
    const { service, npcFleet } = courierService([{ locationId: 11 }]);
    const params = await service.start(
      assignment({ userId: 7, sector: { layerId: 4, sectorX: 0, sectorY: 0, number: 1 } }),
      mission06,
    );
    expect(npcFleet.spawnPrivateShip).toHaveBeenCalledWith(expect.objectContaining({ cargo: [{ commodityId: 800000393, amount: 1 }] }));
    expect(params.courier?.commodityId).toBe(800000393);
  });

  it('tauscht Rohspice gegen Spice, legt den Deal an, startet neue Verfolger und entfernt die Station', async () => {
    const { service, row, npcFleet, roostDeal, smuggle, orders } = swapSetup();
    await service.afterTransition(context);
    expect(orders.send).toHaveBeenCalledWith('Hier hast du dein Spice. Jetzt komm zur Basis. Beeil dich!', 7, null, 'HUTT_CARTEL');
    expect(roostDeal.open).toHaveBeenCalledWith(row, mission06, 800000394);
    expect(smuggle.start).toHaveBeenCalled();
    expect(npcFleet.removePrivateShip).toHaveBeenCalledWith(77, 7);
    expect(row.params.courier).toMatchObject({ commodityId: 800000394, locationId: 31, dealId: 12 });
    expect(row.params.chase).toEqual({ plan: [2, 2], spawned: 0, shipIds: [201, 202] });
  });

  it('kein Tausch ohne Rohspice, auf einem anderen Feld oder ein zweites Mal', async () => {
    const without = swapSetup({ hasRohspice: false });
    await without.service.afterTransition(context);
    expect(without.roostDeal.open).not.toHaveBeenCalled();
    const elsewhere = swapSetup({ sameField: false });
    await elsewhere.service.afterTransition(context);
    expect(elsewhere.roostDeal.open).not.toHaveBeenCalled();
    const twice = swapSetup();
    await twice.service.afterTransition(context);
    await twice.service.afterTransition(context);
    expect(twice.roostDeal.open).toHaveBeenCalledTimes(1);
    expect(twice.orders.send).toHaveBeenCalledTimes(1);
  });
});
