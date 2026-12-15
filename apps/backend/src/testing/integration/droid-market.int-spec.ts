import { Faction } from '@swuniverse/shared';
import { DataSource } from 'typeorm';
import { NpcKey } from '../../modules/auth/npc-account.service';
import type { User } from '../../modules/auth/user.entity';
import { CrewAssignment } from '../../modules/colony/entities/crew-assignment.entity';
import { Crew } from '../../modules/colony/entities/crew.entity';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { MessagingService } from '../../modules/messaging/messaging.service';
import { PrestigeService } from '../../modules/prestige/prestige.service';
import { CrewSkill } from '../../modules/spacecraft/entities/crew-skill.entity';
import { Spacecraft } from '../../modules/spacecraft/entities/spacecraft.entity';
import { DroidMarketService } from '../../modules/trade/droid-market.service';
import { DroidAuction } from '../../modules/trade/entities/droid-auction.entity';
import { TradeCrewPickupService } from '../../modules/trade/trade-crew-pickup.service';
import { TradeDeletionHandler } from '../../modules/trade/trade-deletion.handler';
import { TradePostPresencePolicy } from '../../modules/trade/trade-post-presence.policy';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const DOONIUM = 800000276;
const DAY_MS = 86_400_000;

describe('Droid market (PostgreSQL)', () => {
  let db: DataSource;
  let gameData: GameDataService;
  let market: DroidMarketService;
  let han: User;
  let lando: User;
  let postId: number;
  let locationId: number;
  // 03:00 in Berlin.
  const night = new Date('2026-12-11T02:00:00Z');
  const day = new Date('2026-12-11T12:00:00Z');
  const end = new Date('2026-12-13T02:00:00Z');

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    gameData = new GameDataService(db);
    await gameData.onModuleInit();
  });
  afterAll(async () => db?.destroy());
  beforeEach(async () => {
    await resetDatabase(db);
    const hutts = await createUser(db, { isNpc: true, npcKey: NpcKey.HUTT_CARTEL });
    han = await createUser(db, { username: 'Han', faction: Faction.REBEL_ALLIANCE, prestige: 100 });
    lando = await createUser(db, { username: 'Lando', faction: Faction.REBEL_ALLIANCE, prestige: 100 });
    const layer = await db.getRepository('Layer').save({ name: 'Markt', width: 1, height: 1 });
    const field = await db.getRepository('GalaxyField').save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: 1 });
    locationId = (await db.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id;
    postId = (await db.getRepository('TradePost').save({ name: 'The Roost', networkId: 3, ownerId: hutts.id, locationId, storageLimit: 1000 })).id;
    for (const user of [han, lando]) {
      await db.getRepository('TradeLicense').save({ tradePostId: postId, userId: user.id, startsAt: night, expiresAt: new Date(night.getTime() + 90 * DAY_MS), warningSentAt: null });
      await db.getRepository('TradeAccountStorage').save({ tradePostId: postId, userId: user.id, commodityId: DOONIUM, amount: 100 });
    }
    const messaging = new MessagingService(
      db.getRepository('Message') as never, db.getRepository('User') as never, {} as never, { emitToUser: () => undefined } as never, {} as never,
    );
    market = new DroidMarketService(db, new PrestigeService(db.getRepository('PrestigeHistoryEntry') as never), messaging, gameData);
  });

  const auction = (values: Partial<DroidAuction> = {}) =>
    db.getRepository(DroidAuction).save({
      name: 'B1-4711', rank: 'LIEUTENANT', skills: [{ position: 'TECHNICAL', expertise: 2500 }, { position: 'SCIENCE', expertise: 40 }],
      wantCommodityId: DOONIUM, bidderId: null, amount: 0, startsAt: night, endsAt: end, completedAt: null, ...values,
    } as DroidAuction);
  const stock = async (user: User) =>
    (await db.getRepository('TradeAccountStorage').findOneBy({ tradePostId: postId, userId: user.id, commodityId: DOONIUM }))?.amount ?? 0;
  const prestige = async (user: User) => (await db.getRepository('User').findOneByOrFail({ id: user.id })).prestige;
  const inbox = async (user: User) => (await db.getRepository('Message').findBy({ recipientId: user.id })).map((message) => message.body as string);

  it('opens 3 to 7 auctions until 03:00 two days later, and none while some run', async () => {
    for (let round = 0; round < 20; round += 1) {
      await db.getRepository(DroidAuction).clear();
      await market.run(night);
      const auctions = await db.getRepository(DroidAuction).find();
      expect(auctions.length).toBeGreaterThanOrEqual(3);
      expect(auctions.length).toBeLessThanOrEqual(7);
      for (const entry of auctions) {
        expect(entry.endsAt).toEqual(end);
        expect(entry.skills[0].expertise).toBe(Math.max(...entry.skills.map((skill) => skill.expertise)));
        expect(new Set(entry.skills.map((skill) => skill.position)).size).toBe(entry.skills.length);
        if (entry.wantCommodityId !== null) expect(gameData.getCommodity(entry.wantCommodityId)?.isTradeable).toBe(true);
      }
      await market.run(day);
      expect(await db.getRepository(DroidAuction).count()).toBe(auctions.length);
    }
  });

  it('ends at 03:00 the day after tomorrow even when started by hand, also across the clock change', async () => {
    await market.run(day);
    expect((await db.getRepository(DroidAuction).find())[0].endsAt).toEqual(end);
    await db.getRepository(DroidAuction).clear();
    await market.run(new Date('2027-03-27T02:00:00Z'));
    expect((await db.getRepository(DroidAuction).find())[0].endsAt).toEqual(new Date('2027-03-29T01:00:00Z'));
  });

  it('holds the highest bid and gives it back when somebody bids more', async () => {
    const { id } = await auction();
    await market.bid(id, han.id, 30, day);
    expect(await stock(han)).toBe(70);
    await market.bid(id, han.id, 40, day);
    expect(await stock(han)).toBe(60);
    await expect(market.bid(id, lando.id, 40, day)).rejects.toThrow('höher als das aktuelle Gebot');
    await market.bid(id, lando.id, 41, day);
    expect([await stock(han), await stock(lando)]).toEqual([100, 59]);
    expect(await inbox(han)).toEqual([expect.stringContaining('überboten')]);
    expect(await market.overview(lando.id, day)).toMatchObject({
      hasLicense: true,
      auctions: [{ name: 'B1-4711', rankLabel: 'Leutnant', amount: 41, bidder: { name: 'Lando' }, isOwnBid: true, currency: { commodityId: DOONIUM } }],
    });
  });

  it('can also be paid with prestige', async () => {
    const { id } = await auction({ wantCommodityId: null });
    await market.bid(id, han.id, 60, day);
    await expect(market.bid(id, lando.id, 101, day)).rejects.toThrow('nicht genügend Ansehen');
    await market.bid(id, lando.id, 61, day);
    expect([await prestige(han), await prestige(lando)]).toEqual([100, 39]);
  });

  it('refuses bids without license, goods or a running auction', async () => {
    const { id } = await auction();
    const stranger = await createUser(db);
    await expect(market.bid(id, stranger.id, 1, day)).rejects.toThrow('Handelslizenz');
    expect(await market.overview(stranger.id, day)).toMatchObject({ hasLicense: false, auctions: [] });
    await expect(market.bid(id, han.id, 101, day)).rejects.toThrow('Nicht genügend');
    for (const amount of [0, -1, 1.5, Number.NaN, '5' as never]) await expect(market.bid(id, han.id, amount, day)).rejects.toThrow('Ungültiges Gebot');
    await expect(market.bid(id, han.id, 5, end)).rejects.toThrow('nicht mehr verfügbar');
    await expect(market.bid(id, han.id, 5, new Date(night.getTime() - 1))).rejects.toThrow('nicht mehr verfügbar');
    expect(await stock(han)).toBe(100);
  });

  it('neither loses nor doubles goods when many bid at once', async () => {
    const { id } = await auction();
    await Promise.allSettled([10, 20, 30, 40, 50].flatMap((amount) => [market.bid(id, han.id, amount, day), market.bid(id, lando.id, amount + 5, day)]));
    const { amount, bidderId } = await db.getRepository(DroidAuction).findOneByOrFail({ id });
    expect(amount).toBe(55);
    expect(bidderId).toBe(lando.id);
    expect([await stock(han), await stock(lando)]).toEqual([100, 45]);
  });

  it('hands the droid to the winner once and withdraws unsold ones', async () => {
    const sold = await auction();
    const unsold = await auction({ name: 'B1-0815' });
    await market.bid(sold.id, han.id, 30, day);
    await Promise.all([market.run(end), market.run(end)]);

    const crew = await db.getRepository(Crew).find();
    expect(crew).toMatchObject([{ userId: han.id, name: 'B1-4711', rank: 'LIEUTENANT', speciesId: 0 }]);
    expect(await db.getRepository(CrewAssignment).find()).toMatchObject([{ userId: han.id, tradePostId: postId }]);
    expect(await db.getRepository(CrewSkill).find({ order: { expertise: 'DESC' } })).toMatchObject([
      { position: 'TECHNICAL', expertise: 2500 }, { position: 'SCIENCE', expertise: 40 },
    ]);
    expect(await inbox(han)).toEqual([expect.stringContaining('B1-4711 ersteigert')]);
    expect(await db.getRepository(DroidAuction).existsBy({ id: unsold.id })).toBe(false);
    expect((await market.overview(lando.id, end)).sold).toMatchObject([{ name: 'B1-4711', amount: 30, bidder: { name: 'Han' } }]);
    // The next auctions start right away.
    expect((await market.overview(lando.id, new Date(end.getTime() + 1))).auctions.length).toBeGreaterThanOrEqual(3);
    expect(await stock(han)).toBe(70);
  });

  it('goes on without a bid when the highest bidder leaves the game', async () => {
    const open = await auction();
    await auction({ bidderId: han.id, amount: 5, completedAt: night });
    await market.bid(open.id, han.id, 30, day);
    const handler = new TradeDeletionHandler({} as never, { abandonOwnedBy: async () => undefined } as never);
    await db.transaction((manager) => handler.delete(manager, han.id));
    await db.getRepository('User').delete({ id: han.id });
    expect(await db.getRepository(DroidAuction).find()).toMatchObject([{ id: open.id, bidderId: null, amount: 0 }]);
    await market.bid(open.id, lando.id, 1, day);
  });

  describe('picking up waiting crew', () => {
    let pickup: TradeCrewPickupService;
    let ship: Spacecraft;

    beforeEach(async () => {
      pickup = new TradeCrewPickupService(db, new TradePostPresencePolicy(), gameData);
      const hull = await db.getRepository('ShipClassDef').save({ key: 'ABHOLER', name: 'Abholer', category: 'SHIP', role: 'SCOUT' });
      ship = await db.getRepository(Spacecraft).save({ name: 'Falke', userId: han.id, shipClassId: hull.id, locationId, crew: 0, crewMax: 2, energy: 5 });
      for (const user of [han, han, han, lando]) await wait(user);
    });
    async function wait(user: User) {
      const { id } = await db.getRepository(Crew).save({ userId: user.id, name: 'Wartend' });
      await db.getRepository(CrewAssignment).save({ crewId: id, userId: user.id, tradePostId: postId, slot: 'SCIENCE' as never });
    }
    const state = async () => db.getRepository(Spacecraft).findOneByOrFail({ id: ship.id });

    it('takes own crew aboard until the quarters are full', async () => {
      expect(await pickup.pickUp(ship.id, han.id, postId)).toEqual({ message: '2 Crewmitglieder kamen an Bord, 1 haben keinen Platz mehr' });
      expect(await state()).toMatchObject({ crew: 2, energy: 4 });
      expect(await db.getRepository(CrewAssignment).countBy({ tradePostId: postId, userId: han.id })).toBe(1);
      expect(await db.getRepository(CrewAssignment).countBy({ tradePostId: postId, userId: lando.id })).toBe(1);
      await expect(pickup.pickUp(ship.id, han.id, postId)).rejects.toThrow('Nicht genug Crewkapazität');
    });

    it('refuses without energy, crew of its own, at another place, or for foreign ships', async () => {
      await expect(pickup.pickUp(ship.id, lando.id, postId)).rejects.toThrow('Schiff nicht gefunden');
      await db.getRepository(Spacecraft).update(ship.id, { energy: 0 });
      await expect(pickup.pickUp(ship.id, han.id, postId)).rejects.toThrow('Energie benötigt');
      await db.getRepository(Spacecraft).update(ship.id, { energy: 5, crewRequired: 1 });
      await expect(pickup.pickUp(ship.id, han.id, postId)).rejects.toThrow('Nicht genügend Crew');
      await db.getRepository(Spacecraft).update(ship.id, { crewRequired: 0, runtimeSystems: { CLOAK: { active: true } } as never });
      await expect(pickup.pickUp(ship.id, han.id, postId)).rejects.toThrow('Tarnung');
      expect(await state()).toMatchObject({ crew: 0, energy: 5 });
    });

    it('brings everybody aboard only once when pressed twice', async () => {
      await db.getRepository(Spacecraft).update(ship.id, { crewMax: 9 });
      const results = await Promise.allSettled([pickup.pickUp(ship.id, han.id, postId), pickup.pickUp(ship.id, han.id, postId)]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(await state()).toMatchObject({ crew: 3, energy: 4 });
    });
  });
});
