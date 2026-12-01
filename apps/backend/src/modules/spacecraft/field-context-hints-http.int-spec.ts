import 'reflect-metadata';
import {
  INestApplication,
  ValidationPipe,
  type DynamicModule,
} from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  STU_STARTER_PLANET_CLASS_IDS,
  type SpacecraftFieldContextDto,
} from '@swuniverse/shared';
import { AppModule } from '../../app.module';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { GameGateway } from '../websocket/game.gateway';
import { ALLIANCE_ASSET_STORAGE } from '../alliance/alliance-asset.port';
import { InMemoryAssetStorage } from '../alliance/testing/in-memory-asset-storage';
import { Spacecraft, SpacecraftKind } from './entities/spacecraft.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { CelestialObject, CelestialObjectType } from '../starmap/entities/celestial-object.entity';
import { InfluenceArea, InfluenceSourceType } from '../starmap/entities/influence-area.entity';
import { Colony } from '../colony/entities/colony.entity';
import { Anomaly } from '../anomaly/entities/anomaly.entity';
import { AnomalyType } from '../anomaly/entities/anomaly-type.entity';

const JWT_SECRET = 'field-context-hints-http-integration-secret';

describe('field context hints (PostgreSQL, HTTP)', () => {
  let source: DataSource;
  let app: INestApplication;
  let ownerId: number;
  let shipClassId: number;
  let ellipseTypeId: number;
  const jwt = new JwtService({ secret: JWT_SECRET });

  beforeAll(async () => {
    const migrations = await connectIntegrationDatabase();
    await resetDatabase(migrations);
    await migrations.destroy();
    const imports: DynamicModule[] = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      AppModule,
    );
    const core = imports.find((item) => item.module === TypeOrmModule)
      ?.imports?.[0] as DynamicModule | undefined;
    const optionsProvider = core?.providers?.find(
      (provider) =>
        typeof provider === 'object' &&
        'provide' in provider &&
        provider.provide === 'TypeOrmModuleOptions',
    );
    if (!optionsProvider)
      throw new Error('Production datasource configuration missing');
    const config = {
      get: (key: string) =>
        ({
          DATABASE_URL: process.env.INTEGRATION_DATABASE_URL,
          JWT_SECRET,
          NODE_ENV: 'production',
          EMAIL_BLOCKLIST_PEPPER: 'integration-pepper',
          GAME_TIMEZONE: 'UTC',
        })[key],
    };
    const optionsModule = await Test.createTestingModule({
      providers: [optionsProvider, { provide: ConfigService, useValue: config }],
    }).compile();
    const options = optionsModule.get<DataSourceOptions>('TypeOrmModuleOptions');
    await optionsModule.close();
    source = await new DataSource(options).initialize();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(DataSource)
      .useValue(source)
      .overrideProvider(GameGateway)
      .useValue({ emitToUser: jest.fn(), emitToAll: jest.fn() })
      .overrideProvider(ALLIANCE_ASSET_STORAGE)
      .useValue(new InMemoryAssetStorage())
      .compile();
    app = module.createNestApplication({ logger: ['error'] });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app?.close();
    if (source?.isInitialized) await source.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(source);
    ownerId = (await createUser(source)).id;
    shipClassId = (
      await source.getRepository(ShipClassDef).save({
        key: 'HINT_SCOUT',
        name: 'Hint scout',
        category: 'SHIP',
        role: 'SCOUT',
        anomalyMass: 1,
      })
    ).id;
    ellipseTypeId = (
      await source.getRepository(AnomalyType).save({ key: 'SUBSPACE_ELLIPSE' })
    ).id;
  });

  async function get<T>(path: string): Promise<T> {
    const response = await fetch(`${await app.getUrl()}/api/${path}`, {
      headers: {
        Authorization: `Bearer ${jwt.sign({ sub: ownerId, username: 'pilot' })}`,
      },
    });
    expect(response.status).toBe(200);
    return (await response.json()) as T;
  }

  async function galaxy() {
    const layer = await source.getRepository(Layer).save({ name: 'Hint layer', width: 12, height: 12 });
    const fields = source.getRepository(GalaxyField);
    const locations = source.getRepository(SpaceLocation);
    const field = async (cx: number, cy: number, extra: Partial<GalaxyField> = {}) => {
      const saved = await fields.save({ layerId: layer.id, cx, cy, fieldTypeId: 1, ...extra });
      return { field: saved, location: await locations.findOneByOrFail({ galaxyFieldId: saved.id }) };
    };
    return { layer, field };
  }

  async function scoutAt(locationId: number, lssActive = true) {
    const ship = await source.getRepository(Spacecraft).save({
      userId: ownerId,
      name: 'Scout',
      shipClassId,
      locationId,
      runtimeSystems: { LONG_RANGE_SENSORS: { active: lssActive, integrity: 100, cooldown: 0 } },
    });
    await source.getRepository(SpacecraftModule).save({
      spacecraftId: ship.id,
      category: 'SENSORS',
      moduleType: 'Sensorphalanx',
    });
    return ship;
  }

  it('reports the nearest anomaly within twice the LSS range and a free starter system for a player without colony', async () => {
    const { layer, field } = await galaxy();
    const here = await field(2, 2);
    const anomaly = await field(5, 6);
    await source.getRepository(Anomaly).save({ typeId: ellipseTypeId, locationId: anomaly.location.id, remainingTicks: 3 });
    const system = await source.getRepository(StarSystem).save({
      name: 'Starter system', cx: 2, cy: 6, layerId: layer.id, systemTypeId: 1, maxX: 5, maxY: 5,
    });
    await field(2, 6, { starSystemId: system.id });
    await source.getRepository(CelestialObject).save({
      systemId: system.id,
      objectType: CelestialObjectType.PLANET,
      posX: 3,
      posY: 3,
      classId: STU_STARTER_PLANET_CLASS_IDS[0],
      isColonizable: true,
    });
    const ship = await scoutAt(here.location.id);

    const context = await get<SpacecraftFieldContextDto>(`spacecraft/${ship.id}/field-context`);
    expect(context.information.sensorRange).toBeGreaterThanOrEqual(3);
    expect(context.information.nearbyAnomalyDistance).toBe(5);
    // STU state COLONIZATION_SHIP: no colony and a colony ship; without the ship there is no hint.
    expect(context.information.colonizable).toBeNull();

    const colonizerClass = await source.getRepository(ShipClassDef).save({
      key: 'HINT_COLONIZER', name: 'Kolonieschiff', category: 'SHIP', role: 'COLONIZER', isColonizer: true,
    });
    await source.getRepository(Spacecraft).save({
      userId: ownerId, name: 'Kolonieschiff', shipClassId: colonizerClass.id, locationId: here.location.id, runtimeSystems: {},
    });
    const withColonyShip = await get<SpacecraftFieldContextDto>(`spacecraft/${ship.id}/field-context`);
    expect(withColonyShip.information.colonizable).toEqual({ distance: 4, inSystem: false });

    // STU shows the colonization hint only in the colonization-ship state.
    await source.getRepository(Colony).save({ name: 'Home', userId: ownerId, starSystemId: system.id, posX: 1, posY: 1, colonyClassId: 1 });
    // Without running long range sensors neither hint appears.
    const blind = await scoutAt(here.location.id, false);
    const withColony = await get<SpacecraftFieldContextDto>(`spacecraft/${ship.id}/field-context`);
    expect(withColony.information.colonizable).toBeNull();
    const blindContext = await get<SpacecraftFieldContextDto>(`spacecraft/${blind.id}/field-context`);
    expect(blindContext.information.nearbyAnomalyDistance).toBeNull();
  });

  it('reports the station territory of the field, as influence area in an administrated region', async () => {
    const { layer, field } = await galaxy();
    const here = await field(4, 4, { adminRegionKey: 'CORE' });
    const settler = await createUser(source);
    const station = await source.getRepository(Spacecraft).save({
      userId: settler.id,
      name: 'Basis',
      shipClassId,
      kind: SpacecraftKind.STATION,
      locationId: here.location.id,
      runtimeSystems: {},
    });
    await source.getRepository(InfluenceArea).save({
      layerId: layer.id, cx: 4, cy: 4, sourceType: InfluenceSourceType.STATION, sourceId: station.id,
    });
    const ship = await scoutAt(here.location.id);

    const context = await get<SpacecraftFieldContextDto>(`spacecraft/${ship.id}/field-context`);
    expect(context.information.territory).toEqual({
      playerId: settler.id,
      playerName: settler.username,
      allianceId: null,
      allianceName: null,
      administrated: true,
    });
  });
});
