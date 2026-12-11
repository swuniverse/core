jest.mock('../spacecraft/crew-positions', () => ({ ...jest.requireActual('../spacecraft/crew-positions'), staffCrewPositions: jest.fn() }));
// Species rolling is covered by crew-species.int-spec.ts against PostgreSQL.
jest.mock('../spacecraft/crew-species', () => ({
  loadCrewSpeciesRoller: async () => () => ({ speciesId: 1, gender: 'MALE' }),
}));
jest.mock('./entities/colony.entity', () => ({ Colony: class Colony {} }));
jest.mock('./entities/colony-stats.entity', () => ({
  ColonyStats: class ColonyStats {},
}));
jest.mock('./entities/colony-crew-training-queue.entity', () => ({
  ColonyCrewTrainingQueue: class ColonyCrewTrainingQueue {},
  ColonyCrewTrainingQueueStatus: { QUEUED: 'QUEUED', COMPLETED: 'COMPLETED' },
}));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
}));

import { ColonyCrewService } from './colony-crew.service';
import { staffCrewPositions } from '../spacecraft/crew-positions';
import { ColonySocialService } from './colony-social.service';

function createService() {
  const colonyRepo = { find: jest.fn<Promise<any[]>, any[]>(async () => []) };
  const statsRepo = { save: jest.fn(async (value) => value) };
  const crewTrainingQueueRepo = {
    find: jest.fn<Promise<any[]>, any[]>(async () => []),
  };
  const crewRepo = {
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({ id: 100, ...value })),
    delete: jest.fn<Promise<any>, any[]>(async () => ({})),
  };
  const crewAssignmentRepo = {
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
    find: jest.fn<Promise<any[]>, any[]>(async () => []),
    count: jest.fn(async () => 0),
    delete: jest.fn<Promise<any>, any[]>(async () => ({})),
  };
  const shipRepo = {
    findOneBy: jest.fn<Promise<any>, any[]>(async () => null),
    findOne: jest.fn<Promise<any>, any[]>(async () => null),
    save: jest.fn<Promise<any>, any[]>(async (value) => value),
  };
  const colonyStatsService = {
    calculateSummary: jest.fn(() => ({
      productionDelta: new Map([
        [1001, 20],
        [1601, 0],
        [1300, 100],
      ]),
      workersUsed: 20,
    })),
  };
  const gameData = {
    getSocialEffects: jest.fn(() => ({
      lifeStandardCommodityId: 1300,
      fallback: {
        primaryEffectCommodityId: 1001,
        secondaryEffectCommodityId: 1601,
      },
      factions: {},
    })),
    getCommodity: jest.fn((id: number) => ({ id, name: String(id) })),
  };
  const colonySocialService = new ColonySocialService(gameData as any);
  const service = new ColonyCrewService(
    colonyRepo as any,
    statsRepo as any,
    crewTrainingQueueRepo as any,
    crewRepo as any,
    crewAssignmentRepo as any,
    shipRepo as any,
    colonyStatsService as any,
    colonySocialService as any,
  );
  return {
    service,
    colonyRepo,
    statsRepo,
    crewTrainingQueueRepo,
    crewRepo,
    crewAssignmentRepo,
    shipRepo,
    colonyStatsService,
    colonySocialService,
  };
}

describe('ColonyCrewService', () => {
  it('cannot put crew aboard a station being scrapped', async () => {
    const { service, crewAssignmentRepo } = createService();
    await expect(service.transferCrewFromColonyToShip({} as any, { status: 'UNDER_SCRAPPING' } as any, 1))
      .rejects.toThrow('kann nicht bemannt werden');
    expect(crewAssignmentRepo.save).not.toHaveBeenCalled();
  });
  it('calculates a STU-shaped local crew limit from workers and life standard', async () => {
    const { service } = createService();
    const colony = {
      id: 1,
      population: 50,
      stats: { workers: 20 },
      fields: [],
    };

    await expect(service.getLocalCrewLimit(colony as any)).resolves.toBe(13);
  });

  it('pools life standard over all active colonies of the owner', async () => {
    const { service, colonyRepo, colonyStatsService } = createService();
    (colonyStatsService.calculateSummary as jest.Mock).mockImplementation(
      (colony: { id: number }) => ({
        productionDelta: new Map([
          [1001, 20],
          [1601, 0],
          [1300, colony.id === 1 ? 0 : 30],
        ]),
        workersUsed: 20,
      }),
    );
    const hungry = { id: 1, userId: 5, population: 50, stats: { workers: 20 }, fields: [] };
    const farm = { id: 2, userId: 5, population: 50, stats: { workers: 20 }, fields: [] };
    colonyRepo.find.mockResolvedValue([hungry, farm]);

    // 30 life standard for 20 + 20 population: 75 % on both colonies.
    await expect(
      service.loadAccountLifeStandard(hungry as any),
    ).resolves.toMatchObject({ absolute: 30, population: 40, percent: 75 });
    expect(colonyRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 5, isAbandoned: false } }),
    );
    // P 20 - 4 * N 1 = 16 -> 10 + 16 / 5 * 0.75 = 12.4
    await expect(service.getLocalCrewLimit(hungry as any)).resolves.toBe(12);
  });

  it('leaves abandoned colonies out of the life standard pool', () => {
    const { service } = createService();
    const account = service.getAccountLifeStandard([
      { id: 1, population: 50, stats: { workers: 20 }, fields: [] },
      { id: 2, isAbandoned: true, population: 50, stats: { workers: 20 }, fields: [] },
    ] as any);
    expect(account).toMatchObject({ absolute: 100, population: 20, percent: 100 });
  });

  it('sums local crew limits into a global user crew limit', async () => {
    const { service, colonyRepo } = createService();
    colonyRepo.find.mockResolvedValue([
      { id: 1, population: 50, stats: { workers: 20 }, fields: [] },
      { id: 2, population: 50, stats: { workers: 20 }, fields: [] },
    ]);

    await expect(service.getGlobalCrewLimit(1)).resolves.toBe(26);
  });

  it('computes remaining and trainable crew counts', async () => {
    const { service, colonyRepo, crewAssignmentRepo, crewTrainingQueueRepo } =
      createService();
    colonyRepo.find.mockResolvedValue([
      { id: 1, population: 50, stats: { workers: 20 }, fields: [] },
    ]);
    crewAssignmentRepo.count.mockResolvedValue(3);
    crewTrainingQueueRepo.find.mockResolvedValue([{ amount: 2 }]);

    await expect(service.getRemainingCount(1)).resolves.toBe(8);
    await expect(service.getTrainableCount(1)).resolves.toBe(2);
  });

  it('removes excess crew from colonies before evacuating whole ship crews', async () => {
    const { service, colonyRepo, crewAssignmentRepo, crewRepo, shipRepo } =
      createService();
    colonyRepo.find.mockResolvedValue([]);
    crewAssignmentRepo.count.mockResolvedValueOnce(3).mockResolvedValueOnce(0);
    crewAssignmentRepo.find
      .mockResolvedValueOnce([
        { crewId: 1, colonyId: 10, spacecraftId: null },
        { crewId: 2, colonyId: null, spacecraftId: 20 },
        { crewId: 3, colonyId: null, spacecraftId: 20 },
      ])
      .mockResolvedValueOnce([
        { crewId: 2, colonyId: null, spacecraftId: 20 },
        { crewId: 3, colonyId: null, spacecraftId: 20 },
      ]);
    shipRepo.findOne.mockResolvedValue({ id: 20, userId: 5, crew: 2 });

    await expect(service.enforceGlobalCrewLimit(5)).resolves.toBe(3);

    expect(crewAssignmentRepo.delete.mock.calls.map(([where]) => where)).toEqual([
      { crewId: 1 },
      { crewId: 2 },
      { crewId: 3 },
    ]);
    expect(crewRepo.delete).toHaveBeenCalledTimes(3);
    expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({ crew: 0 }));
  });

  it('spares crew in escape pods and recounts hosts that keep foreign crew', async () => {
    const { service, colonyRepo, crewAssignmentRepo, crewRepo, shipRepo } =
      createService();
    colonyRepo.find.mockResolvedValue([]);
    crewAssignmentRepo.count
      .mockResolvedValueOnce(3) // assigned to the user
      .mockResolvedValueOnce(4); // left on the foreign host
    crewAssignmentRepo.find
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { crewId: 1, colonyId: null, spacecraftId: 30 },
        { crewId: 2, colonyId: null, spacecraftId: 31 },
        { crewId: 3, colonyId: null, spacecraftId: 31 },
      ]);
    shipRepo.findOne.mockImplementation(async ({ where: { id } }) =>
      id === 30
        ? { id: 30, crew: 1, shipClass: { category: 'ESCAPE_POD' } }
        : { id: 31, crew: 6, shipClass: { category: 'FRIGATE' } },
    );

    await expect(service.enforceGlobalCrewLimit(5)).resolves.toBe(2);

    expect(crewAssignmentRepo.delete.mock.calls.map(([where]) => where)).toEqual([
      { crewId: 2 },
      { crewId: 3 },
    ]);
    expect(crewRepo.delete).toHaveBeenCalledTimes(2);
    expect(shipRepo.save).toHaveBeenCalledTimes(1);
    expect(shipRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 31, crew: 4 }));
  });

  it('creates crew and colony assignments on training completion', async () => {
    const { service, crewRepo, crewAssignmentRepo, statsRepo } =
      createService();
    crewAssignmentRepo.count.mockResolvedValue(2);
    const colony = { id: 1, userId: 5, stats: { trainedCrew: 0 }, fields: [] };

    await service.createCrewOnColony(colony as any, 2);

    expect(crewRepo.save).toHaveBeenCalledTimes(2);
    expect(crewAssignmentRepo.save).toHaveBeenCalledTimes(2);
    expect(statsRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ trainedCrew: 2 }),
    );
  });

  it('returns all ship crew to the colony when landing', async () => {
    const { service, crewAssignmentRepo, shipRepo } = createService();
    const assignments = [1, 2, 3, 4].map((crewId) => ({
      crewId,
      userId: 5,
      colonyId: null,
      spacecraftId: 9,
    }));
    crewAssignmentRepo.find.mockResolvedValue(assignments);
    crewAssignmentRepo.count.mockResolvedValue(0);
    jest.spyOn(service, 'getLocalCrewLimit').mockResolvedValue(10);
    const colony = {
      id: 1,
      userId: 5,
      systemFieldId: 30,
      systemField: { starSystemId: 2, sx: 4, sy: 6 },
      stats: {},
      fields: [],
    } as any;
    const ship = {
      id: 9,
      userId: 5,
      locationId: 40,
      location: {
        id: 40,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 2, sx: 4, sy: 6 },
      },
      crew: 4,
    } as any;
    await service.landCrewWithShip(colony, ship);

    expect(assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ colonyId: 1, spacecraftId: null }),
      ]),
    );
    expect(ship.crew).toBe(0);
    expect(shipRepo.save).not.toHaveBeenCalled();
  });

  it('keeps one crew member aboard during a normal transfer', async () => {
    const { service, crewAssignmentRepo } = createService();
    crewAssignmentRepo.find.mockResolvedValue(
      [1, 2, 3, 4].map((crewId) => ({
        crewId,
        userId: 5,
        colonyId: null,
        spacecraftId: 9,
      })),
    );
    const colony = {
      id: 1,
      userId: 5,
      systemFieldId: 30,
      systemField: { starSystemId: 2, sx: 4, sy: 6 },
    } as any;
    const ship = {
      id: 9,
      userId: 5,
      locationId: 40,
      location: {
        id: 40,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 2, sx: 4, sy: 6 },
      },
      crew: 4,
    } as any;

    await expect(
      service.transferCrewFromShipToColony(colony, ship, 4),
    ).rejects.toThrow('At least one crew member must remain on ship');
  });

  it('uses the canonical system field for crew transfers', async () => {
    const { service, crewAssignmentRepo } = createService();
    crewAssignmentRepo.find.mockResolvedValue([
      { crewId: 1, userId: 5, colonyId: 1, spacecraftId: null },
    ]);
    const colony = {
      id: 1,
      userId: 5,
      systemFieldId: 30,
      systemField: { starSystemId: 2, sx: 4, sy: 6 },
      stats: {},
    } as any;
    const ship = {
      id: 9,
      userId: 5,
      locationId: 40,
      location: {
        id: 40,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 2, sx: 4, sy: 6 },
      },
      crew: 0,
      crewMax: 2,
    } as any;

    await expect(
      service.transferCrewFromColonyToShip(colony, ship, 1),
    ).resolves.toBeUndefined();
    // WP-CREW-5c: arrivals lose their colony slot and get staffed aboard.
    expect(crewAssignmentRepo.save).toHaveBeenCalledWith(expect.objectContaining({ crewId: 1, spacecraftId: 9, slot: null }));
    expect(jest.mocked(staffCrewPositions).mock.calls[0][2]).toEqual([9]);
  });
});
