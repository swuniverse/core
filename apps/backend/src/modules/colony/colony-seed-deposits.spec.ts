import {
  ColonySeedService,
  SWU_AURODIUM_DEPOSIT_COMMODITY_ID,
} from './colony-seed.service';

const ASTEROID = 3;
const PLANET = 1;

function repo(existing: Array<{ commodityId: number }> = []) {
  return {
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
    find: jest.fn(async () => existing),
  };
}

function createService(options: {
  colonyRows?: Array<{ commodityId: number }>;
  asteroidRows?: Array<{ commodityId: number }>;
}) {
  const depositMiningRepo = repo(options.colonyRows);
  const asteroidRepo = repo(options.asteroidRows);
  const objectRepo = { manager: { getRepository: () => asteroidRepo } };
  const gameData = {
    getColonyClassDeposits: jest.fn(() => [
      { commodityId: 800000225, minAmount: 84, maxAmount: 167 },
      { commodityId: 800000226, minAmount: 25, maxAmount: 50 },
    ]),
  };
  const service = new ColonySeedService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    depositMiningRepo as never,
    objectRepo as never,
    {} as never,
    gameData as never,
  );
  return { service, depositMiningRepo, asteroidRepo };
}

describe('colonization deposits (STU Colonize::createUserDepositMinings)', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    [0, [84, 25]],
    [0.9999, [167, 50]],
  ])('rolls asteroid deposits within [min, max] (random %s)', async (r, amounts) => {
    jest.spyOn(Math, 'random').mockReturnValue(r);
    const { service, asteroidRepo } = createService({});

    await service.ensureAsteroidDepositMining(7, {
      id: 11,
      classId: 800800044,
      objectType: ASTEROID,
    } as never);

    expect(asteroidRepo.save.mock.calls[0][0]).toEqual([
      expect.objectContaining({ commodityId: 800000225, amountLeft: amounts[0] }),
      expect.objectContaining({ commodityId: 800000226, amountLeft: amounts[1] }),
    ]);
  });

  it('does not recreate an asteroid deposit the player already has', async () => {
    const { service, asteroidRepo } = createService({
      asteroidRows: [{ commodityId: 800000225 }],
    });

    await service.ensureAsteroidDepositMining(7, {
      id: 11,
      classId: 800800044,
      objectType: ASTEROID,
    } as never);

    expect(asteroidRepo.save.mock.calls[0][0]).toEqual([
      expect.objectContaining({ userId: 7, celestialObjectId: 11, commodityId: 800000226 }),
    ]);
  });

  it('keeps existing colony deposit rows, including Aurodium, on recolonization', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const { service, depositMiningRepo } = createService({
      colonyRows: [{ commodityId: SWU_AURODIUM_DEPOSIT_COMMODITY_ID }, { commodityId: 800000225 }],
    });

    await (service as any).createInitialDepositMining(
      { id: 5, userId: 7, colonyClassId: 800800001 },
      { id: 11, objectType: PLANET },
    );

    expect(depositMiningRepo.save.mock.calls[0][0]).toEqual([
      expect.objectContaining({ colonyId: 5, commodityId: 800000226, amountLeft: 25 }),
    ]);
  });
});
