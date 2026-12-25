import { DataSource } from 'typeorm';
import { AURODIUM_COMMODITY_ID, Faction, PRISONER_COMMODITY_ID } from '@swuniverse/shared';
import type { User } from '../../modules/auth/user.entity';
import { NpcKey } from '../../modules/auth/npc-account.service';
import { OrderBroadcastService } from '../../modules/order-broadcast/order-broadcast.service';
import { RankPromotionOrderService, rankPromotionMessage } from '../../modules/order-broadcast/rank-promotion-order.service';
import { PrestigeService } from '../../modules/prestige/prestige.service';
import { registerHuttenPointsGranter } from '../../modules/trade/prisoner-offer.hook';
import { PrisonerOfferService, PRISONER_HUTT_ORDER, prisonerFactionOrder } from '../../modules/trade/prisoner-offer.service';
import { connectIntegrationDatabase, createUser, factionId, resetDatabase } from './database';

const PRISONER = PRISONER_COMMODITY_ID;
const CREDITS = AURODIUM_COMMODITY_ID;
const HOUR_MS = 60 * 60 * 1000;

/** Standing offers for the commodity "Gefangener" at the faction supply post and the Hutt post. */
describe('Prisoner offers (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => { registerHuttenPointsGranter(null); await source?.destroy(); });

  let player: User;
  let huttPostId: number;
  let supplyPostId: number;
  let orders: Array<{ message: string; userId: number | null; npcKey: string | null }>;
  let granted: Array<{ userId: number; count: number }>;
  let messages: Array<{ userId: number; body: string }>;
  let service: PrisonerOfferService;

  let layerId: number;
  const post = async (name: string, networkId: number, ownerId: number, cx: number) => {
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const field = await source.getRepository('GalaxyField').save({ layerId, cx, cy: 1, fieldTypeId: fieldType.id });
    const locationId = (await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    return (await source.getRepository('TradePost').save({ name, networkId, ownerId, locationId })).id;
  };
  const now = new Date('2026-12-06T12:00:00+01:00');
  const account = (postId: number, commodityId: number, amount: number) =>
    source.getRepository('TradeAccountStorage').save({ tradePostId: postId, userId: player.id, commodityId, amount });
  const amountOf = async (postId: number, commodityId: number) =>
    (await source.getRepository('TradeAccountStorage').findOneBy({ tradePostId: postId, userId: player.id, commodityId }))?.amount ?? 0;
  const license = (postId: number) =>
    source.getRepository('TradeLicense').save({ tradePostId: postId, userId: player.id, startsAt: new Date(now.getTime() - HOUR_MS), expiresAt: new Date(now.getTime() + 30 * 24 * HOUR_MS), warningSentAt: null });

  beforeEach(async () => {
    orders = [];
    messages = [];
    granted = [];
    registerHuttenPointsGranter(async (userId, count) => { granted.push({ userId, count }); });
    const rebels = await factionId(source, Faction.REBEL_ALLIANCE);
    const hutts = await createUser(source, { isNpc: true, npcKey: NpcKey.HUTT_CARTEL });
    const supply = await createUser(source, { isNpc: true, npcKey: NpcKey.REBEL_SUPPLY, faction: Faction.REBEL_ALLIANCE, factionId: rebels });
    player = await createUser(source, { username: 'Lando', faction: Faction.REBEL_ALLIANCE, factionId: rebels });
    layerId = (await source.getRepository('Layer').save({ name: 'Handel', width: 5, height: 1 })).id;
    huttPostId = await post('The Roost', 3, hutts.id, 1);
    supplyPostId = await post('Versorgungskreuzer Freiheit', 1, supply.id, 2);
    await license(huttPostId);
    await license(supplyPostId);
    service = new PrisonerOfferService(
      source,
      new PrestigeService(source.getRepository('PrestigeHistoryEntry') as never),
      { sendSystem: async (userId: number, body: string) => { messages.push({ userId, body }); } } as never,
      { send: async (message: string, userId: number | null, _faction: unknown, npcKey: string | null = null) => { orders.push({ message, userId, npcKey }); } } as never,
    );
  });

  it('shows no offer without a prisoner', async () => {
    expect(await service.list(player.id, now)).toEqual({ offers: [] });
    expect(await service.sync()).toEqual({ opened: 0, closed: 0 });
    expect(orders).toEqual([]);
  });

  it('opens the offers and sends both orders once when a prisoner turns up', async () => {
    await account(huttPostId, PRISONER, 1);

    expect(await service.sync()).toEqual({ opened: 1, closed: 0 });
    expect(await service.sync()).toEqual({ opened: 0, closed: 0 });

    expect(orders).toEqual([
      { message: prisonerFactionOrder('REBEL_ALLIANCE'), userId: player.id, npcKey: null },
      { message: PRISONER_HUTT_ORDER, userId: player.id, npcKey: NpcKey.HUTT_CARTEL },
    ]);
    expect(prisonerFactionOrder('REBEL_ALLIANCE')).toContain('der Allianz');
    expect((await service.list(player.id, now)).offers).toMatchObject([
      { tradePostId: huttPostId, recipient: 'HUTT', rewardLabel: '100 Credits und 10 Hutten-Punkte', hasLicense: true, inAccount: 1 },
      { tradePostId: supplyPostId, recipient: 'FACTION', rewardLabel: '1000 Ansehen', hasLicense: true, inAccount: 0 },
    ]);
  });

  it('checks a single player on the hook and leaves the others to the maintenance run', async () => {
    const other = await createUser(source, { username: 'Han', faction: Faction.REBEL_ALLIANCE, factionId: await factionId(source, Faction.REBEL_ALLIANCE) });
    await account(huttPostId, PRISONER, 1);
    await source.getRepository('TradeAccountStorage').save({ tradePostId: huttPostId, userId: other.id, commodityId: PRISONER, amount: 1 });

    await service.check(player.id);
    expect(orders.filter((order) => order.userId === player.id)).toHaveLength(2);
    expect(orders.filter((order) => order.userId === other.id)).toHaveLength(0);

    expect(await service.run()).toBe('1 Gefangenen-Angebote geöffnet, 0 geschlossen');
    expect(orders.filter((order) => order.userId === other.id)).toHaveLength(2);
  });

  it('pays 1000 prestige at the supply post and writes the history entry and the system message', async () => {
    await account(supplyPostId, PRISONER, 1);

    expect(await service.redeem(player.id, supplyPostId, now)).toEqual({ message: 'Gefangener wurde an die Allianz übergeben.' });

    expect(await amountOf(supplyPostId, PRISONER)).toBe(0);
    const user = await source.getRepository('User').findOneByOrFail({ id: player.id });
    expect(user.prestige).toBe(player.prestige + 1000);
    expect(await source.getRepository('PrestigeHistoryEntry').find()).toMatchObject([
      { userId: player.id, amount: 1000, description: 'Für die Befreiung der Geisel hast du 1000 Ansehen erhalten' },
    ]);
    expect(messages).toEqual([{ userId: player.id, body: 'Gefangener wurde an die Allianz übergeben.' }]);
    expect((await service.list(player.id, now)).offers).toEqual([]);
  });

  describe('rank promotion while the player row is locked', () => {
    const emitted: number[] = [];
    const redeemWithPromotion = async () => {
      emitted.length = 0;
      await account(supplyPostId, PRISONER, 1);
      const prestige = new PrestigeService(source.getRepository('PrestigeHistoryEntry') as never);
      const broadcasts = new OrderBroadcastService(
        source.getRepository('OrderBroadcast') as never,
        null as never,
        source.getRepository('User') as never,
        { emitToUser: (userId: number) => { emitted.push(userId); } } as never,
        null as never,
      );
      new RankPromotionOrderService(prestige, broadcasts).onModuleInit();
      await new PrisonerOfferService(source, prestige, { sendSystem: async () => undefined } as never).redeem(player.id, supplyPostId, now);
    };

    it('stores the order in the same transaction instead of deadlocking', async () => {
      await redeemWithPromotion();

      expect(await source.getRepository('OrderBroadcast').find()).toMatchObject([
        { targetUserId: player.id, message: expect.stringContaining(rankPromotionMessage('').slice(0, 40)) },
      ]);
      expect(emitted).toEqual([player.id]);
    });

    it('keeps the booking when storing the order fails in SQL', async () => {
      await source.query('ALTER TABLE order_broadcasts ADD CONSTRAINT test_reject CHECK (false) NOT VALID');
      try {
        await redeemWithPromotion();
      } finally {
        await source.query('ALTER TABLE order_broadcasts DROP CONSTRAINT test_reject');
      }

      expect((await source.getRepository('User').findOneByOrFail({ id: player.id })).prestige).toBe(player.prestige + 1000);
      expect(await source.getRepository('OrderBroadcast').count()).toBe(0);
      expect(emitted).toEqual([]);
    });
  });

  it('pays 100 credits into the account at the Hutt post', async () => {
    await account(huttPostId, PRISONER, 2);
    await account(huttPostId, CREDITS, 5);

    await service.redeem(player.id, huttPostId, now);

    expect(await amountOf(huttPostId, PRISONER)).toBe(1);
    expect(await amountOf(huttPostId, CREDITS)).toBe(105);
    expect(messages[0].body).toMatch(/^Gefangener wurde an die Hutten übergeben\./);
    expect(granted).toEqual([{ userId: player.id, count: 10 }]);
    expect((await service.list(player.id, now)).offers).toHaveLength(2);
  });

  it('closes the offers when the prisoner is gone and reopens them with a new order for the next one', async () => {
    await account(huttPostId, PRISONER, 1);
    await service.sync();
    await service.redeem(player.id, huttPostId, now);
    expect(orders).toHaveLength(2);

    await account(supplyPostId, PRISONER, 1);
    await service.sync();

    expect(orders).toHaveLength(4);
  });

  it('refuses without a prisoner in the account, without a license and at a foreign supply post', async () => {
    await expect(service.redeem(player.id, huttPostId, now)).rejects.toThrow('Du hast keinen Gefangenen in deinem Warenkonto auf diesem Handelsposten');
    await source.getRepository('TradeLicense').delete({ userId: player.id, tradePostId: huttPostId });
    await account(huttPostId, PRISONER, 1);
    await expect(service.redeem(player.id, huttPostId, now)).rejects.toThrow('Handelslizenz für diesen Handelsposten erforderlich');
    const empire = await createUser(source, { isNpc: true, npcKey: NpcKey.EMPIRE_SUPPLY, faction: Faction.GALACTIC_EMPIRE, factionId: await factionId(source, Faction.GALACTIC_EMPIRE) });
    const foreignPostId = await post('Imperialer Versorgungsposten Besh', 2, empire.id, 3);
    await expect(service.redeem(player.id, foreignPostId, now)).rejects.toThrow('Dieser Posten nimmt von dir keine Gefangenen an');
    expect(await amountOf(huttPostId, PRISONER)).toBe(1);
  });
});
