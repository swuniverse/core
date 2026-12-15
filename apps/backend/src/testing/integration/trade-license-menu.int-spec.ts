import { DataSource } from 'typeorm';
import { AURODIUM_COMMODITY_ID, PRISONER_COMMODITY_ID } from '@swuniverse/shared';
import { TradeLicenseMenuService } from '../../modules/trade/trade-license-menu.service';
import { TradePostPresencePolicy } from '../../modules/trade/trade-post-presence.policy';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const COMMODITY = AURODIUM_COMMODITY_ID;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGED_AT = new Date('2026-11-01T10:00:00.000Z');

describe('trade license menu (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  let buyerId: number;
  let ownerId: number;
  let locations: number[];
  let shipClassId: number;
  let posts: { licensed: number; sameNetwork: number; otherNetwork: number };
  let menus: TradeLicenseMenuService;
  let stationId: number;

  beforeEach(async () => {
    buyerId = (await createUser(source)).id;
    ownerId = (await createUser(source)).id;
    const gameData = {
      getCommodity: (id: number) => (id === COMMODITY ? { name: 'Aurodium' } : undefined),
      getAllCommodities: () => [
        { id: 800000338, name: 'Tibanna', isTradeable: true },
        { id: COMMODITY, name: 'Aurodium', isTradeable: true },
        { id: PRISONER_COMMODITY_ID, name: 'Gefangene', isTradeable: false },
      ],
    };
    menus = new TradeLicenseMenuService(source, new TradePostPresencePolicy(), gameData as never);
    const layer = await source.getRepository('Layer').save({ name: 'Handel', width: 4, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    locations = [];
    for (const cx of [1, 2, 3, 4]) {
      const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx, cy: 1, fieldTypeId: fieldType.id });
      locations.push((await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id);
    }
    const tradePosts = source.getRepository('TradePost');
    posts = {
      licensed: (await tradePosts.save({ name: 'Mos Eisley', networkId: 1, ownerId, locationId: locations[0] })).id,
      sameNetwork: (await tradePosts.save({ name: 'Anchorhead', networkId: 1, ownerId, locationId: locations[1] })).id,
      otherNetwork: (await tradePosts.save({ name: 'Nar Shaddaa', networkId: 2, ownerId, locationId: locations[2] })).id,
    };
    await source.getRepository('TradeLicenseCondition').save({ tradePostId: posts.licensed, commodityId: COMMODITY, amount: 10, durationDays: 30, changedAt: CHANGED_AT });
    shipClassId = (await source.getRepository('ShipClassDef').save({ key: 'TRADER', name: 'Händler', category: 'SHIP', role: 'FREIGHTER' })).id;
    stationId = (await source.getRepository('Spacecraft').save({ name: 'Mos Eisley Dock', userId: ownerId, shipClassId, locationId: locations[0], kind: 'STATION', runtimeSystems: {} })).id;
    await tradePosts.update(posts.licensed, { stationId });
  });

  async function ship(name: string, cargo: number, values: Record<string, unknown> = {}) {
    const saved = await source.getRepository('Spacecraft').save({ name, userId: buyerId, shipClassId, locationId: locations[0], dockedAtId: stationId, runtimeSystems: {}, ...values });
    if (cargo) await source.getRepository('CargoItem').save({ spacecraftId: saved.id, commodityId: COMMODITY, amount: cargo });
    return saved;
  }

  function account(tradePostId: number, userId: number, amount: number) {
    return source.getRepository('TradeAccountStorage').save({ tradePostId, userId, commodityId: COMMODITY, amount });
  }

  it('offers only own present ships and own same-network accounts that cover the price', async () => {
    const initiator = await ship('Falke', 0);
    const payer = await ship('Barke', 12);
    await ship('Arm', 9);
    await ship('Unterwegs', 50, { runtimeSystems: { WARPDRIVE: { active: true } } });
    await ship('Fern', 50, { locationId: locations[1] });
    await ship('Fremd', 50, { userId: ownerId });
    await account(posts.sameNetwork, buyerId, 10);
    await account(posts.licensed, buyerId, 3);
    await account(posts.otherNetwork, buyerId, 99);
    await account(posts.sameNetwork, ownerId, 99);

    const menu = await menus.getMenu(posts.licensed, buyerId, initiator.id);

    expect(menu).toEqual({
      tradePostId: posts.licensed,
      tradePostName: 'Mos Eisley',
      description: '',
      networkId: 1,
      isOwner: false,
      condition: { commodityId: COMMODITY, commodityName: 'Aurodium', amount: 10, durationDays: 30, changedAt: CHANGED_AT.toISOString() },
      license: null,
      renewalExpiresAt: null,
      purchase: { shipId: initiator.id, rejection: null, payShips: [{ id: payer.id, name: 'Barke', amount: 12 }] },
      accounts: [{ tradePostId: posts.sameNetwork, tradePostName: 'Anchorhead', amount: 10 }],
      tradeableCommodities: [],
    });
  });

  it('explains why no purchase is possible without a ship, from a ship under hyperdrive or without sources', async () => {
    const flying = await ship('Unterwegs', 50, { runtimeSystems: { WARPDRIVE: { active: true } } });
    const poor = await ship('Arm', 5);

    expect((await menus.getMenu(posts.licensed, buyerId, null)).purchase).toEqual({
      shipId: null,
      rejection: 'Lizenzen werden über das Handelsmenü eines eigenen Schiffs am Posten gekauft',
      payShips: [],
    });
    expect((await menus.getMenu(posts.licensed, buyerId, flying.id)).purchase.rejection).toBe('Der Hyperantrieb ist aktiv');
    expect((await menus.getMenu(posts.licensed, buyerId, poor.id)).purchase.rejection).toBe('Keine Zahlquelle mit ausreichendem Bestand');
    expect((await menus.getMenu(posts.sameNetwork, buyerId, poor.id)).purchase.rejection).toBe('Dieser Handelsposten vergibt keine Lizenzen');
  });

  it('shows a valid license with the resulting renewal expiry instead of a purchase', async () => {
    const initiator = await ship('Falke', 50);
    const now = new Date();
    // STU getRemainingFullDays: floor, so 5 days and 23 hours are 5 full days.
    const expiresAt = new Date(now.getTime() + 6 * DAY_MS - 60 * 60 * 1000);
    const license = await source.getRepository('TradeLicense').save({
      tradePostId: posts.licensed, userId: buyerId, startsAt: new Date(now.getTime() - DAY_MS), expiresAt,
    });

    const menu = await menus.getMenu(posts.licensed, buyerId, initiator.id, now);

    expect(menu.license).toEqual({ id: license.id, startsAt: license.startsAt.toISOString(), expiresAt: expiresAt.toISOString(), remainingFullDays: 5 });
    expect(menu.renewalExpiresAt).toBe(new Date(expiresAt.getTime() + 30 * DAY_MS).toISOString());
    expect(menu.condition?.changedAt).toBe(CHANGED_AT.toISOString());
    expect(menu.purchase).toEqual({
      shipId: initiator.id,
      rejection: 'Du besitzt bereits eine gültige Lizenz für diesen Handelsposten',
      payShips: [],
    });
  });

  it('lists tradeable price commodities for the post owner only', async () => {
    const menu = await menus.getMenu(posts.licensed, ownerId, null);

    expect(menu.isOwner).toBe(true);
    expect(menu.tradeableCommodities).toEqual([
      { id: COMMODITY, name: 'Aurodium' },
      { id: 800000338, name: 'Tibanna' },
    ]);
  });

  it('reports the trade post only to a ship that can trade there', async () => {
    const present = await ship('Falke', 0);
    const undocked = await ship('Draußen', 0, { dockedAtId: null });
    const cloaked = await ship('Schatten', 0, { runtimeSystems: { CLOAK: { active: true } } });
    const elsewhere = await ship('Leer', 0, { locationId: locations[3] });
    const foreign = await ship('Fremd', 0, { userId: ownerId });

    expect(await menus.getPostAtSpacecraft(present.id, buyerId)).toEqual({ tradePostId: posts.licensed, tradePostName: 'Mos Eisley' });
    expect(await menus.getPostAtSpacecraft(undocked.id, buyerId)).toBeNull();
    expect(await menus.getPostAtSpacecraft(cloaked.id, buyerId)).toBeNull();
    expect(await menus.getPostAtSpacecraft(elsewhere.id, buyerId)).toBeNull();
    await expect(menus.getPostAtSpacecraft(foreign.id, buyerId)).rejects.toThrow('Schiff nicht gefunden');
  });
});
