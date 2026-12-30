import { DataSource } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { NpcKey } from '../../modules/auth/npc-account.service';
import type { User } from '../../modules/auth/user.entity';
import { loadRealGameData } from '../../modules/game-data/testing/real-game-data';
import { PrestigeService } from '../../modules/prestige/prestige.service';
import { TradeAccountTransferService } from '../../modules/trade/trade-account-transfer.service';
import { TradeDealService } from '../../modules/trade/trade-deal.service';
import { TradeFactionShopService } from '../../modules/trade/trade-faction-shop.service';
import { TradePostPresencePolicy } from '../../modules/trade/trade-post-presence.policy';
import { TradeStorageService } from '../../modules/trade/trade-storage.service';
import { connectIntegrationDatabase, createUser, factionId, resetDatabase } from './database';

const TIE = 'EMPIRE_FIGHTER_TIE_LN';
const TIE_HULL = 800000291;
const DAY_MS = 24 * 60 * 60 * 1000;

describe('prestige shop (PostgreSQL)', () => {
  const gameData = loadRealGameData();
  let source: DataSource;
  let player: User;
  let postId: number;
  let locationId: number;
  let shop: TradeFactionShopService;
  let createShip: jest.Mock;

  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  afterAll(async () => source?.destroy());
  beforeEach(async () => {
    await resetDatabase(source, { withoutShipClasses: true });
    const supply = await createUser(source, { isNpc: true, npcKey: NpcKey.EMPIRE_SUPPLY });
    player = await createUser(source, { faction: Faction.GALACTIC_EMPIRE, factionId: await factionId(source, Faction.GALACTIC_EMPIRE), prestige: 150 });
    const layer = await source.getRepository('Layer').save({ name: 'Handel', width: 1, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
    locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    postId = (await source.getRepository('TradePost').save({ name: 'Versorgungsstelle', networkId: 1, ownerId: supply.id, locationId, storageLimit: 1000 })).id;
    await source.getRepository('TradeLicense').save({ tradePostId: postId, userId: player.id, startsAt: new Date(Date.now() - DAY_MS), expiresAt: new Date(Date.now() + DAY_MS) });
    const repo = source.getRepository('ShipClassDef');
    await repo.save(repo.create({ ...gameData.getShipClassDefByKey(TIE), id: undefined } as object));
    const prestige = new PrestigeService(source.getRepository('PrestigeHistoryEntry') as never);
    const deals = new TradeDealService(source, new TradeStorageService(source), prestige, gameData);
    shop = new TradeFactionShopService(source, prestige, deals, gameData);
    createShip = jest.fn();
    shop.registerFulfillment({ createShip } as never);
  });

  const stock = async () =>
    (await source.getRepository('TradeAccountStorage').findOneBy({ tradePostId: postId, userId: player.id, commodityId: TIE_HULL }))?.amount ?? 0;

  it('offers a TIE with the values it will fly with, without a saved buildplan', async () => {
    const { posts } = await shop.list(player.id);
    expect(posts[0].ships).toEqual([
      expect.objectContaining({
        shipClassKey: TIE, price: 110, delivery: 'HULL', buildplanName: expect.any(String),
        buildplan: expect.objectContaining({ hull: 140, shield: 0, warpdrive: 0, torpedo: null }),
      }),
    ]);
  });

  it('puts the hull into the account, from where a freighter carries it away', async () => {
    expect((await shop.buy(player.id, postId, TIE)).message).toContain('liegt als Rumpf in deinem Warenkonto');
    expect(await stock()).toBe(1);
    expect(createShip).not.toHaveBeenCalled();
    expect((await source.getRepository('User').findOneByOrFail({ id: player.id })).prestige).toBe(40);
    await expect(shop.buy(player.id, postId, TIE)).rejects.toThrow('nicht genügend Ansehen');
    expect(await stock()).toBe(1);

    const shipClassId = (await source.getRepository('ShipClassDef').save({ key: 'TRADER', name: 'Händler', category: 'SHIP', role: 'FREIGHTER' })).id;
    const station = await source.getRepository('Spacecraft').save({ name: 'Andockring', userId: player.id, shipClassId, locationId, kind: 'STATION', runtimeSystems: {} });
    await source.getRepository('TradePost').update(postId, { stationId: station.id });
    const freighter = await source.getRepository('Spacecraft').save({ name: 'Zeta', userId: player.id, shipClassId, locationId, dockedAtId: station.id, energy: 10, cargoMax: 50, runtimeSystems: {} });
    const transfer = new TradeAccountTransferService(source, new TradePostPresencePolicy(), new TradeStorageService(source), gameData, { register: jest.fn() } as never);
    const result = await transfer.transfer(freighter.id, player.id, postId, 'FROM_ACCOUNT', [{ commodityId: TIE_HULL, amount: 1 }]);
    expect(result).toMatchObject({ transferred: [{ commodityId: TIE_HULL, amount: 1 }], messages: [] });
    expect(await stock()).toBe(0);
  });
});
