jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));
jest.mock('../starmap/entities/celestial-object.entity', () => ({
  CelestialObject: class CelestialObject {},
  CelestialObjectType: { PLANET: 1, MOON: 2, ASTEROID: 3 },
}));
jest.mock('../starmap/entities/layer.entity', () => ({
  Layer: class Layer {},
}));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftStatus: {
    IDLE: 'IDLE',
    IN_FLIGHT: 'IN_FLIGHT',
    IN_COMBAT: 'IN_COMBAT',
    DESTROYED: 'DESTROYED',
  },
  AlertState: { GREEN: 'GREEN' },
}));
jest.mock('../spacecraft/entities/ship-class-def.entity', () => ({
  ShipClassDef: class ShipClassDef {},
}));

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ColonizationService } from './colonization.service';
import { ColonyEventType } from '../messaging/colony-event.types';
import { buildSwuTestClassId } from '../starmap/generator/swu-system-generator';
import { solarOutputTJ } from '../starmap/generator/swu-solar';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogId = (domain: string, sourceId: number) => catalogIds[domain].map[String(sourceId)];
const classId = (sourceId: number) => catalogId('colonyClass', sourceId);
const buildingId = (sourceId: number) => catalogId('building', sourceId);
const surfaceId = (sourceId: number) => catalogId('surface', sourceId);
const commodityId = (sourceId: number) => catalogId('commodity', sourceId);

function repo(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    findOne: jest.fn(),
    findOneBy: jest.fn(),
    find: jest.fn(),
    save: jest.fn(),
    delete: jest.fn(),
    // Default: chainable query builder resolving no match (e.g. computeSwuOrbitDistance's
    // star lookup) - tests that need a specific result override this per test.
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    })),
    ...overrides,
  } as any;
}

describe('ColonizationService', () => {
  function createService() {
    const userRepo = repo();
    const colonyRepo = repo();
    const objectRepo = repo();
    const shipRepo = repo({ save: jest.fn(), create: jest.fn() });
    const shipClassRepo = repo();
    const unlockResolver = { hasTech: jest.fn() };
    const colonySeedService = {
      createFollowUpColony: jest.fn(),
      createFollowUpSwuColony: jest.fn(),
      createStarterColony: jest.fn(),
      generateAsteroidSnapshot: jest.fn(() => null),
      generateSurfaceSnapshot: jest.fn(() => ({
        width: 1,
        fields: [
          {
            fieldIndex: 0,
            fieldType: surfaceId(101),
            terrainTileId: surfaceId(101),
            layer: 'SURFACE',
          },
        ],
      })),
    };
    const colonyEventService = { createActionEvent: jest.fn() };
    const discoveryService = {
      discover: jest.fn(async () => ({ discovered: true, prestigeAwarded: 1, name: 'M' })),
    };
    const fieldRepo = repo({ find: jest.fn(async () => []), save: jest.fn(async (v) => v) });

    const service = new ColonizationService(
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      repo({ find: jest.fn(async () => []) }) as never,
      fieldRepo as never,
      unlockResolver as never,
      colonySeedService as never,
      { upperStorage: jest.fn() } as never,
      colonyEventService as never,
      {
        getSwuLetterResources: jest.fn(() => []),
        getCommodity: jest.fn(),
        getCategoriesForTerrainTile: jest.fn(() => []),
        getColonizeableFields: jest.fn((classId: number) =>
          classId === catalogId('colonyClass', 401) ? [surfaceId(101)] : undefined,
        ),
        getTechTree: jest.fn(() => [
          {
            id: 1001,
            faction: 'REBEL_ALLIANCE',
            colonyLimit: { type: 'planet', amount: 1 },
          },
          {
            id: 101101,
            faction: 'REBEL_ALLIANCE',
            colonyLimit: { type: 'planet', amount: 2 },
          },
          {
            id: 101201,
            faction: 'REBEL_ALLIANCE',
            colonyLimit: { type: 'planet', amount: 2 },
          },
          {
            id: 102101,
            faction: 'REBEL_ALLIANCE',
            colonyLimit: { type: 'moon', amount: 1 },
          },
        ]),
      } as never,
      discoveryService as never,
    );

    return {
      discoveryService,
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
      colonySeedService,
      colonyEventService,
      fieldRepo,
    };
  }

  const rebelUser = {
    id: 1,
    username: 'Luke',
    faction: 'REBEL_ALLIANCE',
    factionRef: { key: 'REBEL_ALLIANCE' },
  };

  function colonyLayerCountQuery(count: number) {
    return {
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(count),
    };
  }

  it('sums colony limits from completed research data without a fixed maximum', async () => {
    const { service, userRepo, colonyRepo, unlockResolver } = createService();
    userRepo.findOne.mockResolvedValue(rebelUser);
    colonyRepo.find.mockResolvedValue([]);
    unlockResolver.hasTech.mockImplementation(
      async (_userId: number, techId: number) =>
        [1001, 101101, 101201, 102101].includes(techId),
    );

    const status = await service.getColonizationStatus(1);

    expect(status.limits.planet).toEqual({
      type: 'planet',
      count: 0,
      limit: 5,
    });
    expect(status.limits.moon.limit).toBe(1);
    expect(status.limits.asteroid.limit).toBe(0);
  });

  it('rejects colonization when target already has a colony', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue({ id: 99, celestialObjectId: 5 });
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 5,
      objectType: 2,
      isColonizable: true,
        classId: classId(401),
      systemId: 44,
      posX: 3,
      posY: 7,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 5);

    expect(result.canColonize).toBe(false);
    expect(result.reasons).toContain('Ziel ist bereits kolonisiert');
  });

  it('requires exact target field for colonizer ship', async () => {
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 6,
      objectType: 2,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    shipRepo.findOne.mockResolvedValue({
      id: 12,
      userId: 1,
      shipClassId: 55,
      status: 'IDLE',
      locationId: 41,
      location: {
        id: 41,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 8 },
      },
      name: 'GR-75',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 55,
      isColonizer: true,
      colonizerTier: 1,
      colonizationBuildingId: 800300499,
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 6, 12);

    expect(result.canColonize).toBe(false);
    expect(result.reasons).toContain(
      'Kolonieschiff muss exakt auf dem Zielfeld stehen',
    );
  });

  it('uses the canonical system field for a colonizer ship', async () => {
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 6,
      objectType: 2,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    shipRepo.findOne.mockResolvedValue({
      id: 12,
      userId: 1,
      shipClassId: 55,
      status: 'IDLE',
      locationId: 42,
      location: {
        id: 42,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 9 },
      },
      name: 'GR-75',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 55,
      isColonizer: true,
      colonizerTier: 1,
      colonizationBuildingId: 800300499,
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 6, 12);

    expect(result.reasons).not.toContain(
      'Kolonieschiff muss exakt auf dem Zielfeld stehen',
    );
    expect(result.reasons).not.toContain(
      'Kolonieschiff muss im Sternsystem sein',
    );
  });

  it('creates colony and consumes colonizer ship', async () => {
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
      colonySeedService,
      colonyEventService,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([{ celestialObject: { objectType: 1 } }]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 7,
      objectType: 2,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    objectRepo.findOneBy.mockResolvedValue({
      id: 7,
      objectType: 2,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 8,
      posY: 9,
    });
    shipRepo.findOne.mockResolvedValue({
      id: 15,
      userId: 1,
      shipClassId: 56,
      status: 'IDLE',
      locationId: 43,
      location: {
        id: 43,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 9 },
      },
      name: 'Aerie',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 56,
      isColonizer: true,
      colonizerTier: 2,
      colonizationBuildingId: buildingId(82010100),
    });
    unlockResolver.hasTech.mockResolvedValue(true);
    colonySeedService.createFollowUpColony.mockResolvedValue({
      id: 123,
      name: 'Neue Kolonie',
    });

    const result = await service.colonize(1, 15, 7, 0);

    expect(colonySeedService.createFollowUpColony).toHaveBeenCalledWith(
      expect.objectContaining({
        celestialObjectId: 7,
        buildingId: buildingId(82010100),
      }),
    );
    expect(shipRepo.delete).toHaveBeenCalledWith({ id: 15, userId: 1 });
    expect(colonyEventService.createActionEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ColonyEventType.COLONY_FOUNDED,
        colonyId: 123,
      }),
    );
    expect(result).toMatchObject({
      success: true,
      colonyId: 123,
      colonyName: 'Neue Kolonie',
      consumedShipId: 15,
      transferredCrewCount: 0,
    });
  });

  it('exposes zone proposals for SWU archetype targets instead of an STU surface preview', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 8,
      objectType: 2,
      isColonizable: true,
      classId: buildSwuTestClassId(4, null), // Sumpf
      name: 'Sumpf (Rotierend, Ring) [P4RR]',
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 8);

    expect(result.reasons).not.toContain(
      'Kolonieklasse ist nicht freigeschaltet oder unbewohnbar',
    );
    expect(result.surface).toBeNull();
    expect(result.swu).toMatchObject({
      archetype: 'Sumpf',
      rotation: 'rotating',
    });
    expect(result.swu?.proposals).toHaveLength(3);
  });

  it('computes solarOutputTJ per zone from the real distance to the system star', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 11,
      objectType: 2,
      isColonizable: true,
      classId: buildSwuTestClassId(4, null), // Sumpf
      name: 'Sumpf (Rotierend, Ring) [P4RR]',
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: {
        maxX: 20,
        maxY: 20,
        layer: { id: 2, name: 'Outer Rim', isNoobzone: false },
      },
    });
    const star = { posX: 10, posY: 10 };
    objectRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(star),
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 11);

    const dx = 8 - star.posX;
    const dy = 9 - star.posY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const maxDistance = Math.sqrt(
      Math.max(star.posX, 20 - star.posX) ** 2 +
        Math.max(star.posY, 20 - star.posY) ** 2,
    );
    const expectedOrbitDistance = distance / maxDistance;
    const expected = solarOutputTJ(
      expectedOrbitDistance,
      2,
      'rotating',
      4,
      null,
    );

    const midZone = result.swu?.proposals.find((p) => p.zoneSlot === 2);
    expect(midZone?.solarOutputTJ).toBe(expected);
    // Rotierend: Aequator (Zone 3) +25 %, Polregion (Zone 1) -25 % gegenueber gemaessigt.
    const [polar, temperate, equator] = result.swu!.proposals.map(
      (p) => p.solarOutputTJ!,
    );
    expect(polar).toBeLessThan(temperate);
    expect(temperate).toBeLessThan(equator);
  });

  it('founds an SWU colony via the archetype generator for the chosen zone', async () => {
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
      colonySeedService,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    const swuTarget = {
      id: 9,
      objectType: 1, // Planet - Ring-Bodyfeature ist bei Monden nicht sinnvoll, siehe resolveSwuInstance
      isColonizable: true,
      classId: buildSwuTestClassId(4, null), // Sumpf
      name: 'Sumpf (Rotierend, Ring) [P4RR]',
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    };
    objectRepo.findOne.mockResolvedValue(swuTarget);
    objectRepo.findOneBy.mockResolvedValue(swuTarget);
    shipRepo.findOne.mockResolvedValue({
      id: 16,
      userId: 1,
      shipClassId: 56,
      status: 'IDLE',
      locationId: 41,
      location: {
        id: 41,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 9 },
      },
      name: 'Aerie',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 56,
      isColonizer: true,
      colonizerTier: 2,
      colonizationBuildingId: 800300535,
    });
    unlockResolver.hasTech.mockResolvedValue(true);
    colonySeedService.createFollowUpSwuColony.mockResolvedValue({
      id: 124,
      name: "Luke's Kolonie",
    });

    const result = await service.colonize(1, 16, 9, undefined, 1);

    expect(colonySeedService.createFollowUpSwuColony).toHaveBeenCalledWith(
      expect.objectContaining({
        celestialObjectId: 9,
        buildingId: 800300535,
        rotation: 'rotating',
        bodyFeature: 'ring',
        zoneSlot: 1,
        archetype: expect.objectContaining({ typeName: 'Sumpf' }),
        solarOutputTJ: 1200,
      }),
    );
    expect(result.colonyId).toBe(124);
  });

  it('forces bodyFeature "moon" for an actual moon object, even if its name has no or a wrong bracket code', async () => {
    // Regression: echte STU-Monde (per "SET EMPTY TO SWU" konvertiert) haben
    // Namen wie "Tactical-1 IIa" ohne Bracket-Code - resolveSwuInstance() muss
    // trotzdem bodyFeature 'moon' liefern (objectType ist verlaesslicher als
    // der Name), sonst wird die Kolonie mit voller Planeten-Groesse gegruendet.
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
      colonySeedService,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    const swuMoonTarget = {
      id: 9,
      objectType: 2, // Mond
      isColonizable: true,
      classId: buildSwuTestClassId(12, null), // Mondartig
      name: 'Tactical-1 IIa', // echter Name, kein Bracket-Code
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    };
    objectRepo.findOne.mockResolvedValue(swuMoonTarget);
    objectRepo.findOneBy.mockResolvedValue(swuMoonTarget);
    shipRepo.findOne.mockResolvedValue({
      id: 16,
      userId: 1,
      shipClassId: 56,
      status: 'IDLE',
      locationId: 41,
      location: {
        id: 41,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 9 },
      },
      name: 'Aerie',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 56,
      isColonizer: true,
      colonizerTier: 2,
      colonizationBuildingId: 800300535,
    });
    unlockResolver.hasTech.mockResolvedValue(true);
    colonySeedService.createFollowUpSwuColony.mockResolvedValue({
      id: 125,
      name: "Luke's Kolonie",
    });

    await service.colonize(1, 16, 9, undefined, 1);

    expect(colonySeedService.createFollowUpSwuColony).toHaveBeenCalledWith(
      expect.objectContaining({ bodyFeature: 'moon' }),
    );
  });

  it('rejects SWU colonization without a chosen zone', async () => {
    const {
      service,
      userRepo,
      colonyRepo,
      objectRepo,
      shipRepo,
      shipClassRepo,
      unlockResolver,
    } = createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    const swuTarget = {
      id: 10,
      objectType: 2,
      isColonizable: true,
      classId: buildSwuTestClassId(4, null),
      name: 'Sumpf (Rotierend, Ring) [P4RR]',
      systemId: 44,
      posX: 8,
      posY: 9,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    };
    objectRepo.findOne.mockResolvedValue(swuTarget);
    objectRepo.findOneBy.mockResolvedValue(swuTarget);
    shipRepo.findOne.mockResolvedValue({
      id: 17,
      userId: 1,
      shipClassId: 56,
      status: 'IDLE',
      locationId: 41,
      location: {
        id: 41,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 44, sx: 8, sy: 9 },
      },
      name: 'Aerie',
    });
    shipClassRepo.findOneBy.mockResolvedValue({
      id: 56,
      isColonizer: true,
      colonizerTier: 2,
      colonizationBuildingId: 800300535,
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    await expect(service.colonize(1, 17, 10)).rejects.toThrow(
      'Zone muss gewählt werden',
    );
  });

  it('shows the same dayNightSwitchMinutes before and after founding (same celestial object)', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    unlockResolver.hasTech.mockResolvedValue(true);
    objectRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    });

    // Vor der Gruendung: Vorschau ueber explainTarget.
    colonyRepo.findOne.mockResolvedValueOnce(null);
    objectRepo.findOne.mockResolvedValue({
      id: 12,
      objectType: 1,
      isColonizable: true,
      classId: buildSwuTestClassId(6, null), // Wueste
      name: 'Wüste (Rotierend, Basis) [P6RB]',
      systemId: 44,
      posX: 4,
      posY: 8,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    const preview = await service.explainTarget(1, 12);

    // Nach der Gruendung: dieselbe celestialObjectId, jetzt ueber die Kolonie.
    colonyRepo.findOne.mockResolvedValueOnce({
      id: 88,
      userId: 1,
      swuZoneSlot: 1,
      celestialObject: {
        id: 12,
        classId: buildSwuTestClassId(6, null),
        name: 'Wüste (Rotierend, Basis) [P6RB]',
        systemId: 44,
        posX: 4,
        posY: 8,
        starSystem: { maxX: 20, maxY: 20 },
      },
    });
    const ecosystem = await service.getSwuColonyEcosystem(88, 1);

    expect(preview.swu?.dayNightSwitchMinutes).not.toBeNull();
    expect(preview.swu?.dayNightSwitchMinutes).toBe(
      ecosystem?.dayNightSwitchMinutes,
    );
  });

  it('reconstructs the ecosystem legend for a founded SWU colony from its stored zone', async () => {
    const { service, colonyRepo, objectRepo } = createService();
    colonyRepo.findOne.mockResolvedValue({
      id: 55,
      userId: 1,
      swuZoneSlot: 2,
      celestialObject: {
        classId: buildSwuTestClassId(4, null), // Sumpf
        name: 'Sumpf (Rotierend, Ring) [P4RR]',
        systemId: 44,
        posX: 8,
        posY: 9,
        starSystem: { maxX: 20, maxY: 20 },
      },
    });
    objectRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue({ posX: 10, posY: 10 }),
    });

    const ecosystem = await service.getSwuColonyEcosystem(55, 1);

    expect(ecosystem).toMatchObject({
      archetype: 'Sumpf',
      rotation: 'rotating',
      tidalLocked: false,
    });
    expect(ecosystem?.primaryBiome).not.toBeNull();
    expect(ecosystem?.solarOutputTJ).toBeGreaterThan(0);
    // Rotierend: Tag/Nacht mittelt sich aus, aber der Wechsel-Rhythmus selbst
    // ist trotzdem ein positiver, deterministischer Wert (kein null).
    expect(ecosystem?.dayNightSwitchMinutes).toEqual(expect.any(Number));
    expect(ecosystem?.dayNightSwitchMinutes).toBeGreaterThan(0);

    const again = await service.getSwuColonyEcosystem(55, 1);
    expect(again?.dayNightSwitchMinutes).toBe(ecosystem?.dayNightSwitchMinutes);
  });

  it('has no day/night switch for a tidal-locked colony and returns null without a stored zone', async () => {
    const { service, colonyRepo, objectRepo } = createService();
    objectRepo.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    });

    colonyRepo.findOne.mockResolvedValueOnce({
      id: 56,
      userId: 1,
      swuZoneSlot: 3,
      celestialObject: {
        classId: buildSwuTestClassId(2, null), // Ozeanwelt
        name: 'Ozeanwelt (Gebunden, Basis) [P2GB]',
        systemId: 44,
        posX: 8,
        posY: 4,
        starSystem: { maxX: 20, maxY: 20 },
      },
    });
    const tidalLocked = await service.getSwuColonyEcosystem(56, 1);
    expect(tidalLocked).toMatchObject({
      tidalLocked: true,
      dayNightSwitchMinutes: null,
      terminatorShiftHours: expect.any(Number),
    });

    colonyRepo.findOne.mockResolvedValueOnce({
      id: 57,
      userId: 1,
      swuZoneSlot: null,
      celestialObject: { classId: 800800029, name: 'M-Klasse Planet' },
    });
    expect(await service.getSwuColonyEcosystem(57, 1)).toBeNull();
  });

  it('blocks old accounts in noobzone targets', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(0),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 88,
      objectType: 1,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 1,
      posY: 1,
      starSystem: { layer: { id: 4, name: 'Noob', isNoobzone: true } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 88);

    expect(result.canColonize).toBe(false);
    expect(result.reasons).toContain(
      'Kolonisierung in der Noobzone nur für neue Accounts erlaubt',
    );
    expect(result.target?.starterZone).toMatchObject({
      layerId: 4,
      isNoobzone: true,
      accountAgeAllowed: false,
    });
  });

  it('blocks new accounts with four colonies in same noobzone layer', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(4));
    objectRepo.findOne.mockResolvedValue({
      id: 89,
      objectType: 1,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 1,
      posY: 1,
      starSystem: { layer: { id: 4, name: 'Noob', isNoobzone: true } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 89);

    expect(result.canColonize).toBe(false);
    expect(result.reasons).toContain(
      'Kolonielimit in dieser Noobzone erreicht (4/4)',
    );
    expect(result.target?.starterZone?.currentColoniesInLayer).toBe(4);
  });

  it('allows new accounts below noobzone colony limit', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue(null);
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(3));
    objectRepo.findOne.mockResolvedValue({
      id: 90,
      objectType: 1,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 1,
      posY: 1,
      starSystem: { layer: { id: 4, name: 'Noob', isNoobzone: true } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    const result = await service.explainTarget(1, 90);

    expect(result.reasons).not.toContain(
      'Kolonielimit in dieser Noobzone erreicht (4/4)',
    );
    expect(result.target?.starterZone).toMatchObject({
      currentColoniesInLayer: 3,
      accountAgeAllowed: true,
    });
  });

  it('throws when user is missing', async () => {
    const { service, userRepo } = createService();
    userRepo.findOne.mockResolvedValue(null);
    await expect(service.getColonizationStatus(1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('throws bad request when colonization check fails', async () => {
    const { service, userRepo, colonyRepo, objectRepo, unlockResolver } =
      createService();
    userRepo.findOne.mockResolvedValue({
      ...rebelUser,
      createdAt: new Date(),
      factionId: 1,
    });
    colonyRepo.find.mockResolvedValue([]);
    colonyRepo.findOne.mockResolvedValue({ id: 1 });
    colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
    objectRepo.findOne.mockResolvedValue({
      id: 8,
      objectType: 2,
      isColonizable: true,
      classId: 800800029,
      systemId: 44,
      posX: 1,
      posY: 1,
      starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
    });
    unlockResolver.hasTech.mockResolvedValue(true);

    await expect(service.colonize(1, 1, 8)).rejects.toThrow(
      BadRequestException,
    );
  });

  describe('taking over ruins', () => {
    function setupRuins(fields: Array<Record<string, unknown>>) {
      const ctx = createService();
      const { userRepo, colonyRepo, objectRepo, shipRepo, shipClassRepo, unlockResolver, fieldRepo } = ctx;
      userRepo.findOne.mockResolvedValue({ ...rebelUser, createdAt: new Date(), factionId: 1 });
      colonyRepo.find.mockResolvedValue([]);
      colonyRepo.findOne.mockResolvedValue({
        id: 99,
        colonyClassId: 800800029,
        isAbandoned: true,
        energy: 0,
        surfaceWidth: 2,
        swuZoneSlot: null,
        changeable: null,
      });
      colonyRepo.save.mockImplementation(async (v: unknown) => v);
      colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
      const target = {
        id: 7, objectType: 2, isColonizable: true, classId: classId(401),
        systemId: 44, posX: 8, posY: 9,
        starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
      };
      objectRepo.findOne.mockResolvedValue(target);
      shipRepo.findOne.mockResolvedValue({
        id: 15, userId: 1, shipClassId: 56, status: 'IDLE', locationId: 43,
        location: { id: 43, kind: 'SYSTEM_FIELD', systemField: { starSystemId: 44, sx: 8, sy: 9 } },
        name: 'Aerie',
      });
      shipClassRepo.findOneBy.mockResolvedValue({
        id: 56, isColonizer: true, colonizerTier: 2, colonizationBuildingId: buildingId(82010100),
      });
      unlockResolver.hasTech.mockResolvedValue(true);
      fieldRepo.find.mockResolvedValue(fields);
      return ctx;
    }
    const field = (fieldIndex: number, buildingId: number | null = null) => ({
      colonyId: 99, fieldIndex, fieldType: surfaceId(101), terrainTileId: String(surfaceId(101)), layer: 'SURFACE',
      buildingId, isBuilding: false,
    });

    it('keeps a headquarters of the own faction', async () => {
      const { service, fieldRepo } = setupRuins([field(0, buildingId(82010100)), field(1)]);
      const check = await service.explainTarget(1, 7, 15);
      expect(check.ruins).toMatchObject({ needsHeadquarters: false, replacesForeignHeadquarters: false });
      await service.colonize(1, 15, 7);
      expect(fieldRepo.save).not.toHaveBeenCalled();
    });

    it('replaces a headquarters of a foreign faction', async () => {
      const { service, fieldRepo } = setupRuins([field(0, buildingId(82010300)), field(1, buildingId(81010300))]);
      const check = await service.explainTarget(1, 7, 15);
      expect(check.ruins).toMatchObject({ needsHeadquarters: false, replacesForeignHeadquarters: true });
      await service.colonize(1, 15, 7);
      const saved = fieldRepo.save.mock.calls[0][0];
      expect(saved.map((f: { buildingId: number }) => f.buildingId)).toEqual([buildingId(82010100), buildingId(81010100)]);
    });

    it('asks for a field when no headquarters exists and builds it there', async () => {
      const { service, fieldRepo } = setupRuins([field(0, 12345), field(1), field(2)]);
      const check = await service.explainTarget(1, 7, 15);
      expect(check.ruins?.needsHeadquarters).toBe(true);
      expect(check.ruins?.surface?.fields.map((f) => f.selectable)).toEqual([false, true, true]);

      await expect(service.colonize(1, 15, 7)).rejects.toThrow(BadRequestException);
      await expect(service.colonize(1, 15, 7, 0)).rejects.toThrow(BadRequestException);

      await service.colonize(1, 15, 7, 2);
      expect(fieldRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ fieldIndex: 2, buildingId: buildingId(82010100), buildProgress: 100 }),
      );
    });
  });

  describe('STU start rules (col-AUD-09a)', () => {
    function setupFounding(existingColonies: unknown[], surfaceFieldType = surfaceId(101)) {
      const ctx = createService();
      const { userRepo, colonyRepo, objectRepo, shipRepo, shipClassRepo, unlockResolver, colonySeedService } = ctx;
      userRepo.findOne.mockResolvedValue({ ...rebelUser, createdAt: new Date(), factionId: 1 });
      colonyRepo.find.mockResolvedValue(existingColonies);
      colonyRepo.findOne.mockResolvedValue(null);
      colonyRepo.createQueryBuilder.mockReturnValue(colonyLayerCountQuery(0));
      objectRepo.findOne.mockResolvedValue({
        id: 7, objectType: 2, isColonizable: true, classId: classId(401),
        systemId: 44, posX: 8, posY: 9,
        starSystem: { layer: { id: 2, name: 'Outer Rim', isNoobzone: false } },
      });
      shipRepo.findOne.mockResolvedValue({
        id: 15, userId: 1, shipClassId: 56, status: 'IDLE', locationId: 43,
        location: { id: 43, kind: 'SYSTEM_FIELD', systemField: { starSystemId: 44, sx: 8, sy: 9 } },
        name: 'Aerie',
      });
      shipClassRepo.findOneBy.mockResolvedValue({
        id: 56, isColonizer: true, colonizerTier: 2, colonizationBuildingId: buildingId(82010100),
      });
      unlockResolver.hasTech.mockResolvedValue(true);
      colonySeedService.createFollowUpColony.mockResolvedValue({ id: 123, name: 'Kolonie' });
      colonySeedService.generateSurfaceSnapshot.mockReturnValue({
        width: 2,
        fields: [
          { fieldIndex: 0, fieldType: surfaceFieldType, terrainTileId: surfaceFieldType, layer: 'SURFACE' },
          { fieldIndex: 1, fieldType: surfaceId(201), terrainTileId: surfaceId(201), layer: 'SURFACE' },
        ],
      });
      return ctx;
    }

    it('gives a follow-up colony only the default start goods (no override)', async () => {
      const { service, colonySeedService } = setupFounding([{ celestialObject: { objectType: 1 } }]);
      await service.colonize(1, 15, 7, 0);
      expect(colonySeedService.createFollowUpColony.mock.calls[0][0].resources).toBeUndefined();
    });

    it('adds the STU start goods for the first colony', async () => {
      const { service, colonySeedService } = setupFounding([]);
      await service.colonize(1, 15, 7, 0);
      expect(colonySeedService.createFollowUpColony.mock.calls[0][0].resources).toEqual([
        { commodityId: commodityId(2), amount: 150 },
        { commodityId: commodityId(4), amount: 150 },
        { commodityId: commodityId(21), amount: 150 },
        { commodityId: commodityId(5), amount: 100 },
      ]);
    });

    it('allows only the class start field types', async () => {
      const { service, colonySeedService } = setupFounding([{ celestialObject: { objectType: 1 } }]);
      const check = await service.explainTarget(1, 7, 15);
      expect(check.surface?.allowedFieldTypes).toEqual([surfaceId(101)]);
      expect(check.surface?.fields.map((f) => f.selectable)).toEqual([true, false]);
      await expect(service.colonize(1, 15, 7, 1)).rejects.toThrow('Ungültiges Startfeld');
      expect(colonySeedService.createFollowUpColony).not.toHaveBeenCalled();
    });

    it('refuses colonization when the surface has no allowed field', async () => {
      const { service } = setupFounding([{ celestialObject: { objectType: 1 } }], surfaceId(201));
      const check = await service.explainTarget(1, 7, 15);
      expect(check.canColonize).toBe(false);
      expect(check.reasons.join(' ')).toContain('kein Feld');
    });

    it('requests the class database entry for the colonized target', async () => {
      const { service, discoveryService } = setupFounding([{ celestialObject: { objectType: 1 } }]);
      await service.colonize(1, 15, 7, 0);
      expect(discoveryService.discover).toHaveBeenCalledTimes(1);
      expect(discoveryService.discover).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 1, spacecraftId: 15, object: expect.objectContaining({ id: 7 }) }),
      );
    });
  });
});
