import 'reflect-metadata';
import { INestApplication, ValidationPipe, type DynamicModule } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Faction, LayerKnowledgeStatus } from '@swuniverse/shared';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { AppModule } from '../../app.module';
import {
  connectIntegrationDatabase,
  createUser,
  factionId,
  resetDatabase,
} from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { LayerKnowledge } from '../starmap/entities/layer-knowledge.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { ColonyTelescopeService } from '../colony/colony-telescope.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { GameGateway } from '../websocket/game.gateway';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { Spacecraft } from './entities/spacecraft.entity';
import { SpacecraftService } from './spacecraft.service';

const secret = 'ship-visibility-http-integration';
const jwt = new JwtService({ secret });
const NOT_FOUND = 'Das Ziel wurde nicht gefunden';

describe('Ship visibility (production HTTP/PostgreSQL)', () => {
  let db: DataSource, app: INestApplication;
  let viewer: number, stranger: number, other: number;
  let observer: Spacecraft, target: Spacecraft;
  let location: SpaceLocation;
  const gateway = { emitToUser: jest.fn(), emitToAll: jest.fn(), emitVisibilityToUser: jest.fn(), onlineUserIds: [] };
  beforeAll(async () => {
    const migrations = await connectIntegrationDatabase();
    await resetDatabase(migrations);
    await migrations.destroy();
    const imports: DynamicModule[] = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      AppModule,
    );
    const core = imports.find((item) => item.module === TypeOrmModule)
      ?.imports?.[0] as DynamicModule;
    const provider = core.providers?.find(
      (item) =>
        typeof item === 'object' &&
        'provide' in item &&
        item.provide === 'TypeOrmModuleOptions',
    );
    if (!provider) throw new Error('Production datasource missing');
    const config = {
      get: (key: string) =>
        ({
          DATABASE_URL: process.env.INTEGRATION_DATABASE_URL,
          JWT_SECRET: secret,
          NODE_ENV: 'production',
          EMAIL_BLOCKLIST_PEPPER: 'integration',
          GAME_TIMEZONE: 'UTC',
        })[key],
    };
    const optionsModule = await Test.createTestingModule({
      providers: [provider, { provide: ConfigService, useValue: config }],
    }).compile();
    db = await new DataSource(
      optionsModule.get<DataSourceOptions>('TypeOrmModuleOptions'),
    ).initialize();
    await optionsModule.close();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(DataSource)
      .useValue(db)
      .overrideProvider(GameGateway)
      .useValue(gateway)
      .compile();
    app = module.createNestApplication({ logger: ['error'] });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
  }, 120000);
  afterAll(async () => {
    await app?.close();
    if (db?.isInitialized) await db.destroy();
  });
  beforeEach(async () => {
    await resetDatabase(db);
    jest.clearAllMocks();
    viewer = (await createUser(db)).id;
    stranger = (await createUser(db)).id;
    other = (await createUser(db)).id;
    const faction = await factionId(db, Faction.REBEL_ALLIANCE);
    for (const id of [viewer, stranger, other]) await db.manager.update(User, id, { factionId: faction });
    const layer = await db.manager.save(Layer, { name: 'Visibility map', width: 5, height: 5 });
    const field = await db.manager.save(GalaxyField, { layerId: layer.id, cx: 1, cy: 1, fieldTypeId: 1 });
    location = await db.manager.findOneByOrFail(SpaceLocation, { galaxyFieldId: field.id });
    await db.manager.save(LayerKnowledge, {
      userId: viewer,
      layerId: layer.id,
      status: LayerKnowledgeStatus.KNOWN,
    });
    const hull = await db.manager.save(ShipClassDef, {
      key: 'VISIBILITY',
      name: 'Visibility hull',
      category: 'SHIP',
      role: 'SCOUT',
      crewMin: 0,
      sensorRangeBase: 3,
    });
    const base = {
      shipClassId: hull.id,
      locationId: location.id,
      energy: 200,
      runtimeSystems: {
        SHORT_RANGE_SENSORS: { active: true, integrity: 100, cooldown: 0 },
        LONG_RANGE_SENSORS: { active: true, integrity: 100, cooldown: 0 },
      },
    };
    observer = await db.manager.save(Spacecraft, { ...base, userId: viewer, name: 'Observer' });
    target = await db.manager.save(Spacecraft, { ...base, userId: stranger, name: 'Target' });
    await db.manager.save(
      SpacecraftModule,
      ['SENSORS', 'SPECIAL'].map((category) => ({
        spacecraftId: observer.id,
        category,
        moduleType: category === 'SENSORS' ? 'Sensors' : 'Gravitationswellenscanner',
        isActive: true,
        integrity: 100,
      })),
    );
  });

  async function request(path: string, method: string, body?: unknown) {
    const response = await fetch(`${await app.getUrl()}/api/${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt.sign({ sub: viewer, username: 'viewer' })}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const result = (await response.json().catch(() => ({}))) as { message?: string };
    return { status: response.status, message: result.message };
  }

  const cloak = () =>
    db.manager.update(Spacecraft, target.id, {
      runtimeSystems: { CLOAK: { active: true, integrity: 100, cooldown: 0 } },
    });
  const hides = {
    private: () => db.manager.update(Spacecraft, target.id, { privateToUserId: other }),
    'in a hangar': async () => {
      const carrier = await db.manager.save(Spacecraft, {
        userId: stranger,
        name: 'Carrier',
        shipClassId: target.shipClassId,
        locationId: location.id,
      });
      await db.manager.update(Spacecraft, target.id, { carriedById: carrier.id });
    },
    cloaked: cloak,
  };
  const actions: Record<string, () => ReturnType<typeof request>> = {
    scan: () => request(`spacecraft/${observer.id}/nearby/${target.id}/scan`, 'POST'),
    board: () => request(`spacecraft/${observer.id}/nearby/${target.id}/board`, 'POST'),
    takeover: () => request(`spacecraft/${observer.id}/nearby/${target.id}/takeover`, 'POST'),
    tractor: () => request(`spacecraft/${observer.id}/nearby/${target.id}/tractor`, 'POST'),
    intercept: () => request(`spacecraft/${observer.id}/nearby/${target.id}/intercept`, 'POST'),
    track: () => request(`spacecraft/${observer.id}/tracker/${target.id}`, 'POST'),
    'transfer energy': () =>
      request(`spacecraft/${observer.id}/nearby/${target.id}/eps-transfer`, 'POST', { amount: 1 }),
    'transfer cargo': () =>
      request(
        `spacecraft/${observer.id}/cargo/ship-transfer-quote?targetShipId=${target.id}&direction=TO_TARGET`,
        'GET',
      ),
    attack: () => request('combat/attack', 'POST', { attackerId: observer.id, targetId: target.id }),
  };
  const tachyonScan = () =>
    db.manager.update(Spacecraft, observer.id, {
      runtimeSystems: {
        ...observer.runtimeSystems,
        TACHYON_SCANNER: {
          active: true,
          integrity: 100,
          cooldown: 0,
          lastScanAt: Date.now(),
          lastScanLocationId: location.id,
        },
      },
    });

  it.each(Object.keys(hides).flatMap((hide) => Object.keys(actions).map((action) => [action, hide])))(
    'refuses to %s a ship that is %s without betraying it',
    async (action, hide) => {
      await hides[hide as keyof typeof hides]();
      expect(await actions[action]()).toEqual({ status: 404, message: NOT_FOUND });
    },
  );

  it.each(Object.keys(actions))('lets %s reach a visible ship', async (action) => {
    expect((await actions[action]()).message).not.toBe(NOT_FOUND);
  });

  it.each(['attack', 'board', 'takeover'])('lets a tachyon scan reach a cloaked ship to %s', async (action) => {
    await cloak();
    await tachyonScan();
    const result = await actions[action]();
    expect(result.message).not.toBe(NOT_FOUND);
    expect(result.message).not.toBe('Das Ziel ist nicht erreichbar');
  });

  it.each(['private', 'in a hangar'] as const)('keeps a ship that is %s hidden from a tachyon scan', async (hide) => {
    await cloak();
    await hides[hide]();
    await tachyonScan();
    expect(await actions.attack()).toEqual({ status: 404, message: NOT_FOUND });
    const service = app.get(SpacecraftService);
    expect((await service.getNearby(observer.id, viewer)).ships.map(({ id }) => id)).not.toContain(target.id);
    const map = (await service.getLocalMap(observer.id, viewer)) as unknown as {
      overlays: { signatures: Array<{ x: number; y: number; count?: number }> };
    };
    // The observer itself, plus the carrier whose hangar hides the target.
    expect(map.overlays.signatures.find(({ x, y }) => x === 1 && y === 1)?.count).toBe(hide === 'private' ? 1 : 2);
  });

  it('lists a cloaked ship after a tachyon scan and never takes another id for a ship', async () => {
    await cloak();
    const ships = async () =>
      (await app.get(SpacecraftService).getNearby(observer.id, viewer)).ships.map(({ id }) => id);
    expect(await ships()).toEqual([]);
    // Same number, but a colony: must not be mistaken for the cloaked ship.
    expect(
      (
        await request(`spacecraft/${observer.id}/communications/nearby/${target.id}`, 'POST', {
          body: 'Hallo',
          targetType: 'COLONY',
        })
      ).message,
    ).not.toBe(NOT_FOUND);
    await tachyonScan();
    expect(await ships()).toEqual([target.id]);
  });

  it('counts ships in open space and in the star system of the scanned field by telescope (STU)', async () => {
    const field = await db.manager.findOneByOrFail(GalaxyField, { id: location.galaxyFieldId! });
    const system = await db.manager.save(StarSystem, {
      name: 'Telescope system',
      layerId: field.layerId,
      cx: field.cx,
      cy: field.cy,
      maxX: 1,
      maxY: 1,
      systemTypeId: 1,
    });
    const inner = await db.manager.save(SystemField, { starSystemId: system.id, sx: 1, sy: 1, fieldTypeId: 1 });
    const innerLocation = await db.manager.findOneByOrFail(SpaceLocation, { systemFieldId: inner.id });
    await db.manager.update(Spacecraft, target.id, { locationId: innerLocation.id });
    const telescope = new ColonyTelescopeService(
      { findOwnedColony: async () => ({ id: 1, fields: [], starSystem: system, changeable: { energy: 500 } }) } as never,
      { getPresentFunctionIds: () => [800400023] } as never,
      db.getRepository(Layer),
      {} as never,
      {} as never,
      { save: async () => undefined } as never,
      db.getRepository(Spacecraft),
    );
    const { categories } = await telescope.scan(1, viewer, { targetX: field.cx, targetY: field.cy });
    expect(categories).toEqual([{ category: 'SHIP', amount: 2 }]);
  });

  it('keeps the own ship in a hangar and the own private ship reachable', async () => {
    await db.manager.update(Spacecraft, target.id, { userId: viewer, carriedById: observer.id });
    expect((await actions.scan()).message).not.toBe(NOT_FOUND);
    await db.manager.update(Spacecraft, target.id, { userId: stranger, carriedById: null, privateToUserId: viewer });
    expect((await actions.scan()).message).not.toBe(NOT_FOUND);
  });
});
