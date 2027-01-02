import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { type ColonyTickEvent } from '@swuniverse/shared';
import { DataSource, type ObjectLiteral } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { User } from '../auth/user.entity';
import { GameDataService } from '../game-data/game-data.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import { Message } from '../messaging/entities/message.entity';
import { BuildingFunctionHooksService } from './building-function-hooks.service';
import { BuildingLifecycleService } from './building-lifecycle.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyFabricationService } from './colony-fabrication.service';
import { ColonyStatsService } from './colony-stats.service';
import { ColonyStorageService } from './colony-storage.service';
import { ColonyTickProcessorService } from './colony-tick-processor.service';
import { ColonyTickLockService } from './colony-tick-lock.service';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { ColonyCrewTrainingQueue } from './entities/colony-crew-training-queue.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { ColonyFabricationQueue } from './entities/colony-fabrication-queue.entity';
import { ColonyField } from './entities/colony-field.entity';
import {
  ColonyShipBuildQueue,
  ColonyShipBuildQueueStatus,
} from './entities/colony-ship-build-queue.entity';
import { CrewAssignment } from './entities/crew-assignment.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { Colony } from './entities/colony.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';

describe('Colony completions (PostgreSQL)', () => {
  let source: DataSource;
  let module: TestingModule;
  let processor: ColonyTickProcessorService;
  let colonyId: number;
  let ownerId: number;
  const past = new Date('2026-01-01T00:00:00Z');
  const gameData = {
    getSurfaceCatalog: () => ({ normalize: (id: number) => id }),
    getColonyClass: () => ({ bevGrowthRate: 100, baseProduction: [] }),
    getTerraforming: () => ({ toFieldType: '801000019' }),
    getTerraformingForFieldType: () => [],
    getBuilding: () => ({
      id: 800300535,
      name: 'Fabrik',
      integrity: 100,
      bevUse: 2,
      bevPro: 5,
      production: [],
      bonuses: { storage: 0, energy: 0 },
      functions: [800400027],
    }),
    getBuildingFunctions: () => [800400027],
    getShipClassDefByKey: (): object => ({ allowedBuildingFunctionIds: [800400027] }),
    getHangarShipDef: () => ({
      hangarCommodityId: 800000314,
      displayName: 'Testschiff Rumpf',
    }),
  };
  const jobs = [
    {
      type: 'TERRAFORMING_FINISHED',
      field: { terraformingId: '800700001', terraformingFinishesAt: past },
    },
    {
      type: 'BUILDING_FINISHED',
      field: {
        buildingId: 800300535,
        isBuilding: true,
        isActive: false,
        buildFinishesAt: past,
      },
    },
    { type: 'DOME_FINISHED', field: { domeFinishesAt: past } },
    { type: 'WRECK_REPAIRED', field: { wreckRepairFinishesAt: past } },
  ] satisfies Array<{
    type: ColonyTickEvent['type'];
    field: Partial<ColonyField>;
  }>;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    const entities: Array<new () => ObjectLiteral> = [
      Colony,
      ColonyStats,
      ColonyField,
      ColonyStorage,
      ColonyDepositMining,
      ColonyCrewTrainingQueue,
      User,
      Message,
      ColonyChangeable,
      ColonyShipBuildQueue,
      ColonyFabricationQueue,
      ShipClassDef,
    ];
    module = await Test.createTestingModule({
      providers: [
        ColonyTickProcessorService,
        ColonyTickLockService,
        { provide: DataSource, useValue: source },
        ColonyEventService,
        ColonyStorageService,
        BuildingFunctionHooksService,
        {
          provide: BuildingLifecycleService,
          useFactory: (
            config: ConfigService,
            data: GameDataService,
            hooks: BuildingFunctionHooksService,
          ) =>
            new BuildingLifecycleService(
              source.getRepository(ColonyField),
              source.getRepository(ColonyChangeable),
              config,
              data,
              hooks,
            ),
          inject: [
            ConfigService,
            GameDataService,
            BuildingFunctionHooksService,
          ],
        },
        ...entities.map((entity) => ({
          provide: getRepositoryToken(entity),
          useValue: source.getRepository(entity),
        })),
        { provide: ConfigService, useValue: { get: () => undefined } },
        { provide: GameDataService, useValue: gameData },
        {
          provide: ColonyStatsService,
          useValue: {
            calculateSummary: () => ({
              effectiveStorageMax: 10,
              effectivePopulationMax: 30,
              productionDelta: new Map([[800000211, 20]]),
              researchPoints: 0,
            }),
          },
        },
        {
          provide: ColonyCrewService,
          useValue: { removeExcessColonyCrew: async () => 0, loadAccountLifeStandard: async () => ({ percent: 100 }) },
        },
        { provide: ColonyEconomyService, useValue: {} },
        {
          provide: ColonyFabricationService,
          useValue: { processFabricationQueue: async () => undefined },
        },
        {
          provide: ColonyDefenseService,
          useValue: {
            calculateMaxShieldsByFunctions: () => 0,
            syncShieldCapacity: () => undefined,
          },
        },
      ],
    }).compile();
    await module.init();
    processor = module.get(ColonyTickProcessorService);
  }, 180_000);

  afterAll(async () => {
    await module?.close();
    await source?.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(source);
    const owner = await createUser(source);
    ownerId = owner.id;
    const colony = await source.getRepository(Colony).save({
      userId: owner.id,
      name: 'Naboo',
      colonyClassId: 800800001,
    });
    colonyId = colony.id;
    await source.getRepository(ColonyChangeable).save({
      colonyId,
      workers: 0,
      workless: 20,
      maxPopulation: 30,
      maxStorage: 10,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function loadColony() {
    return source.getRepository(Colony).findOneOrFail({
      where: { id: colonyId },
      relations: [
        'fields',
        'changeable',
        'stats',
        'storage',
        'celestialObject',
      ],
      order: { fields: { fieldIndex: 'ASC' } },
    });
  }

  async function createJob(field: Partial<ColonyField>) {
    const job = await source.getRepository(ColonyField).save({
      colonyId,
      fieldIndex: 43,
      fieldType: 801000001,
      ...field,
    });
    if (field.isBuilding) {
      await source.getRepository(ColonyField).save({
        colonyId,
        fieldIndex: 44,
        fieldType: 801000001,
        buildingId: 800300537,
        isActive: false,
        reactivateAfterUpgrade: job.id,
      });
    }
    return job;
  }

  async function waitForBlockedLocks(minimum = 1) {
    const deadline = performance.now() + 5000;
    let blocked = 0;
    while (blocked < minimum && performance.now() < deadline) {
      const rows: Array<{ blocked: number }> = await source.query(
        `SELECT count(*)::int AS blocked FROM pg_stat_activity
         WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`,
      );
      blocked = rows[0].blocked;
      if (blocked < minimum)
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(blocked).toBeGreaterThanOrEqual(minimum);
  }

  it.each(jobs)(
    'keeps $type from being reopened by a stale main tick save',
    async ({ type, field }) => {
      const now = Date.now();
      const future = new Date(now + 1000);
      const scheduled: Partial<ColonyField> = { ...field };
      if (scheduled.terraformingFinishesAt)
        scheduled.terraformingFinishesAt = future;
      if (scheduled.buildFinishesAt) scheduled.buildFinishesAt = future;
      if (scheduled.domeFinishesAt) scheduled.domeFinishesAt = future;
      if (scheduled.wreckRepairFinishesAt)
        scheduled.wreckRepairFinishesAt = future;
      await createJob(scheduled);
      jest.useFakeTimers({
        now,
        doNotFake: [
          'nextTick',
          'queueMicrotask',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'setImmediate',
          'clearImmediate',
          'hrtime',
          'performance',
        ],
      });
      let release!: () => void;
      let started!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pending = new Promise<void>((resolve) => {
        started = resolve;
      });
      jest
        .spyOn(processor, 'balanceAndProduce')
        .mockImplementationOnce(async () => {
          started();
          await gate;
          return new Map();
        });
      const main = processor.processTick(await loadColony(), 1000);
      await pending;
      jest.setSystemTime(now + 2000);
      const events: ColonyTickEvent[] = [];
      const minute = processor.checkBuildingCompletions(
        await loadColony(),
        events,
        1001,
      );
      try {
        await waitForBlockedLocks();
        expect(await source.getRepository(Message).count()).toBe(0);
      } finally {
        release();
        await Promise.all([main, minute]);
      }
      await processor.checkBuildingCompletions(
        await loadColony(),
        events,
        1002,
      );
      expect(events).toEqual([expect.objectContaining({ type })]);
      expect(await source.getRepository(Message).count()).toBe(1);
      const current = await loadColony();
      if (type === 'BUILDING_FINISHED') {
        expect(current.changeable).toMatchObject({
          workers: 4,
          maxPopulation: 40,
        });
      }
      if (type === 'WRECK_REPAIRED') {
        expect(current.storage).toEqual([
          expect.objectContaining({ commodityId: 800000314, amount: 1 }),
        ]);
      }
    },
  );

  it('lets application queries finish while the separate lock pool is full of waiters', async () => {
    const locks = module.get(ColonyTickLockService);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = locks.run(colonyId, async () => {
      started();
      await gate;
    });
    await pending;
    const waiters = Array.from({ length: 6 }, () =>
      locks.run(colonyId, async () => {
        await source.query('SELECT 1');
      }),
    );
    try {
      await waitForBlockedLocks(3);
      await source.query('SELECT 1');
    } finally {
      release();
      await Promise.all([first, ...waiters]);
    }
  });

  it('releases the outer lock when a colony step fails', async () => {
    const locks = module.get(ColonyTickLockService);
    await expect(
      locks.run(colonyId, async () => {
        throw new Error('step failed');
      }),
    ).rejects.toThrow('step failed');
    await expect(locks.run(colonyId, async () => 'retried')).resolves.toBe(
      'retried',
    );
  });

  it.each(jobs)(
    'completes parallel stale copies of $type only once',
    async ({ type, field }) => {
      await createJob(field);
      const copies = await Promise.all([loadColony(), loadColony()]);
      const reports: ColonyTickEvent[][] = [[], []];

      await Promise.all(
        copies.map((colony, index) =>
          processor.checkBuildingCompletions(
            colony,
            reports[index],
            1000 + index,
          ),
        ),
      );

      expect(reports.flat()).toEqual([
        expect.objectContaining({ type, fieldIndex: 43 }),
      ]);
      const messages = await source.getRepository(Message).find();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        originEventType: type,
        originColonyId: colonyId,
        folder: 'COLONY',
      });
      expect(Number(messages[0].originTickId)).toBe(
        reports[0].length ? 1000 : 1001,
      );
      const current = await loadColony();
      for (const copy of copies) {
        expect(copy.fields).toEqual(current.fields);
        expect(copy.changeable).toEqual(current.changeable);
        expect(copy.storage).toEqual(current.storage);
      }
      if (type === 'TERRAFORMING_FINISHED') {
        expect(messages[0].body).toBe(
          'Geoengineering auf Feld 43 abgeschlossen: Wiese wurde in Wasser umgewandelt.',
        );
        expect(current.fields[0]).toMatchObject({
          terraformingId: null,
          terrainTileId: '801000019',
        });
      }
      if (type === 'BUILDING_FINISHED') {
        expect(current.changeable).toMatchObject({
          workers: 4,
          workless: 16,
          maxPopulation: 40,
        });
        expect(
          current.fields.every((item) => item.isActive && !item.isBuilding),
        ).toBe(true);
        expect(current.fields[1].reactivateAfterUpgrade).toBeNull();
        expect(reports.flat()[0].reactivatedCount).toBe(1);
      }
      if (type === 'DOME_FINISHED')
        expect(current.fields[0].hasDome).toBe(true);
      if (type === 'WRECK_REPAIRED') {
        expect(current.fields[0].wreckRepaired).toBe(true);
        expect(current.storage).toEqual([
          expect.objectContaining({ commodityId: 800000314, amount: 1 }),
        ]);
      }
    },
  );

  it.each(jobs)(
    'rolls back $type and its message on failure, then retries once',
    async ({ field }) => {
      await createJob(field);
      const original = await loadColony();
      const caller = await loadColony();
      const events: ColonyTickEvent[] = [];
      const delivery = module.get(ColonyEventService);
      const createMessages = delivery.createTickEvents.bind(delivery);
      jest
        .spyOn(delivery, 'createTickEvents')
        .mockImplementationOnce(async (...args) => {
          await createMessages(...args);
          throw new Error('delivery failed');
        });

      await expect(
        processor.checkBuildingCompletions(caller, events, 1000),
      ).rejects.toThrow('delivery failed');

      expect(await loadColony()).toEqual(original);
      expect(caller).toEqual(original);
      expect(events).toEqual([]);
      expect(await source.getRepository(Message).count()).toBe(0);

      await processor.checkBuildingCompletions(caller, events, 1001);
      await processor.checkBuildingCompletions(original, events, 1002);
      expect(events).toHaveLength(1);
      expect(await source.getRepository(Message).count()).toBe(1);
    },
  );

  it('finds a droid ship with its droid crew, or neither', async () => {
    jest.spyOn(gameData, 'getShipClassDefByKey').mockReturnValue({ buildMode: 'DROID', crewMin: 6 });
    const droids = () => source.getRepository(CrewAssignment).find({ where: { colonyId }, relations: { crew: true } });
    const hulls = () => source.getRepository(ColonyStorage).countBy({ colonyId, commodityId: 800000314 });
    await createJob({ wreckRepairFinishesAt: past });
    const delivery = module.get(ColonyEventService);
    jest.spyOn(delivery, 'createTickEvents').mockRejectedValueOnce(new Error('delivery failed'));
    await expect(processor.checkBuildingCompletions(await loadColony(), [])).rejects.toThrow('delivery failed');
    expect([await hulls(), (await droids()).length]).toEqual([0, 0]);

    const events: ColonyTickEvent[] = [];
    const colony = await loadColony();
    await processor.checkBuildingCompletions(colony, events);
    expect(await hulls()).toBe(1);
    expect((await droids()).map((row) => row.crew.speciesId)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(events).toMatchObject([{ type: 'WRECK_REPAIRED', amount: 6 }]);
    expect((await source.getRepository(Message).findOneByOrFail({})).body).toContain('dazu 6 Droiden als Besatzung');
    // The main tick saves this colony later; it must not undo the count.
    expect(colony.changeable.trainedCrew).toBe(6);
  });

  it('keeps a wreck repair pending while storage is full', async () => {
    const field = await createJob({ wreckRepairFinishesAt: past });
    const stock = await source.getRepository(ColonyStorage).save({
      colonyId,
      commodityId: 800000211,
      amount: 10,
    });
    const events: ColonyTickEvent[] = [];
    await processor.checkBuildingCompletions(await loadColony(), events);
    expect(events).toEqual([]);
    expect(await source.getRepository(Message).count()).toBe(0);
    expect(
      await source.getRepository(ColonyField).findOneByOrFail({ id: field.id }),
    ).toMatchObject({ wreckRepairFinishesAt: past, wreckRepaired: false });

    await source.getRepository(ColonyStorage).update(stock.id, { amount: 0 });
    await processor.checkBuildingCompletions(await loadColony(), events);
    expect(events).toEqual([
      expect.objectContaining({ type: 'WRECK_REPAIRED' }),
    ]);
    expect(await source.getRepository(Message).count()).toBe(1);
  });

  it('rolls back shipyard resumption with building activation when delivery fails', async () => {
    await createJob({
      buildingId: 800300535,
      isBuilding: true,
      isActive: false,
      buildFinishesAt: past,
    });
    const shipClass = await source.getRepository(ShipClassDef).save({
      key: 'TEST',
      name: 'Testschiff',
      category: 'TEST',
      role: 'SHIP',
    });
    const colony = await loadColony();
    const job = await source.getRepository(ColonyShipBuildQueue).save({
      colonyId,
      userId: ownerId,
      shipClassId: shipClass.id,
      name: 'Testauftrag',
      status: ColonyShipBuildQueueStatus.PAUSED,
      finishesAt: past,
      stoppedAt: past,
    });
    const delivery = module.get(ColonyEventService);
    const createMessages = delivery.createTickEvents.bind(delivery);
    jest
      .spyOn(delivery, 'createTickEvents')
      .mockImplementationOnce(async (...args) => {
        await createMessages(...args);
        throw new Error('delivery failed');
      });
    await expect(processor.checkBuildingCompletions(colony)).rejects.toThrow(
      'delivery failed',
    );
    expect(
      await source
        .getRepository(ColonyShipBuildQueue)
        .findOneByOrFail({ id: job.id }),
    ).toEqual(job);

    await processor.checkBuildingCompletions(colony);
    expect(
      await source
        .getRepository(ColonyShipBuildQueue)
        .findOneByOrFail({ id: job.id }),
    ).toMatchObject({
      status: ColonyShipBuildQueueStatus.QUEUED,
      stoppedAt: null,
    });
  });

  it('holds a competing completion until commit without blocking another colony', async () => {
    await createJob({ domeFinishesAt: past });
    const copies = await Promise.all([loadColony(), loadColony()]);
    const other = await source.getRepository(Colony).save({
      userId: copies[0].userId,
      name: 'Hoth',
      colonyClassId: 800800001,
    });
    await source.getRepository(ColonyField).save({
      colonyId: other.id,
      fieldIndex: 43,
      fieldType: 801000001,
      domeFinishesAt: past,
    });
    const delivery = module.get(ColonyEventService);
    const createMessages = delivery.createTickEvents.bind(delivery);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      started = resolve;
    });
    jest
      .spyOn(delivery, 'createTickEvents')
      .mockImplementationOnce(async (...args) => {
        await createMessages(...args);
        started();
        await gate;
        return [];
      });
    const reports: ColonyTickEvent[][] = [[], []];
    const first = processor.checkBuildingCompletions(copies[0], reports[0]);
    await pending;
    const second = processor.checkBuildingCompletions(copies[1], reports[1]);
    try {
      const deadline = Date.now() + 5000;
      let blocked = false;
      while (!blocked && Date.now() < deadline) {
        const rows: Array<{ blocked: boolean }> = await source.query(
          `SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0
          ) AS blocked`,
        );
        blocked = rows[0].blocked;
        if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(blocked).toBe(true);
      expect(reports).toEqual([[], []]);
      expect(copies[0].fields[0].hasDome).toBe(false);
      expect(await source.getRepository(Message).count()).toBe(0);
      await processor.checkBuildingCompletions(other);
      expect(await source.getRepository(Message).count()).toBe(1);
    } finally {
      release();
      await Promise.all([first, second]);
    }
    expect(reports.flat()).toEqual([{ type: 'DOME_FINISHED', fieldIndex: 43 }]);
    expect(await source.getRepository(Message).count()).toBe(2);
  });

  it('delivers later real jobs on the same field and identical jobs on other colonies', async () => {
    const job = { terraformingId: '800700001', terraformingFinishesAt: past };
    const field = await createJob(job);
    await processor.checkBuildingCompletions(await loadColony(), [], 1000);
    await source.getRepository(ColonyField).update(field.id, job);
    const first = await loadColony();
    const other = await source.getRepository(Colony).save({
      userId: first.userId,
      name: 'Hoth',
      colonyClassId: 800800001,
    });
    await source.getRepository(ColonyField).save({
      colonyId: other.id,
      fieldIndex: 43,
      fieldType: 801000001,
      ...job,
    });
    const second = await source.getRepository(Colony).findOneOrFail({
      where: { id: other.id },
      relations: ['fields'],
    });
    await Promise.all([
      processor.checkBuildingCompletions(first, [], 1001),
      processor.checkBuildingCompletions(second, [], 1002),
    ]);
    const messages = await source.getRepository(Message).find();
    expect(messages).toHaveLength(3);
    expect(
      messages.every(
        (item) =>
          item.body === 'Geoengineering auf Feld 43 abgeschlossen: Wiese wurde in Wasser umgewandelt.',
      ),
    ).toBe(true);
    expect(
      messages.filter((item) => item.originColonyId === colonyId),
    ).toHaveLength(2);
  });

  it.each([{ userId: null }, { isAbandoned: true }])(
    'does not complete jobs for an invalid current owner: %j',
    async (changes) => {
      await createJob({ domeFinishesAt: past });
      const stale = await loadColony();
      await source.getRepository(Colony).update(colonyId, changes);
      const events: ColonyTickEvent[] = [];
      await processor.checkBuildingCompletions(stale, events);
      expect(events).toEqual([]);
      expect(await source.getRepository(Message).count()).toBe(0);
      expect((await loadColony()).fields[0].hasDome).toBe(false);
    },
  );
});
