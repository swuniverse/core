import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { Type } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WsEventType } from '@swuniverse/shared';
import { INTEGRATION_ENTITIES } from '../../testing/integration/data-source';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { AddDatabaseCategoryAwards20261115120000 } from '../../database/migrations/20261115120000-add-database-category-awards';
import { User } from '../auth/user.entity';
import { AwardService } from '../awards/award.service';
import { DatabaseCategoryAward } from '../awards/entities/database-category-award.entity';
import { UserAward } from '../awards/entities/user-award.entity';
import { GameDataService } from '../game-data/game-data.service';
import { MessagingService } from '../messaging/messaging.service';
import { PrestigeService } from '../prestige/prestige.service';
import { ShipClassDiscovery } from '../spacecraft/entities/ship-class-discovery.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { GalaxyFieldType } from '../starmap/entities/galaxy-field-type.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { LayerAccessService } from '../starmap/layer-access.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemExploration } from '../starmap/entities/system-exploration.entity';
import { SystemTypeDiscovery } from '../starmap/entities/system-type-discovery.entity';
import { SYSTEM_TYPE_DEFINITIONS } from '../starmap/starmap-system-types';
import { GameGateway } from '../websocket/game.gateway';
import { DatabaseCompletionService } from './database-completion.service';
import { MissingAwardsMaintenanceService } from '../tick/missing-awards-maintenance.service';
import { DatabaseService } from './database.service';
import { DatabaseDiscoveryListener } from './database-discovery.listener';
import { DATABASE_DISCOVERY, type DatabaseDiscoveryPort } from './database-discovery.port';
import { ShipClassDiscoveryService } from '../spacecraft/ship-class-discovery.service';
import { CelestialClassDiscoveryService } from '../starmap/celestial-class-discovery.service';
import { SystemTypeDiscoveryService } from '../starmap/system-type-discovery.service';

describe('database category completion (PostgreSQL)', () => {
  let dataSource: DataSource;
  let service: DatabaseCompletionService;
  let hulls: ShipClassDiscoveryService;
  let planets: CelestialClassDiscoveryService;
  let systemTypes: SystemTypeDiscoveryService;
  const port: DatabaseDiscoveryPort = { notify: null };
  let close: () => Promise<void>;
  const emitToUser = jest.fn();
  const prestige = { change: jest.fn(async () => undefined) };
  let player: User;
  let npc: User;
  let core: Layer;
  let outer: Layer;
  let coreSystems: StarSystem[];

  beforeAll(async () => {
    dataSource = await connectIntegrationDatabase();
    const dependencies: Type<unknown>[] =
      Reflect.getMetadata('design:paramtypes', DatabaseService) ?? [];
    // Injection tokens (repositories, symbols) the progress queries do not use.
    const realTokens = new Set<unknown>(INTEGRATION_ENTITIES.map((entity) => getRepositoryToken(entity)));
    const injected: Array<{ param: unknown }> =
      Reflect.getMetadata('self:paramtypes', DatabaseService) ?? [];
    const module = await Test.createTestingModule({
      providers: [
        ...dependencies.map((provide) => ({ provide, useValue: {} })),
        ...injected
          .filter(({ param }) => !realTokens.has(param))
          .map(({ param }) => ({ provide: param as string, useValue: {} })),
        ...INTEGRATION_ENTITIES.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: dataSource.getRepository(entity),
        })),
        { provide: DataSource, useValue: dataSource },
        { provide: GameDataService, useValue: new GameDataService(dataSource) },
        { provide: GameGateway, useValue: { emitToUser, emitToAll: jest.fn() } },
        {
          provide: AwardService,
          useFactory: () =>
            new AwardService(
              dataSource.getRepository(UserAward),
              prestige as unknown as PrestigeService,
              { sendSystem: jest.fn(async () => undefined) } as unknown as MessagingService,
            ),
        },
        DatabaseService,
        DatabaseCompletionService,
        {
          provide: LayerAccessService,
          useValue: {
            getLayers: async () => (await dataSource.getRepository(Layer).find()),
          },
        },
        { provide: PrestigeService, useValue: prestige },
        { provide: DATABASE_DISCOVERY, useValue: port },
        ShipClassDiscoveryService,
        CelestialClassDiscoveryService,
        SystemTypeDiscoveryService,
        DatabaseDiscoveryListener,
      ],
    }).compile();
    await module.init();
    service = module.get(DatabaseCompletionService);
    hulls = module.get(ShipClassDiscoveryService);
    planets = module.get(CelestialClassDiscoveryService);
    systemTypes = module.get(SystemTypeDiscoveryService);
    close = () => module.close();
  });
  afterAll(async () => {
    await close?.();
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource, { withoutShipClasses: true });
    emitToUser.mockClear();
    prestige.change.mockClear();
    player = await createUser(dataSource);
    npc = await createUser(dataSource, { isNpc: true });
    core = await dataSource.getRepository(Layer).save({ name: 'Kern', width: 10, height: 10, isHidden: false });
    outer = await dataSource.getRepository(Layer).save({ name: 'Rand', width: 10, height: 10, isHidden: false });
    coreSystems = await dataSource.getRepository(StarSystem).save(
      [1, 2].map((cx) => ({ name: `Kern ${cx}`, layerId: core.id, cx, cy: 1, systemTypeId: 1 })),
    );
    await dataSource
      .getRepository(StarSystem)
      .save({ name: 'Rand 1', layerId: outer.id, cx: 1, cy: 1, systemTypeId: 1 });
    // Productive mappings exactly as the migration creates them.
    const runner = dataSource.createQueryRunner();
    try {
      await new AddDatabaseCategoryAwards20261115120000().up(runner);
    } finally {
      await runner.release();
    }
  });

  const explore = (user: User, systems: StarSystem[]) =>
    dataSource
      .getRepository(SystemExploration)
      .save(systems.map((system) => ({ userId: user.id, starSystemId: system.id })));
  const awardsOf = async (user: User) =>
    (await dataSource.getRepository(UserAward).find({ where: { userId: user.id } }))
      .map((award) => award.awardKey)
      .sort();

  it('maintains the productive category mappings with one star system award per layer', async () => {
    const mappings = await dataSource
      .getRepository(DatabaseCategoryAward)
      .find({ relations: ['award'], order: { id: 'ASC' } });
    expect(mappings.map(({ category, layerId, awardKey, award }) => [category, layerId, awardKey, award.prestige])).toEqual([
      ['SHIP_HULLS', null, 'DATABASE_SHIP_HULLS', 25],
      ['PLANET_TYPES', null, 'DATABASE_PLANET_TYPES', 50],
      ['SYSTEM_TYPES', null, 'DATABASE_SYSTEM_TYPES', 75],
      ['SYSTEMS', core.id, `NAVIGATOR_REBEL_L${core.id}`, 100],
      ['SYSTEMS', outer.id, `NAVIGATOR_REBEL_L${outer.id}`, 100],
    ]);
    expect(mappings[3].award.description).toBe('Navigator Kern');
    await expect(
      dataSource.query(`INSERT INTO "database_category_awards" ("category", "layerId", "awardKey") VALUES ('REGIONS', NULL, 'DATABASE_SHIP_HULLS')`),
    ).rejects.toThrow();
    await expect(
      dataSource.query(`INSERT INTO "database_category_awards" ("category", "layerId", "awardKey") VALUES ('SYSTEMS', NULL, 'DATABASE_SHIP_HULLS')`),
    ).rejects.toThrow();
  });

  it('grants the layer award only for the completed layer, once, with an award event', async () => {
    await explore(player, [coreSystems[0]]);
    await expect(service.checkCompletion(player.id, 'SYSTEMS', core.id)).resolves.toEqual([]);

    await explore(player, [coreSystems[1]]);
    await expect(service.checkCompletion(player.id, 'SYSTEMS', core.id)).resolves.toEqual([`NAVIGATOR_REBEL_L${core.id}`]);
    await expect(service.checkCompletion(player.id, 'SYSTEMS')).resolves.toEqual([]);

    expect(await awardsOf(player)).toEqual([`NAVIGATOR_REBEL_L${core.id}`]);
    expect(prestige.change).toHaveBeenCalledTimes(1);
    expect(emitToUser).toHaveBeenCalledWith(player.id, WsEventType.AWARD_GRANTED, {
      awardKey: `NAVIGATOR_REBEL_L${core.id}`,
      description: 'Navigator Kern',
    });
  });

  it('grants a category without layer once it is complete', async () => {
    // System types count only where they occur on a reachable layer.
    await dataSource
      .getRepository(StarSystem)
      .save({ name: 'Kern 3', layerId: core.id, cx: 3, cy: 1, systemTypeId: SYSTEM_TYPE_DEFINITIONS[0].id });
    await dataSource.getRepository(SystemTypeDiscovery).save(
      SYSTEM_TYPE_DEFINITIONS.slice(1).map((definition) => ({
        userId: player.id,
        systemTypeId: definition.id,
        source: 'SECTOR_SCAN' as const,
      })),
    );
    await expect(service.checkCompletion(player.id, 'SYSTEM_TYPES')).resolves.toEqual([]);

    await dataSource.getRepository(SystemTypeDiscovery).save({
      userId: player.id,
      systemTypeId: SYSTEM_TYPE_DEFINITIONS[0].id,
      source: 'SECTOR_SCAN',
    });
    await expect(service.checkCompletion(player.id, 'SYSTEM_TYPES')).resolves.toEqual(['DATABASE_SYSTEM_TYPES']);
    await expect(service.checkCompletion(player.id, 'SYSTEM_TYPES')).resolves.toEqual([]);
  });

  it('counts only playable ship hulls against the catalog', async () => {
    const [hull, npcHull] = await dataSource.getRepository(ShipClassDef).save([
      { key: 'X_WING', name: 'X-Wing', category: 'FIGHTER', role: 'FIGHTER' },
      { key: 'HUTT_YACHT', name: 'Hutten-Jacht', category: 'FREIGHTER', role: 'TRADER', isNpc: true },
    ]);
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const field = await dataSource.getRepository(GalaxyField).save({ layerId: core.id, cx: 5, cy: 5, fieldTypeId });
    const { id: locationId } = await dataSource
      .getRepository(SpaceLocation)
      .findOneByOrFail({ galaxyFieldId: field.id });
    const [scanner, scanned] = await dataSource.getRepository(Spacecraft).save([
      { name: 'Scanner', userId: player.id, shipClassId: hull.id, locationId, runtimeSystems: {} },
      { name: 'Ziel', userId: npc.id, shipClassId: npcHull.id, locationId, runtimeSystems: {} },
    ]);
    const discover = (shipClassId: number) =>
      dataSource.getRepository(ShipClassDiscovery).save({
        userId: player.id,
        shipClassId,
        source: 'TARGET_SCAN',
        sourceSpacecraftId: scanner.id,
        targetSpacecraftId: scanned.id,
      });
    await discover(npcHull.id);
    await expect(service.checkCompletion(player.id, 'SHIP_HULLS')).resolves.toEqual([]);

    await discover(hull.id);
    await expect(service.checkCompletion(player.id, 'SHIP_HULLS')).resolves.toEqual(['DATABASE_SHIP_HULLS']);
  });

  it('counts trade post database entries in the progress without an award (tmw-AUD-13)', async () => {
    const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
    const postIds: number[] = [];
    for (const cx of [6, 7]) {
      const field = await dataSource.getRepository(GalaxyField).save({ layerId: core.id, cx, cy: 6, fieldTypeId });
      const { id: locationId } = await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id });
      postIds.push((await dataSource.getRepository('TradePost').save({ name: `Posten ${cx}`, networkId: 1, locationId })).id);
    }
    await dataSource.getRepository('TradePostDatabaseEntry').save({ userId: player.id, tradePostId: postIds[0] });

    const progress = await service.progress(player.id);

    expect(progress.find((row) => row.category === 'TRADE_POSTS')).toEqual({
      category: 'TRADE_POSTS',
      layerId: null,
      layerName: null,
      discovered: 1,
      total: 2,
      completed: false,
      awardKey: null,
      awarded: false,
    });
  });

  it('never grants awards or prestige to NPC accounts', async () => {
    await explore(npc, coreSystems);

    await expect(service.checkCompletion(npc.id, 'SYSTEMS', core.id)).resolves.toEqual([]);
    expect(await awardsOf(npc)).toEqual([]);
    expect(prestige.change).not.toHaveBeenCalled();
    expect(emitToUser).not.toHaveBeenCalled();
  });

  it('reports progress per category and per visible layer for the hub', async () => {
    await explore(player, coreSystems);
    await service.checkCompletion(player.id, 'SYSTEMS', core.id);

    const progress = await service.progress(player.id);

    expect(progress.filter((row) => row.category === 'SYSTEMS')).toEqual([
      {
        category: 'SYSTEMS',
        layerId: core.id,
        layerName: 'Kern',
        discovered: 2,
        total: 2,
        completed: true,
        awardKey: `NAVIGATOR_REBEL_L${core.id}`,
        awarded: true,
      },
      {
        category: 'SYSTEMS',
        layerId: outer.id,
        layerName: 'Rand',
        discovered: 0,
        total: 1,
        completed: false,
        awardKey: `NAVIGATOR_REBEL_L${outer.id}`,
        awarded: false,
      },
    ]);
    expect(progress.map((row) => row.category)).toEqual([
      'SHIP_HULLS',
      'SHIP_HULLS_OLDTIMER',
      'PLANET_TYPES',
      'SYSTEM_TYPES',
      'TRADE_POSTS',
      'SYSTEMS',
      'SYSTEMS',
    ]);
    expect(progress.find((row) => row.category === 'SYSTEM_TYPES')).toMatchObject({
      layerId: null,
      discovered: 0,
      // Only types that occur on reachable layers count; the fixture systems use no catalogued type.
      total: 0,
      completed: false,
      awardKey: 'DATABASE_SYSTEM_TYPES',
      awarded: false,
    });
  });

  describe('discoveries (tmw-D5b)', () => {
    const notices = (user: User) =>
      emitToUser.mock.calls
        .filter(([userId, type]) => userId === user.id && type === WsEventType.DATABASE_ENTRY_DISCOVERED)
        .map(([, , payload]) => (payload as { text: string }).text);
    const discoverType = (user: User, systemTypeId: number) =>
      systemTypes.discover({ userId: user.id, systemTypeId, source: 'SECTOR_SCAN' });

    it('announces a new system type once and grants the category award with the last one', async () => {
      const [first, ...rest] = SYSTEM_TYPE_DEFINITIONS;
      // The award needs the type on a reachable layer.
      await dataSource
        .getRepository(StarSystem)
        .save({ name: 'Kern 3', layerId: core.id, cx: 3, cy: 1, systemTypeId: first.id });
      await dataSource.getRepository(SystemTypeDiscovery).save(
        rest.map((definition) => ({ userId: player.id, systemTypeId: definition.id, source: 'SECTOR_SCAN' as const })),
      );

      await discoverType(player, first.id);
      await discoverType(player, first.id);

      expect(notices(player)).toEqual([expect.stringMatching(new RegExp(`^Neuer Datenbankeintrag: ${first.name} \\(\\+\\d+ Ansehen\\)$`))]);
      expect(await awardsOf(player)).toEqual(['DATABASE_SYSTEM_TYPES']);
      expect(emitToUser).toHaveBeenCalledWith(player.id, WsEventType.AWARD_GRANTED, expect.objectContaining({ awardKey: 'DATABASE_SYSTEM_TYPES' }));
    });

    it('reports parallel discoveries of the same entry only once', async () => {
      const type = SYSTEM_TYPE_DEFINITIONS[0];

      await Promise.all([discoverType(player, type.id), discoverType(player, type.id), discoverType(player, type.id)]);

      expect(notices(player)).toHaveLength(1);
      expect(prestige.change).toHaveBeenCalledTimes(1);
    });

    it('announces planet types and completes ship hulls', async () => {
      await expect(
        planets.discover({ userId: player.id, object: { id: 3, classId: 800800001, name: null, objectType: 1 }, spacecraftId: 1 }),
      ).resolves.toMatchObject({ discovered: true });
      expect(notices(player)).toHaveLength(1);

      const hull = await dataSource
        .getRepository(ShipClassDef)
        .save({ key: 'A_WING', name: 'A-Wing', category: 'FIGHTER', role: 'FIGHTER' });
      const fieldTypeId = (await dataSource.getRepository(GalaxyFieldType).findOneByOrFail({})).id;
      const field = await dataSource.getRepository(GalaxyField).save({ layerId: core.id, cx: 6, cy: 6, fieldTypeId });
      const { id: locationId } = await dataSource.getRepository(SpaceLocation).findOneByOrFail({ galaxyFieldId: field.id });
      const [scanner, target] = await dataSource.getRepository(Spacecraft).save([
        { name: 'Scanner', userId: player.id, shipClassId: hull.id, locationId, runtimeSystems: {} },
        { name: 'Ziel', userId: npc.id, shipClassId: hull.id, locationId, runtimeSystems: {} },
      ]);
      await hulls.discover({ userId: player.id, shipClassId: hull.id, sourceSpacecraftId: scanner.id, targetSpacecraftId: target.id });

      expect(notices(player)).toEqual([
        expect.stringMatching(/^Neuer Datenbankeintrag: .+ \(\+\d+ Ansehen\)$/),
        expect.stringMatching(/^Neuer Datenbankeintrag: A-Wing \(\+\d+ Ansehen\)$/),
      ]);
      expect(await awardsOf(player)).toEqual(['DATABASE_SHIP_HULLS']);
    });

    it('books ship-less entries (first colony, research, airfield start) once each', async () => {
      // Two hulls, so discovering one does not also complete the hull category award.
      const [hull] = await dataSource.getRepository(ShipClassDef).save([
        { key: 'X_WING', name: 'X-Wing', category: 'FIGHTER', role: 'FIGHTER' },
        { key: 'Y_WING', name: 'Y-Wing', category: 'FIGHTER', role: 'FIGHTER' },
      ]);
      const firstColony = () =>
        planets.discover({
          userId: player.id,
          object: { id: 4, classId: 800800001, name: null, objectType: 1 },
          spacecraftId: null,
          source: 'FIRST_COLONY',
        });
      const shipless = (source: 'RESEARCH' | 'AIRFIELD_START') =>
        hulls.discover({ userId: player.id, shipClassId: hull.id, sourceSpacecraftId: null, targetSpacecraftId: null, source });

      await expect(firstColony()).resolves.toMatchObject({ discovered: true });
      await firstColony();
      await shipless('RESEARCH');
      await shipless('AIRFIELD_START');

      expect(prestige.change).toHaveBeenCalledTimes(2);
      expect(notices(player)).toHaveLength(2);
      expect(
        await dataSource.getRepository(ShipClassDiscovery).findBy({ userId: player.id, shipClassId: hull.id }),
      ).toEqual([expect.objectContaining({ source: 'RESEARCH', sourceSpacecraftId: null, targetSpacecraftId: null })]);
    });

    it('records NPC discoveries without prestige, notice or award', async () => {
      const [first, ...rest] = SYSTEM_TYPE_DEFINITIONS;
      await dataSource.getRepository(SystemTypeDiscovery).save(
        rest.map((definition) => ({ userId: npc.id, systemTypeId: definition.id, source: 'SECTOR_SCAN' as const })),
      );

      await expect(discoverType(npc, first.id)).resolves.toEqual({ discovered: true, prestigeAwarded: 0, name: first.name });

      expect(prestige.change).not.toHaveBeenCalled();
      expect(notices(npc)).toEqual([]);
      expect(await awardsOf(npc)).toEqual([]);
    });
  });

  describe('star system catalog (tmw-D5c)', () => {
    it('counts only catalogued systems of a layer and completes the layer without excluded ones', async () => {
      await dataSource.getRepository(StarSystem).save({
        name: 'Testsystem',
        layerId: core.id,
        cx: 9,
        cy: 9,
        systemTypeId: 1,
        inDatabaseCatalog: false,
      });
      await explore(player, coreSystems);

      const progress = await service.progress(player.id);

      expect(progress.find((row) => row.layerId === core.id)).toMatchObject({ discovered: 2, total: 2, completed: true });
      // The hub view grants completed awards itself; a later check finds nothing new.
      expect(await awardsOf(player)).toEqual([`NAVIGATOR_REBEL_L${core.id}`]);
      await expect(service.checkCompletion(player.id, 'SYSTEMS', core.id)).resolves.toEqual([]);
    });

    it('announces a charted system and grants only its layer award, once', async () => {
      await explore(player, coreSystems);
      const notice = { userId: player.id, category: 'SYSTEMS' as const, layerId: core.id, name: 'Kern 2', prestige: 10 };

      await port.notify?.(notice);
      await port.notify?.(notice);

      expect(emitToUser).toHaveBeenCalledWith(player.id, WsEventType.DATABASE_ENTRY_DISCOVERED, expect.objectContaining({
        text: 'Neuer Datenbankeintrag: Kern 2 (+10 Ansehen)',
      }));
      expect(await awardsOf(player)).toEqual([`NAVIGATOR_REBEL_L${core.id}`]);
      expect(emitToUser.mock.calls.filter(([, type]) => type === WsEventType.AWARD_GRANTED)).toHaveLength(1);
    });
  });

  it('maintenance backfills missing awards once, for players only (sh-AUD-11a)', async () => {
    await explore(player, coreSystems);
    await explore(npc, coreSystems);
    // Testpilot backfill has its own spec; here only the database awards count.
    const handler = new MissingAwardsMaintenanceService(dataSource.getRepository(User), service, { backfill: async () => 0 } as never);

    await expect(handler.run()).resolves.toBe('1 fehlende Awards vergeben');
    await expect(handler.run()).resolves.toBe('0 fehlende Awards vergeben');

    expect(await awardsOf(player)).toEqual([`NAVIGATOR_REBEL_L${core.id}`]);
    expect(await awardsOf(npc)).toEqual([]);
    expect(prestige.change).toHaveBeenCalledTimes(1);
  });

  it('lists star system progress only for the given known layers (tmw-D5d)', async () => {
    const progress = await service.progress(player.id, [core.id]);

    expect(progress.filter((row) => row.category === 'SYSTEMS').map((row) => row.layerId)).toEqual([core.id]);
    expect(progress.filter((row) => row.layerId != null).every((row) => row.category === 'SYSTEMS')).toBe(true);
  });
});
