jest.mock('./entities/layer.entity', () => ({ Layer: class Layer {} }));
jest.mock('./entities/galaxy-field.entity', () => ({
  GalaxyField: class GalaxyField {},
  FactionZone: { FEDERATION: 'FEDERATION', NEUTRAL: 'NEUTRAL', REBEL: 'REBEL', EMPIRE: 'EMPIRE', CONTESTED: 'CONTESTED' },
}));
jest.mock('./entities/galaxy-field-type.entity', () => ({
  GalaxyFieldType: class GalaxyFieldType {},
}));
jest.mock('./entities/star-system.entity', () => ({
  StarSystem: class StarSystem {},
}));
jest.mock('./entities/system-field.entity', () => ({
  SystemField: class SystemField {},
}));
jest.mock('./entities/celestial-object.entity', () => ({
  CelestialObject: class CelestialObject {},
  CelestialObjectType: { PLANET: 1, MOON: 2, ASTEROID: 3 },
}));
jest.mock('./entities/map-region.entity', () => ({
  MapRegion: class MapRegion {},
}));
jest.mock('./entities/border-type.entity', () => ({
  BorderType: class BorderType {},
}));
jest.mock('./entities/hyperspace-route.entity', () => ({
  HyperspaceRoute: class HyperspaceRoute {},
}));
jest.mock('./entities/hyperspace-route-segment.entity', () => ({
  HyperspaceRouteSegment: class HyperspaceRouteSegment {},
}));

import { StarmapAdminService } from './starmap-admin.service';
import { catalogIds, loadRealGameData } from '../game-data/testing/real-game-data';

const catalogClass = (sourceId: number) => catalogIds.colonyClass.map[String(sourceId)];
const catalogGameData = loadRealGameData();

type MockRepo = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  findOneOrFail: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  delete: jest.Mock;
  createQueryBuilder: jest.Mock;
};

function repo(overrides: Partial<MockRepo> = {}): MockRepo {
  return {
    find: jest.fn(async () => []),
    findOne: jest.fn(async () => null),
    findOneBy: jest.fn(async () => null),
    findOneOrFail: jest.fn(),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
    delete: jest.fn(async () => ({ affected: 0 })),
    createQueryBuilder: jest.fn(() => ({
      delete: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn(async () => ({ affected: 0 })),
    })),
    ...overrides,
  };
}

function createService(
  overrides: { objectRepo?: MockRepo; layerRepo?: MockRepo } = {},
) {
  const objectRepo = overrides.objectRepo ?? repo();
  const layerRepo =
    overrides.layerRepo ??
    Object.assign(repo(), { manager: { query: jest.fn().mockResolvedValue([]) } });
  const galaxyFieldRepo = repo();
  const fieldTypeRepo = repo();
  const systemRepo = repo();
  const systemFieldRepo = repo();
  const regionRepo = repo();
  const borderTypeRepo = repo();
  const hyperspaceRouteRepo = repo();
  const hyperspaceRouteSegmentRepo = repo();
  return {
    objectRepo,
    layerRepo,
    service: new StarmapAdminService(
      catalogGameData,
      layerRepo as never,
      galaxyFieldRepo as never,
      fieldTypeRepo as never,
      systemRepo as never,
      systemFieldRepo as never,
      objectRepo as never,
      regionRepo as never,
      borderTypeRepo as never,
      hyperspaceRouteRepo as never,
      hyperspaceRouteSegmentRepo as never,
      {} as never,
      { query: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
    ),
  };
}

describe('StarmapAdminService season reset', () => {
  it('keeps every front position on a system outside the home zones', () => {
    const { service } = createService();
    const generator = service as unknown as {
      createTacticalSystemPositions(w: number, h: number, n: number, seed: string): Array<{ x: number; y: number }>;
      tacticalFactionZoneFor(x: number, y: number, w: number, h: number): string;
    };
    // The seed the map editor sends for the reset.
    const positions = generator.createTacticalSystemPositions(48, 48, 56, 'season-1-tactical');
    for (const [x, y] of [[32, 16], [29, 21], [26, 27], [20, 29], [18, 36]]) {
      expect(positions).toContainEqual({ x, y });
      expect(['CONTESTED', 'NEUTRAL']).toContain(generator.tacticalFactionZoneFor(x, y, 48, 48));
    }
  });
});

describe('StarmapAdminService createLayer', () => {
  it('persists and returns an optional layer award key', async () => {
    const query = jest.fn(async () => []);
    const layerRepo = Object.assign(repo({ save: jest.fn(async (value) => ({ ...value, id: 4 })) }), {
      manager: { query },
    });
    const { service } = createService({ layerRepo });

    const result = await service.createLayer({
      name: 'Outer Rim',
      width: 12,
      height: 12,
      awardKey: 'LAYER_EXPLORED',
    });

    expect(layerRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ awardKey: 'LAYER_EXPLORED' }),
    );
    expect(result).toEqual(
      expect.objectContaining({ awardKey: 'LAYER_EXPLORED' }),
    );
    // Every new layer gets its own faction navigator awards for the star system database (tmw-D5a).
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO "database_category_awards"'),
      [4, 'NAVIGATOR_REBEL_L4'],
    );
  });
});

describe('StarmapAdminService database catalog', () => {
  it('includes or excludes a system from the database catalog', async () => {
    const { service } = createService();
    const update = jest.fn(async () => ({ affected: 1 }));
    const systemRepo = Object.assign(
      repo({ findOneBy: jest.fn(async ({ id }) => (id === 5 ? { id: 5, inDatabaseCatalog: true } : null)) }),
      { update },
    );
    (service as unknown as { systemRepo: typeof systemRepo }).systemRepo = systemRepo;

    await expect(service.setSystemDatabaseCatalog(5, false)).resolves.toEqual({ id: 5, inDatabaseCatalog: false });
    expect(update).toHaveBeenCalledWith(5, { inDatabaseCatalog: false });
    await expect(service.setSystemDatabaseCatalog(6, true)).rejects.toThrow('Star system not found');
    await expect(service.setSystemDatabaseCatalog(5, 'nein' as never)).rejects.toThrow('inDatabaseCatalog');
  });
});

describe('StarmapAdminService importLayer colony bindings', () => {
  it('restores existing colony system/object references after replacing layer content', async () => {
    const layerRepo = repo({
      findOne: jest.fn(async () => ({ id: 1, name: 'Galaxy' })),
    });
    const fieldTypeRepo = repo({
      find: jest.fn(async () => [{ id: 7, key: 'EMPTY_SPACE' }]),
    });
    const systemRepo = repo({
      save: jest.fn(async (value) => ({ ...value, id: 100 })),
    });
    const objectRepo = repo({
      save: jest.fn(async (value) => ({ ...value, id: 200 })),
      createQueryBuilder: jest.fn(() => ({
        delete: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn(async () => ({ affected: 1 })),
      })),
    });
    const systemFieldRepo = repo();
    const regionRepo = repo();
    const borderTypeRepo = repo();
    const hyperspaceRouteRepo = repo();
    const hyperspaceRouteSegmentRepo = repo();
    const galaxyFieldRepo = repo();
    const updateExecute = jest.fn(async () => ({ affected: 1 }));
    const updateSet = jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({ execute: updateExecute }),
    });
    const entityManager = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM "colonies" c')) {
          return [
            {
              colonyId: 55,
              colonyName: 'Home',
              userId: 9,
              sourceSystemId: 10,
              sourceCelestialObjectId: 20,
              systemName: 'Corellia',
              systemCx: 4,
              systemCy: 5,
              objectType: 1,
              objectName: 'Corellia Prime',
              objectPosX: 8,
              objectPosY: 9,
              objectClassId: 101,
            },
          ];
        }
        return [];
      }),
      createQueryBuilder: jest.fn(() => ({
        update: jest.fn().mockReturnValue({ set: updateSet }),
      })),
    } as never;

    const service = new StarmapAdminService(
      catalogGameData,
      layerRepo as never,
      galaxyFieldRepo as never,
      fieldTypeRepo as never,
      systemRepo as never,
      systemFieldRepo as never,
      objectRepo as never,
      regionRepo as never,
      borderTypeRepo as never,
      hyperspaceRouteRepo as never,
      hyperspaceRouteSegmentRepo as never,
      {} as never,
      entityManager,
      {} as never,
    );

    const result = await service.importLayer({
      layer: { name: 'Galaxy', width: 10, height: 10, sectorSize: 5 },
      fieldTypes: [],
      borderTypes: [],
      regions: [],
      galaxyFields: [],
      systems: [
        {
          sourceId: 10,
          name: 'Corellia',
          cx: 4,
          cy: 5,
          systemTypeId: 1,
          maxX: 12,
          maxY: 12,
          celestialObjects: [
            {
              sourceId: 20,
              objectType: 1,
              name: 'Corellia Prime',
              posX: 8,
              posY: 9,
              classId: 101,
              isColonizable: true,
            },
          ],
          fields: [],
        },
      ],
      hyperspaceRoutes: [],
      wormholes: [],
    });

    expect(updateSet).toHaveBeenCalledWith({
      starSystemId: 100,
      celestialObjectId: 200,
    });
    expect(result).toEqual({
      layerId: 1,
      imported: true,
      restoredColonyBindings: 1,
    });
  });
});

describe('StarmapAdminService updateCelestialObject', () => {
  it('trims empty name and description to null', async () => {
    const object = {
      id: 7,
      objectType: 1,
      name: 'Alderaan',
      description: 'Peaceful core world',
      posX: 3,
      posY: 4,
      classId: 101,
      isColonizable: true,
    };
    const { service, objectRepo } = createService({
      objectRepo: repo({ findOneBy: jest.fn(async () => object) }),
    });

    const result = await service.updateCelestialObject(7, {
      name: '   ',
      description: '   ',
    });

    expect(objectRepo.save).toHaveBeenCalledWith({
      ...object,
      name: null,
      description: null,
    });
    expect(result).toEqual({
      id: 7,
      objectType: 1,
      name: null,
      description: null,
      posX: 3,
      posY: 4,
      classId: 101,
      isColonizable: true,
    });
  });

  it('rejects descriptions above 2000 characters', async () => {
    const object = {
      id: 7,
      objectType: 1,
      name: 'Alderaan',
      description: null,
      posX: 3,
      posY: 4,
      classId: 101,
      isColonizable: true,
    };
    const { service, objectRepo } = createService({
      objectRepo: repo({ findOneBy: jest.fn(async () => object) }),
    });

    await expect(
      service.updateCelestialObject(7, { description: 'x'.repeat(2001) }),
    ).rejects.toThrow('Celestial object description is too long');
    expect(objectRepo.save).not.toHaveBeenCalled();
  });

  it('returns a DTO with description after saving', async () => {
    const object = {
      id: 7,
      objectType: 1,
      name: 'Alderaan',
      description: null,
      posX: 3,
      posY: 4,
      classId: 101,
      isColonizable: true,
    };
    const { service } = createService({
      objectRepo: repo({ findOneBy: jest.fn(async () => object) }),
    });

    const result = await service.updateCelestialObject(7, {
      name: ' Alderaan Prime ',
      description: ' [quote]Outer Rim[/quote] ',
    });

    expect(result).toEqual({
      id: 7,
      objectType: 1,
      name: 'Alderaan Prime',
      description: '[quote]Outer Rim[/quote]',
      posX: 3,
      posY: 4,
      classId: 101,
      isColonizable: true,
    });
  });
});

describe('StarmapAdminService tactical world reset', () => {
  it('removes world state while preserving research progress', async () => {
    const { service } = createService();
    const manager = {
      query: jest.fn<Promise<void>, [string]>(async () => undefined),
    };

    const deleteWorldState = Reflect.get(service, 'deleteWorldState');
    if (typeof deleteWorldState !== 'function') {
      throw new Error('deleteWorldState is unavailable');
    }
    await deleteWorldState.call(service, manager);

    const queries = manager.query.mock.calls.map(([query]) => query);
    expect(queries).toContain('DELETE FROM "colonies"');
    expect(queries).toContain('DELETE FROM "galaxy_fields"');
    expect(queries).not.toContain('DELETE FROM "research"');
  });
});

/**
 * Fluent QueryBuilder-Mock fuer setEmptyPlanetsToSwu/Stu: .clone() muss den
 * bisher angesammelten Zustand (hier: nur die andWhere-Bedingungen) in einen
 * NEUEN, unabhaengig weiter verketteten Builder kopieren - die Antwort
 * (getMany/getCount) haengt davon ab, ob unter den Bedingungen ein
 * "NOT EXISTS" (= unbewohnt/Kandidat) oder ein blankes "EXISTS" (= bewohnt)
 * vorkommt, analog zur echten SQL-Semantik.
 */
function createQueryBuilderMock(options: {
  inhabited: unknown[];
  uninhabited: unknown[];
}) {
  function build(conditions: string[]): Record<string, unknown> {
    const builder: Record<string, unknown> = {
      where: jest.fn((sql: string) => build([...conditions, sql])),
      andWhere: jest.fn((sql: string) => build([...conditions, sql])),
      clone: jest.fn(() => build([...conditions])),
      getMany: jest.fn(async () =>
        conditions.some((c) => c.includes('NOT EXISTS'))
          ? options.uninhabited
          : conditions.some((c) => c.includes('EXISTS'))
            ? options.inhabited
            : [...options.inhabited, ...options.uninhabited],
      ),
      getCount: jest.fn(async () => {
        if (conditions.some((c) => c.includes('NOT EXISTS')))
          return options.uninhabited.length;
        if (conditions.some((c) => c.includes('EXISTS')))
          return options.inhabited.length;
        return options.inhabited.length + options.uninhabited.length;
      }),
    };
    return builder;
  }
  return jest.fn(() => build([]));
}

describe('StarmapAdminService setEmptyPlanetsToSwu/Stu', () => {
  it('converts only unmapped-free, uninhabited STU planets/moons and remembers originalClassId', async () => {
    const uninhabited = [
      { id: 1, classId: catalogClass(201), originalClassId: null }, // M planet -> Erdaehnlich
      { id: 2, classId: catalogClass(231), originalClassId: null }, // D planet -> Mondartig
    ];
    const inhabited = [{ id: 3, classId: catalogClass(211), originalClassId: null }]; // K planet, bewohnt
    const objectRepo = repo({
      createQueryBuilder: createQueryBuilderMock({
        inhabited,
        uninhabited,
      }),
      save: jest.fn(async (value) => value),
    });
    const { service } = createService({ objectRepo });

    const result = await service.setEmptyPlanetsToSwu();

    expect(result.converted).toBe(2);
    expect(result.skippedInhabited).toBe(1);
    expect(result.skippedNoMapping).toBe(0);
    expect(uninhabited[0]).toMatchObject({ originalClassId: catalogClass(201) });
    expect(uninhabited[0].classId).not.toBe(catalogClass(201));
    expect(uninhabited[1]).toMatchObject({ originalClassId: catalogClass(231) });
    expect(objectRepo.save).toHaveBeenCalledWith(uninhabited);
    // die bewohnte Kandidatin wird nie angefasst
    expect(inhabited[0]).toMatchObject({ classId: catalogClass(211), originalClassId: null });
  });

  it('restores the exact original classId on the way back, leaving inhabited objects untouched', async () => {
    const uninhabited = [
      { id: 1, classId: 90010, originalClassId: catalogClass(201) },
      { id: 2, classId: 90100, originalClassId: catalogClass(221) },
    ];
    const inhabited = [{ id: 3, classId: 90090, originalClassId: 211 }];
    const objectRepo = repo({
      createQueryBuilder: createQueryBuilderMock({ inhabited, uninhabited }),
      save: jest.fn(async (value) => value),
    });
    const { service } = createService({ objectRepo });

    const result = await service.setEmptyPlanetsToStu();

    expect(result.reverted).toBe(2);
    expect(result.skippedInhabited).toBe(1);
    expect(uninhabited[0]).toMatchObject({ id: 1, classId: catalogClass(201), originalClassId: null, swuRotation: null, swuRing: false });
    expect(uninhabited[1]).toMatchObject({ id: 2, classId: catalogClass(221), originalClassId: null });
    expect(inhabited[0]).toEqual({ id: 3, classId: 90090, originalClassId: 211 });
  });
});
