import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { BuildingLifecycleService } from '../../modules/colony/building-lifecycle.service';
import { ColonyConstructionService } from '../../modules/colony/colony-construction.service';
import { ColonySeedService } from '../../modules/colony/colony-seed.service';
import { ColonyStatsService } from '../../modules/colony/colony-stats.service';
import { ColonyStorageService } from '../../modules/colony/colony-storage.service';
import { ColonyChangeable } from '../../modules/colony/entities/colony-changeable.entity';
import { ColonyDepositMining } from '../../modules/colony/entities/colony-deposit-mining.entity';
import { ColonyField } from '../../modules/colony/entities/colony-field.entity';
import { ColonyStats } from '../../modules/colony/entities/colony-stats.entity';
import { ColonyStorage } from '../../modules/colony/entities/colony-storage.entity';
import { Colony } from '../../modules/colony/entities/colony.entity';
import { ColonizationService } from '../../modules/colonization/colonization.service';
import { ColonyConversionService } from '../../modules/colonization/colony-conversion.service';
import { loadRealGameData } from '../../modules/game-data/testing/real-game-data';
import { ColonyEventService } from '../../modules/messaging/colony-event.service';
import { Message } from '../../modules/messaging/entities/message.entity';
import {
  CelestialObject,
  CelestialObjectType,
} from '../../modules/starmap/entities/celestial-object.entity';
import { Layer } from '../../modules/starmap/entities/layer.entity';
import { StarSystem } from '../../modules/starmap/entities/star-system.entity';
import { SystemField } from '../../modules/starmap/entities/system-field.entity';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

// STU-Klasse mit SWU-Zuordnung im Katalog (archetypeMappings).
const STU_CLASS_ID = 800800001;
const HEADQUARTERS = 800300535;
const BANTHA_VARIANT = 800300109; // STU-Feldvariante der Bantha-Farm, ohne eigene SWU-Feldregel
const SUPPLY_DEPOT = 800300515;
const KYBER_MINE = 800300399;

describe('Colony conversion STU -> SWU (PostgreSQL)', () => {
  let source: DataSource;
  let seed: ColonySeedService;
  let storage: ColonyStorageService;
  let conversion: ColonyConversionService;
  let userId: number;
  let colonyId: number;
  let undergroundKnowledge = false;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    const gameData = loadRealGameData();
    const repo = <T extends object>(entity: new () => T) => source.getRepository(entity);
    seed = new ColonySeedService(
      repo(Colony),
      repo(ColonyField),
      repo(ColonyStorage),
      repo(ColonyStats),
      repo(ColonyChangeable),
      repo(ColonyDepositMining),
      repo(CelestialObject),
      repo(SystemField),
      gameData,
    );
    storage = new ColonyStorageService(repo(ColonyStorage));
    const stats = new ColonyStatsService(gameData);
    const events = new ColonyEventService(repo(Message));
    const none = null as never;
    const colonization = new ColonizationService(
      none, repo(Colony), repo(CelestialObject), none, none, none, repo(ColonyField),
      none, seed, storage, events, gameData, none,
    );
    const construction = new ColonyConstructionService(
      repo(Colony), repo(ColonyField), repo(ColonyStorage), gameData,
      none, stats, storage, none, none, events, none, none,
    );
    const lifecycle = new BuildingLifecycleService(
      repo(ColonyField),
      repo(ColonyChangeable),
      { get: () => undefined } as unknown as ConfigService,
      gameData,
    );
    conversion = new ColonyConversionService(
      source, gameData, colonization, seed, construction, stats, storage, lifecycle, events,
      { hasTechByName: async () => undergroundKnowledge } as never,
    );
  });

  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
  });

  beforeEach(async () => {
    undergroundKnowledge = false;
    await resetDatabase(source);
    const user = await createUser(source);
    userId = user.id;
    const [layer] = await source.getRepository(Layer).save([
      { name: 'Test', width: 5, height: 5, isHidden: false },
    ]);
    const system = await source.getRepository(StarSystem).save({
      layerId: layer.id, name: 'Alt', cx: 1, cy: 1, systemTypeId: 1049, maxX: 10, maxY: 10,
    });
    const planet = await source.getRepository(CelestialObject).save({
      systemId: system.id, objectType: CelestialObjectType.PLANET, classId: STU_CLASS_ID,
      posX: 3, posY: 3, isColonizable: true, name: 'Altwelt',
    });
    const colony = await seed.createFollowUpColony({
      userId, username: user.username, celestialObjectId: planet.id, buildingId: HEADQUARTERS,
    });
    colonyId = colony.id;
    // Alte Kolonie mit Feldvariante, Lager und Mine auf beliebigen freien Feldern.
    const fields = await source.getRepository(ColonyField).find({
      where: { colonyId }, order: { fieldIndex: 'ASC' },
    });
    const free = fields.filter((field) => field.buildingId == null && field.layer === 'SURFACE');
    for (const [index, buildingId] of [BANTHA_VARIANT, SUPPLY_DEPOT, KYBER_MINE].entries()) {
      await source.getRepository(ColonyField).update(free[index].id, {
        buildingId, integrity: 50, maxIntegrity: 100, isActive: index !== 1,
      });
    }
  });

  const builtFields = () =>
    source.getRepository(ColonyField).find({ where: { colonyId }, order: { fieldIndex: 'ASC' } });
  const firstZone = async () => {
    const described = await conversion.describe(userId, colonyId);
    expect(described.eligible).toBe(true);
    return described.zones.find((zone) => zone.colonizable)!.zoneSlot;
  };

  it('converts the colony exactly as previewed', async () => {
    const before = (await builtFields()).filter((field) => field.buildingId != null);
    const zoneSlot = await firstZone();
    const { preview } = await conversion.describe(userId, colonyId, zoneSlot);
    expect(preview?.possible).toBe(true);

    const result = await conversion.convert(userId, colonyId, zoneSlot);
    expect(result).toEqual(preview);

    const after = await builtFields();
    expect(
      after.map(({ fieldIndex, layer, terrainTileId, bonusMarker, buildingId }) => ({
        fieldIndex, layer, terrainTileId, bonusMarker, buildingId,
      })),
    ).toEqual(preview!.fields.map(({ buildingName: _name, ...field }) => field));

    // Jedes alte Gebaeude ist umgesetzt oder erstattet.
    const count = (list: Array<{ count: number }>) => list.reduce((sum, e) => sum + e.count, 0);
    expect(count(result.kept) + count(result.refunded)).toBe(before.length);
    expect(after.some((field) => field.buildingId === HEADQUARTERS)).toBe(true);
    // Die Variante steht als Basisgebaeude.
    expect(after.some((field) => field.buildingId === BANTHA_VARIANT)).toBe(false);
    // Integritaet und Aktivstatus ziehen mit um.
    const depot = after.find((field) => field.buildingId === SUPPLY_DEPOT);
    if (depot) expect([depot.integrity, depot.isActive]).toEqual([50, false]);

    for (const refund of result.refunds) {
      const row = await source.getRepository(ColonyStorage).findOneBy({
        colonyId, commodityId: refund.commodityId,
      });
      expect(row?.amount ?? 0).toBeGreaterThanOrEqual(refund.amount);
    }

    const colony = await source.getRepository(Colony).findOneByOrFail({ id: colonyId });
    expect(colony.swuZoneSlot).toBe(zoneSlot);
    expect(colony.solarOutputTJ).not.toBeNull();
    const backups = await source.query(
      'SELECT "colonyId" FROM colony_conversion_backups WHERE "colonyId" = $1', [colonyId],
    );
    expect(backups).toHaveLength(1);

    await expect(conversion.convert(userId, colonyId, zoneSlot)).rejects.toThrow(
      'bereits eine SWU-Kolonie',
    );
  });

  it('refuses while a building is under construction', async () => {
    const zoneSlot = await firstZone();
    const [field] = (await builtFields()).filter((f) => f.buildingId == null);
    await source.getRepository(ColonyField).update(field.id, {
      buildingId: SUPPLY_DEPOT, isBuilding: true,
    });
    await expect(conversion.convert(userId, colonyId, zoneSlot)).rejects.toThrow('Warte');
  });

  it('leaves the old colony untouched when the conversion fails midway', async () => {
    const zoneSlot = await firstZone();
    const before = await builtFields();
    jest.spyOn(seed, 'resolveCatalogColonyClass').mockImplementationOnce(() => {
      throw new Error('boom');
    });
    await expect(conversion.convert(userId, colonyId, zoneSlot)).rejects.toThrow('boom');

    expect(await builtFields()).toEqual(before);
    const colony = await source.getRepository(Colony).findOneByOrFail({ id: colonyId });
    expect(colony.swuZoneSlot).toBeNull();
    const planet = await source.getRepository(CelestialObject).findOneByOrFail({
      id: colony.celestialObjectId!,
    });
    expect(planet.classId).toBe(STU_CLASS_ID);
    expect(await source.query('SELECT 1 FROM colony_conversion_backups')).toHaveLength(0);
  });

  const SPACEPORT = 800300511;
  const underground = async () =>
    (await builtFields()).filter((field) => field.layer === 'UNDERGROUND' && field.buildingId != null);
  const fillSurface = async () => {
    const free = (await builtFields()).filter((field) => field.layer === 'SURFACE' && field.buildingId == null);
    for (const field of free)
      await source.getRepository(ColonyField).update(field.id, { buildingId: SUPPLY_DEPOT, integrity: 50, maxIntegrity: 100 });
    return free.length;
  };

  it('never converts into the locked underground and levels terrain instead', async () => {
    const depots = (await fillSurface()) + 1;
    const zoneSlot = await firstZone();
    const result = await conversion.convert(userId, colonyId, zoneSlot);
    expect(await underground()).toEqual([]);
    const count = (list: Array<{ name: string; count: number }>) => list.find(({ name }) => name === 'Versorgungslager')?.count ?? 0;
    expect(count(result.kept) + count(result.refunded)).toBe(depots);
    expect(count(result.kept)).toBeGreaterThan(40);
  });

  describe('buildings an earlier conversion put underground', () => {
    /** A converted colony with a damaged spaceport and a switched-off depot underground. */
    beforeEach(async () => {
      await conversion.convert(userId, colonyId, await firstZone());
      const fields = (await builtFields()).filter((field) => field.layer === 'UNDERGROUND');
      await source.getRepository(ColonyField).update(fields[3].id, { buildingId: SPACEPORT, integrity: 900, maxIntegrity: 1500 });
      await source.getRepository(ColonyField).update(fields[4].id, { buildingId: SUPPLY_DEPOT, integrity: 50, maxIntegrity: 100, isActive: false });
    });
    const spaceport = async () => (await builtFields()).filter((field) => field.buildingId === SPACEPORT);

    it('come up unchanged, once, and the owner is told', async () => {
      const before = await builtFields();
      expect(await conversion.raiseUndergroundBuildings()).toEqual({ raised: 2, left: 0 });
      expect(await underground()).toEqual([]);
      expect(await spaceport()).toMatchObject([{ layer: 'SURFACE', integrity: 900, maxIntegrity: 1500, isActive: true }]);
      const after = await builtFields();
      const buildings = (fields: ColonyField[]) => fields.map(({ buildingId }) => buildingId).filter(Boolean).sort();
      expect(buildings(after)).toEqual(buildings(before));
      // Underground terrain survives, and whatever stood on the surface still stands there.
      for (const [index, field] of before.entries()) {
        if (field.layer === 'UNDERGROUND') expect(after[index].terrainTileId).toBe(field.terrainTileId);
        else if (field.buildingId != null) expect(after[index]).toEqual(field);
      }
      const messages = await source.getRepository(Message).find();
      expect(messages.some(({ body }) => body.includes('an die Oberfläche verlegt: Raumhafen, Versorgungslager'))).toBe(true);
      expect(await conversion.raiseUndergroundBuildings()).toEqual({ raised: 0, left: 0 });
    });

    it('get a levelled field when no fitting one is free', async () => {
      const gameData = loadRealGameData();
      const standard = (field: ColonyField) => gameData.getCategoriesForTerrainTile(field.terrainTileId!).includes('standard');
      for (const field of (await builtFields()).filter((f) => f.layer === 'SURFACE' && f.buildingId == null && standard(f)))
        await source.getRepository(ColonyField).update(field.id, { buildingId: SUPPLY_DEPOT });
      const before = await builtFields();
      expect(await conversion.raiseUndergroundBuildings()).toEqual({ raised: 2, left: 0 });
      const [field] = await spaceport();
      const old = before.find(({ fieldIndex }) => fieldIndex === field.fieldIndex)!;
      expect([standard(old), standard(field), old.buildingId]).toEqual([false, true, null]);
    });

    it('stay when the surface is full, and for players with underground knowledge', async () => {
      const before = await underground();
      undergroundKnowledge = true;
      expect(await conversion.raiseUndergroundBuildings()).toEqual({ raised: 0, left: 0 });
      expect(await underground()).toEqual(before);
      undergroundKnowledge = false;
      await fillSurface();
      expect(await conversion.raiseUndergroundBuildings()).toEqual({ raised: 0, left: 2 });
      expect(await underground()).toEqual(before);
    });
  });
});
