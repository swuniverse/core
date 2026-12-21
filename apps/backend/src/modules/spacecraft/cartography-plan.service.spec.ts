jest.mock('./entities/cartography-plan.entity', () => ({
  CartographyPlan: class CartographyPlan {},
  CartographyCompletionOutcome: {
    SUCCESS: 'SUCCESS',
    INVALIDATED: 'INVALIDATED',
  },
  CartographyTargetType: { SYSTEM: 'SYSTEM', REGION: 'REGION' },
  CartographyPlanStatus: {
    PLANNED: 'PLANNED',
    MEASURED: 'MEASURED',
    FINISHING: 'FINISHING',
    DONE: 'DONE',
  },
}));
jest.mock('../starmap/entities/system-field.entity', () => ({
  SystemField: class SystemField {},
}));
jest.mock('../starmap/entities/system-exploration.entity', () => ({
  SystemExploration: class SystemExploration {},
}));

import { BadRequestException } from '@nestjs/common';
import { CartographyPlanStatus } from './entities/cartography-plan.entity';
import {
  CartographyPlanService,
  cartographyPlanTarget,
  isSystemCharted,
  regionTarget,
  systemTarget,
} from './cartography-plan.service';

/** Insert query builder whose `execute` returns the given RETURNING rows. */
const insertReturning = (raw: unknown[]) => ({
  createQueryBuilder: () => {
    const qb = {
      insert: () => qb,
      values: () => qb,
      orIgnore: () => qb,
      returning: () => qb,
      execute: async () => ({ raw }),
    };
    return qb;
  },
});

describe('CartographyPlanService', () => {
  it('returns the existing player/system plan without replacing its persisted measurement fields', async () => {
    const existing = {
      id: 4,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [7, 8],
    };
    const repo = {
      findOne: jest.fn(async () => existing),
      create: jest.fn(),
      save: jest.fn(),
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(42), [1, 2, 3])).resolves.toBe(existing);

    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('preserves a legacy terminal plan instead of reopening cartography', async () => {
    const existing = {
      id: 4,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.DONE,
      remainingFieldIds: [],
      completionOutcome: null,
      completedAt: new Date('2026-10-16T10:00:00.000Z'),
    };
    const repo = {
      findOne: jest.fn(async () => existing),
      create: jest.fn(),
      save: jest.fn(),
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(42), [1, 2, 3])).resolves.toBe(existing);

    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('returns the concurrently created player/system plan on a duplicate-key race', async () => {
    const concurrentPlan = {
      id: 8,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.MEASURED,
      remainingFieldIds: [],
    };
    const repo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(concurrentPlan),
      create: jest.fn((plan) => plan),
      save: jest.fn(async () => {
        throw { code: '23505' };
      }),
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(42), [1, 2])).resolves.toBe(
      concurrentPlan,
    );
    expect(repo.create).toHaveBeenCalledWith({
      userId: 11,
      targetType: 'SYSTEM',
      starSystemId: 42,
      mapRegionId: null,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [1, 2],
      finalizationStartedAt: null,
      finalizationTick: null,
      finalizingSpacecraftId: null,
      completedAt: null,
      completionOutcome: null,
    });
  });

  it('marks a plan without measurement fields as measured at creation', async () => {
    const repo = {
      findOne: jest.fn(async () => null),
      create: jest.fn((plan) => plan),
      save: jest.fn(async (plan) => ({ id: 9, ...plan })),
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(42), [])).resolves.toMatchObject({
      status: CartographyPlanStatus.MEASURED,
      remainingFieldIds: [],
    });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ status: CartographyPlanStatus.MEASURED }),
    );
  });

  it('returns one preserved plan to parallel planners after a duplicate-key race', async () => {
    const persisted = {
      id: 17,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [3, 4],
    };
    const repo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(persisted),
      create: jest.fn((plan) => plan),
      save: jest.fn(async () => {
        throw { code: '23505' };
      }),
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(42), [99])).resolves.toBe(persisted);
    expect(persisted.remainingFieldIds).toEqual([3, 4]);
  });

  it('resets only the finishing plan for a deactivated finalizing spacecraft', async () => {
    const plan = {
      id: 3,
      status: CartographyPlanStatus.FINISHING,
      remainingFieldIds: [],
      finalizingSpacecraftId: 9,
      finalizationStartedAt: new Date(),
      finalizationTick: 2,
    };
    const repo = {
      findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false),
      save: jest.fn(async (value) => value),
    };
    const service = new CartographyPlanService(repo as never);

    await service.resetFinishingForSpacecraft(9);

    expect(plan).toMatchObject({
      status: CartographyPlanStatus.MEASURED,
      finalizingSpacecraftId: null,
      finalizationStartedAt: null,
      finalizationTick: null,
    });
    expect(repo.save).toHaveBeenCalledWith(plan);
  });

  it('atomically claims one arrived measurement point, then marks the plan measured', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [7],
    };
    const repo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'SystemExploration'
                ? { findOne: jest.fn(async () => null) }
                : entity.name === 'SystemField'
                  ? { find: jest.fn(async () => [{ id: 7 }]) }
                  : {
                      findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false),
                      save: jest.fn(async (value) => value),
                    },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.claimArrived(11, systemTarget(42), 7)).resolves.toEqual({
      claimed: true,
      completed: true,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.MEASURED,
      remainingFieldIds: [],
    });
  });

  it('removes disappeared planned fields and ends a plan without an arrival reward', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [7],
    };
    const save = jest.fn(async (value) => value);
    const repo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'SystemExploration'
                ? { findOne: jest.fn(async () => null) }
                : entity.name === 'SystemField'
                  ? { find: jest.fn(async () => []) }
                  : { findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false), save },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.claimArrived(11, systemTarget(42), 99)).resolves.toEqual({
      claimed: false,
      completed: false,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'INVALIDATED',
      remainingFieldIds: [],
      completedAt: expect.any(Date),
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('keeps already reached points but invalidates a plan when its remaining fields disappear', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.PLANNED,
      remainingFieldIds: [7, 8],
    };
    const save = jest.fn(async (value) => value);
    const repo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'SystemExploration'
                ? { findOne: jest.fn(async () => null) }
                : entity.name === 'SystemField'
                  ? { find: jest.fn(async () => [{ id: 8 }]) }
                  : { findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false), save },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(repo as never);

    await expect(service.claimArrived(11, systemTarget(42), 99)).resolves.toEqual({
      claimed: false,
      completed: false,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'INVALIDATED',
      remainingFieldIds: [8],
      completedAt: expect.any(Date),
    });
    expect(save).toHaveBeenCalledWith(plan);
  });

  it('allows exactly one transition from measured to finishing', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.MEASURED,
      remainingFieldIds: [],
      finalizationStartedAt: null,
      finalizationTick: null,
      finalizingSpacecraftId: null,
    };
    const repo = {
      findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false),
      save: jest.fn(async (value) => value),
    };
    const service = new CartographyPlanService(repo as never);
    const startedAt = new Date('2026-10-16T12:00:00.000Z');

    await expect(
      service.startFinalization(11, systemTarget(42), 9, startedAt),
    ).resolves.toMatchObject({
      status: CartographyPlanStatus.FINISHING,
      finalizingSpacecraftId: 9,
      finalizationTick: 0,
      finalizationStartedAt: startedAt,
    });

    await expect(
      service.startFinalization(11, systemTarget(42), 10, startedAt),
    ).rejects.toEqual(
      new BadRequestException('Die Kartographie wird bereits finalisiert'),
    );
  });

  it('lets another own spacecraft restart a reset measured plan as a fresh finalization', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.MEASURED,
      remainingFieldIds: [],
      finalizationStartedAt: null,
      finalizationTick: null,
      finalizingSpacecraftId: null,
    };
    const repo = {
      findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false),
      save: jest.fn(async (value) => value),
    };
    const service = new CartographyPlanService(repo as never);
    const restartedAt = new Date('2026-10-17T12:00:00.000Z');

    await expect(
      service.startFinalization(11, systemTarget(42), 10, restartedAt),
    ).resolves.toMatchObject({
      status: CartographyPlanStatus.FINISHING,
      finalizingSpacecraftId: 10,
      finalizationTick: 0,
      finalizationStartedAt: restartedAt,
    });
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('completes exactly once after three valid main ticks and persists personal discovery', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.FINISHING,
      remainingFieldIds: [],
      finalizationStartedAt: new Date('2026-10-16T12:00:00.000Z'),
      finalizationTick: 2,
      finalizingSpacecraftId: 9,
      completedAt: null,
    };
    const planRepo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'SystemExploration'
                ? insertReturning([{ id: 1 }])
                : { findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false), save: jest.fn() },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(planRepo as never);

    await expect(service.progressFinalization(9)).resolves.toEqual({
      completed: true,
      userId: 11,
      starSystemId: 42,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'SUCCESS',
      finalizationTick: 3,
      finalizingSpacecraftId: null,
    });
  });

  it('charts without reward when the player already has a database entry for the system', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.FINISHING,
      remainingFieldIds: [],
      finalizationTick: 2,
      finalizingSpacecraftId: 9,
      completedAt: null,
    };
    const planRepo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'SystemExploration'
                ? insertReturning([])
                : { findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false), save: jest.fn() },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(planRepo as never);

    await expect(service.progressFinalization(9)).resolves.toEqual({
      completed: false,
      userId: null,
      starSystemId: null,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'INVALIDATED',
      finalizingSpacecraftId: null,
      finalizationTick: null,
      finalizationStartedAt: null,
      completedAt: expect.any(Date),
    });
  });

  it('ends an open finalization without a reward when an own colony already charted the system', async () => {
    const plan = {
      id: 3,
      userId: 11,
      starSystemId: 42,
      status: CartographyPlanStatus.FINISHING,
      remainingFieldIds: [],
      finalizationTick: 1,
      finalizingSpacecraftId: 9,
      completedAt: null,
    };
    const planRepo = {
      manager: {
        transaction: jest.fn(async (work) =>
          work({
            getRepository: (entity: { name: string }) =>
              entity.name === 'Colony'
                ? { existsBy: jest.fn(async () => true) }
                : { findOne: jest.fn(async () => plan),
                      existsBy: jest.fn(async () => false), save: jest.fn() },
          }),
        ),
      },
    };
    const service = new CartographyPlanService(planRepo as never);

    await expect(service.progressFinalization(9)).resolves.toEqual({
      completed: false,
      userId: null,
      starSystemId: null,
    });
    expect(plan).toMatchObject({
      status: CartographyPlanStatus.DONE,
      completionOutcome: 'INVALIDATED',
      finalizingSpacecraftId: null,
      finalizationTick: null,
      finalizationStartedAt: null,
      completedAt: expect.any(Date),
    });
  });

  it('treats any finished system plan or a colony active for 35 ticks as charted', async () => {
    const planExists = jest.fn(async () => false);
    const colonyExists = jest.fn(async () => false);
    const manager = {
      getRepository: (entity: { name: string }) =>
        entity.name === 'Colony' ? { existsBy: colonyExists } : { existsBy: planExists },
    };

    await expect(isSystemCharted(manager as never, 11, 42)).resolves.toBe(false);
    // No completionOutcome filter: a plan finished without reward also charts the system.
    expect(planExists).toHaveBeenCalledWith({
      userId: 11,
      targetType: 'SYSTEM',
      starSystemId: 42,
      status: 'DONE',
    });
    expect(colonyExists).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 11, starSystemId: 42, isAbandoned: false }),
    );

    planExists.mockResolvedValueOnce(true);
    await expect(isSystemCharted(manager as never, 11, 42)).resolves.toBe(true);
    colonyExists.mockResolvedValueOnce(true);
    await expect(isSystemCharted(manager as never, 11, 42)).resolves.toBe(true);
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects an invalid target id %p without querying', async (id) => {
    const repo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
    const service = new CartographyPlanService(repo as never);

    await expect(service.createPlan(11, systemTarget(id), [])).rejects.toThrow(BadRequestException);
    await expect(service.getPlan(11, regionTarget(id))).rejects.toThrow(BadRequestException);
    expect(repo.findOne).not.toHaveBeenCalled();
  });

  it('creates region plans with exactly the region reference', async () => {
    const repo = {
      findOne: jest.fn(async () => null),
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ id: 5, ...value })),
    };
    const service = new CartographyPlanService(repo as never);

    const plan = await service.createPlan(11, regionTarget(3), [4]);

    expect(repo.findOne).toHaveBeenCalledWith({ where: { userId: 11, targetType: 'REGION', mapRegionId: 3 } });
    expect(plan).toMatchObject({ targetType: 'REGION', mapRegionId: 3, starSystemId: null });
    expect(cartographyPlanTarget(plan)).toEqual(regionTarget(3));
  });
});
