import { DataSource } from 'typeorm';
import { SpacecraftScanService } from '../../modules/spacecraft/spacecraft-scan.service';
import { TradePostDiscoveryConsequence } from '../../modules/spacecraft/trade-post-discovery-consequence';
import { discoverTradePostsAt, knownTradePostIds } from '../../modules/trade/trade-post-discovery';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

describe('trade post discovery (PostgreSQL)', () => {
  let source: DataSource;
  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  async function setup() {
    const [scout, ally, stranger, owner] = [
      await createUser(source), await createUser(source), await createUser(source), await createUser(source),
    ];
    const factionId = (await source.getRepository('FactionEntity').findOneByOrFail({})).id;
    const alliance = await source.getRepository('Alliance').save({ name: 'Späher', factionId });
    for (const user of [scout, ally]) {
      await source.getRepository('AllianceMembership').save({ allianceId: alliance.id, userId: user.id });
    }
    const layer = await source.getRepository('Layer').save({ name: 'Handel', width: 3, height: 1 });
    const fieldType = await source.getRepository('GalaxyFieldType').findOneByOrFail({});
    const locations: number[] = [];
    for (const cx of [1, 2, 3]) {
      const field = await source.getRepository('GalaxyField').save({ layerId: layer.id, cx, cy: 1, fieldTypeId: fieldType.id });
      locations.push((await source.getRepository('SpaceLocation').findOneByOrFail({ galaxyFieldId: field.id })).id);
    }
    const posts = source.getRepository('TradePost');
    const npc = await posts.save({ name: 'NPC', networkId: 1, ownerId: owner.id, locationId: locations[0] });
    const inactive = await posts.save({ name: 'Inaktiv', networkId: 1, ownerId: owner.id, locationId: locations[1], isActive: false });
    return { scout, ally, stranger, owner, npc, inactive, locations };
  }

  it('remembers a post once per player, shares it with the alliance and keeps strangers in the dark', async () => {
    const { scout, ally, stranger, owner, npc, locations } = await setup();

    await discoverTradePostsAt(source.manager, scout.id, locations);
    await discoverTradePostsAt(source.manager, scout.id, [locations[0]]);

    expect(await source.getRepository('TradePostDiscovery').countBy({ userId: scout.id })).toBe(1);
    expect([...(await knownTradePostIds(source.manager, scout.id))]).toEqual([npc.id]);
    expect([...(await knownTradePostIds(source.manager, ally.id))]).toEqual([npc.id]);
    expect([...(await knownTradePostIds(source.manager, stranger.id))]).toEqual([]);
    expect((await knownTradePostIds(source.manager, owner.id)).has(npc.id)).toBe(true);
  });

  it('discovers the post on the field a ship enters', async () => {
    const { stranger, npc, locations } = await setup();
    const consequence = new TradePostDiscoveryConsequence(source);

    await consequence.onEnterField({ userId: stranger.id, locationId: locations[2] } as never);
    expect((await knownTradePostIds(source.manager, stranger.id)).size).toBe(0);

    await consequence.onEnterField({ userId: stranger.id, locationId: locations[0] } as never);
    expect([...(await knownTradePostIds(source.manager, stranger.id))]).toEqual([npc.id]);
  });

  it('a sector scan finds posts within radius 1 on the same layer', async () => {
    const { stranger, npc } = await setup();
    const service = Object.assign(Object.create(SpacecraftScanService.prototype), {
      locationRepo: source.getRepository('SpaceLocation'),
    }) as unknown as { discoverNearbyTradePosts(userId: number, location: unknown): Promise<void> };
    const layerId = (await source.getRepository('Layer').findOneByOrFail({ name: 'Handel' })).id;

    await service.discoverNearbyTradePosts(stranger.id, { scope: 'GALAXY', layerId, x: 3, y: 1 });
    expect((await knownTradePostIds(source.manager, stranger.id)).size).toBe(0);

    await service.discoverNearbyTradePosts(stranger.id, { scope: 'GALAXY', layerId, x: 2, y: 1 });
    expect([...(await knownTradePostIds(source.manager, stranger.id))]).toEqual([npc.id]);
  });
});
