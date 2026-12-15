import {
  catalogIds,
  loadRealGameData,
} from '../game-data/testing/real-game-data';
import { GameDataService } from '../game-data/game-data.service';
import { ColonySeedService } from './colony-seed.service';
import { getSwuPlanetArchetype } from '../starmap/generator/swu-planet-archetypes.generator';

describe('colony class start fields and follow-up start values', () => {
  let gameData: GameDataService;
  const classId = (sourceId: number) =>
    catalogIds.colonyClass.map[String(sourceId)];
  const surfaceId = (sourceId: number) =>
    catalogIds.surface.map[String(sourceId)];
  const buildingId = (sourceId: number) =>
    catalogIds.building.map[String(sourceId)];
  const commodityId = (sourceId: number) =>
    catalogIds.commodity.map[String(sourceId)];
  beforeAll(() => {
    gameData = loadRealGameData();
  });

  it('loads colonizeableFields per class; asteroids have none', () => {
    expect(gameData.getColonizeableFields(classId(201))).toEqual([
      surfaceId(101),
    ]);
    expect(gameData.getColonizeableFields(classId(221))).toEqual([
      surfaceId(946),
    ]);
    expect(gameData.getColonizeableFields(classId(207))).toEqual([]);
    expect(gameData.getColonizeableFields(classId(701))).toBeUndefined();
    expect(gameData.getColonyClass(classId(205))).toMatchObject({
      classId: classId(205),
    });
  });

  it('starts a follow-up colony with building EPS, housing and the name "Kolonie"', async () => {
    const building = gameData.getBuilding(buildingId(81010100))!;
    const colonyRepo = {
      create: jest.fn((v) => ({ id: 5, ...v })),
      save: jest.fn(async (v) => v),
    };
    const fieldRepo = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
      find: jest.fn(async () => []),
    };
    const sink = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
      find: jest.fn(async () => []),
    };
    const storageRepo = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
    };
    const objectRepo = {
      findOne: jest.fn(async () => ({
        id: 7,
        classId: classId(401),
        systemId: 1,
        posX: 1,
        posY: 1,
        objectType: 1,
        starSystem: { bonusFields: 2 },
      })),
    };
    const service = new ColonySeedService(
      colonyRepo as never,
      fieldRepo as never,
      storageRepo as never,
      sink as never,
      sink as never,
      sink as never,
      objectRepo as never,
      { findOneBy: jest.fn(async () => null) } as never,
      gameData,
    );

    await service.createFollowUpColony({
      userId: 1,
      username: 'Luke',
      celestialObjectId: 7,
      buildingId: buildingId(81010100),
    });

    const colony = colonyRepo.create.mock.calls[0][0];
    expect(colony.name).toBe('Kolonie');
    expect(colony.energy).toBe(building.bonuses.energy);
    expect(colony.population).toBe(building.bevPro);
    expect(storageRepo.save.mock.calls[0][0]).toEqual([
      expect.objectContaining({ commodityId: commodityId(2), amount: 150 }),
    ]);
  });
  it('stores the catalog class of a converted SWU body and rejects an unknown class before writing', async () => {
    const colonyRepo = {
      create: jest.fn((v) => ({ id: 5, ...v })),
      save: jest.fn(async (v) => v),
    };
    const fieldRepo = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
      find: jest.fn(async () => []),
    };
    const sink = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
      find: jest.fn(async () => []),
    };
    const object = {
      id: 7,
      classId: 90010,
      originalClassId: classId(201) as number | null,
      systemId: 1,
      posX: 1,
      posY: 1,
      objectType: 1,
      starSystem: { bonusFields: 2 },
    };
    const objectRepo = { findOne: jest.fn(async () => object) };
    const service = new ColonySeedService(
      colonyRepo as never,
      fieldRepo as never,
      sink as never,
      sink as never,
      sink as never,
      sink as never,
      objectRepo as never,
      { findOneBy: jest.fn(async () => null) } as never,
      gameData,
    );
    const options = {
      userId: 1,
      username: 'Luke',
      celestialObjectId: 7,
      buildingId: buildingId(81010100),
      archetype: getSwuPlanetArchetype(1, null)!,
      rotation: 'rotating' as const,
      bodyFeature: 'base' as const,
      zoneSlot: 2 as const,
    };
    await service.createFollowUpSwuColony(options);
    expect(colonyRepo.create.mock.calls[0][0].colonyClassId).toBe(classId(201));
    colonyRepo.create.mockClear();
    objectRepo.findOne.mockResolvedValue({ ...object, originalClassId: null });
    await expect(service.createFollowUpSwuColony(options)).rejects.toThrow(
      'keine gespeicherte Kolonieklasse',
    );
    expect(colonyRepo.create).not.toHaveBeenCalled();
  });
});
