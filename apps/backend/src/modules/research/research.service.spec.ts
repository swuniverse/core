jest.mock('./entities/research.entity', () => ({
  Research: class Research {},
  ResearchStatus: {
    LOCKED: 'LOCKED',
    AVAILABLE: 'AVAILABLE',
    IN_PROGRESS: 'IN_PROGRESS',
    QUEUED: 'QUEUED',
    COMPLETED: 'COMPLETED',
  },
}));
jest.mock('../auth/user.entity', () => ({ User: class User {} }));

import { Faction } from '@swuniverse/shared';
import { ResearchService } from './research.service';
import { TechDef } from '../game-data/game-data.service';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogCommodity = (sourceId: number) => catalogIds.commodity.map[String(sourceId)];

function makeTech(
  id: number,
  effort: number,
  deps: { type: string; techIds: number[] }[] = [],
  faction: TechDef['faction'] = 'SHARED',
): TechDef {
  return {
    id,
    name: `Tech ${id}`,
    category: 'stu',
    effort,
    dependencies: deps,
    faction,
  } as unknown as TechDef;
}

describe('ResearchService – path resolution', () => {
  let service: ResearchService;
  let techs: TechDef[];
  let rootTechIds: Set<number>;

  beforeEach(() => {
    techs = [];
    rootTechIds = new Set();
    const mockGameData = {
      getTechTree: () => techs,
      getTech: (id: number) => techs.find((tech) => tech.id === id) ?? null,
      isResearchRoot: (id: number) => rootTechIds.has(id),
      getCommodity: () => null,
      getBuilding: () => null,
    };
    const mockRepo = {} as any;
    service = new ResearchService(
      mockRepo,
      mockGameData as any,
      {} as any,
      {} as any,
    );
  });

  function setTechs(...defs: TechDef[]) {
    techs = defs;
  }

  it('resolves linear chain', () => {
    setTechs(
      makeTech(10, 5),
      makeTech(20, 10, [{ type: 'REQUIRE', techIds: [10] }]),
      makeTech(30, 15, [{ type: 'REQUIRE', techIds: [20] }]),
    );
    const path = (service as any).resolvePrerequisitePath(30, new Set());
    expect(path).toEqual([10, 20, 30]);
  });

  it('skips completed techs', () => {
    setTechs(
      makeTech(10, 5),
      makeTech(20, 10, [{ type: 'REQUIRE', techIds: [10] }]),
      makeTech(30, 15, [{ type: 'REQUIRE', techIds: [20] }]),
    );
    const path = (service as any).resolvePrerequisitePath(30, new Set([10]));
    expect(path).toEqual([20, 30]);
  });

  it('handles diamond dependencies', () => {
    setTechs(
      makeTech(10, 5),
      makeTech(20, 10, [{ type: 'REQUIRE', techIds: [10] }]),
      makeTech(21, 8, [{ type: 'REQUIRE', techIds: [10] }]),
      makeTech(30, 15, [{ type: 'REQUIRE', techIds: [20, 21] }]),
    );
    const path = (service as any).resolvePrerequisitePath(30, new Set());
    // 10 must come before 20 and 21, all before 30
    expect(path.indexOf(10)).toBeLessThan(path.indexOf(20));
    expect(path.indexOf(10)).toBeLessThan(path.indexOf(21));
    expect(path.indexOf(20)).toBeLessThan(path.indexOf(30));
    expect(path.indexOf(21)).toBeLessThan(path.indexOf(30));
  });

  it('picks cheapest REQUIRE_SOME option', () => {
    setTechs(
      makeTech(10, 100),
      makeTech(11, 5),
      makeTech(30, 15, [{ type: 'REQUIRE_SOME', techIds: [10, 11] }]),
    );
    const path = (service as any).resolvePrerequisitePath(30, new Set());
    expect(path).toContain(11);
    expect(path).not.toContain(10);
  });

  it('skips root tech IDs', () => {
    setTechs(
      makeTech(1001, 0),
      makeTech(20, 10, [{ type: 'REQUIRE', techIds: [1001] }]),
    );
    rootTechIds.add(1001);
    const path = (service as any).resolvePrerequisitePath(20, new Set());
    expect(path).toEqual([20]);
    expect(path).not.toContain(1001);
  });

  it('returns empty for already-completed target', () => {
    setTechs(makeTech(10, 5));
    const path = (service as any).resolvePrerequisitePath(10, new Set([10]));
    expect(path).toEqual([]);
  });
});

describe('ResearchService – start production boost surcharge', () => {
  let service: ResearchService;
  const techs = [
    { ...makeTech(10, 10), commodityId: catalogCommodity(2) },
    { ...makeTech(11, 30), commodityId: catalogCommodity(5) },
  ] as TechDef[];

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-12T12:00:00Z'));
    const users = { findOne: async () => ({ id: 42, createdAt: new Date('2027-01-10T10:00:00Z') }) };
    service = new ResearchService(
      {} as any,
      {
        getTechTree: () => techs,
        getTech: (id: number) => techs.find((tech) => tech.id === id) ?? null,
        isResearchRoot: () => false,
      } as any,
      {} as any,
      {} as any,
      undefined,
      undefined,
      undefined,
      users as any,
    );
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const pointsFor = async (tech: TechDef) =>
    (service as any).getPointsRequiredForUser(tech, await (service as any).loadProductionBoost(42));

  it('triples resource research but not hypermatter research while the boost runs', async () => {
    expect(await pointsFor(techs[0])).toBe(30);
    expect(await pointsFor(techs[1])).toBe(30);
  });

  it('charges the base effort once the boost has ended', async () => {
    jest.setSystemTime(new Date('2027-10-27T12:00:00Z'));
    expect(await pointsFor(techs[0])).toBe(10);
  });
});

describe('ResearchService – state deduplication', () => {
  let service: ResearchService;
  let techs: TechDef[];
  let mockRepo: { find: jest.Mock<Promise<never[]>, []> };

  beforeEach(() => {
    techs = [];
    const mockGameData = {
      getTechTree: () => techs,
      getTech: (id: number) => techs.find((tech) => tech.id === id) ?? null,
      isResearchRoot: () => false,
      getCommodity: () => null,
      getBuilding: () => null,
    };
    mockRepo = {
      find: jest.fn().mockResolvedValue([]),
    };
    service = new ResearchService(
      mockRepo as unknown as ConstructorParameters<typeof ResearchService>[0],
      mockGameData as unknown as ConstructorParameters<
        typeof ResearchService
      >[1],
      {} as ConstructorParameters<typeof ResearchService>[2],
      {} as ConstructorParameters<typeof ResearchService>[3],
    );
  });

  it('returns completedAt and display data for unlocked ship classes and modules', async () => {
    const completedAt = new Date('2026-10-22T12:34:56.000Z');
    techs = [
      {
        ...makeTech(910001, 10),
        unlocks: {
          shipClasses: ['REBEL_SCOUT'],
          modules: ['Militär-Scanner'],
        },
      } as TechDef,
    ];
    mockRepo.find.mockResolvedValue([
      {
        techId: 910001,
        status: 'COMPLETED',
        completedAt,
      } as never,
    ]);
    const gameData = (service as any).gameData;
    gameData.getShipClassDefByKey = () => ({
      key: 'REBEL_SCOUT',
      name: 'A-Wing Aufklärer',
    });
    gameData.getAllFabricationItems = () => [
      {
        displayName: 'Militär-Scanner',
        moduleType: 'Militär-Scanner',
        outputCommodityId: 9901,
      },
    ];

    const state = await service.getResearchState(42, null);

    expect(state[0]).toMatchObject({
      completedAt,
      unlocks: {
        shipClasses: [
          { key: 'REBEL_SCOUT', name: 'A-Wing Aufklärer' },
        ],
        modules: [
          {
            name: 'Militär-Scanner',
            commodityId: 9901,
          },
        ],
      },
    });
  });

  it('includes shared technology for both factions', async () => {
    techs = [makeTech(910000, 10, [], 'SHARED')];

    const rebelState = await service.getResearchState(
      42,
      Faction.REBEL_ALLIANCE,
    );
    const empireState = await service.getResearchState(
      42,
      Faction.GALACTIC_EMPIRE,
    );

    expect(rebelState.map((tech) => tech.id)).toEqual([910000]);
    expect(empireState.map((tech) => tech.id)).toEqual([910000]);
  });

  it('hides research gated by an unowned award and reveals it after the award is granted', async () => {
    techs = [
      makeTech(910001, 10),
      { ...makeTech(910002, 20), neededAwardKey: 'RESEARCH_STATIONS' },
    ];
    const hasAward = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    (service as any).awardService = { hasAward };

    const withoutAward = await service.getResearchState(42, null);
    const withAward = await service.getResearchState(42, null);

    expect(withoutAward.map((tech) => tech.id)).toEqual([910001]);
    expect(withAward.map((tech) => tech.id)).toEqual([910001, 910002]);
    expect(hasAward).toHaveBeenCalledWith(42, 'RESEARCH_STATIONS');
  });

  it('deduplicates repeated tech definitions by id in research state', async () => {
    techs = [
      makeTech(910001, 10),
      makeTech(910001, 10),
      makeTech(910004, 20),
      makeTech(910004, 20),
      makeTech(910007, 30),
    ];

    const state = await service.getResearchState(42, null);

    expect(state.map((tech) => tech.id)).toEqual([910001, 910004, 910007]);
    expect(mockRepo.find).toHaveBeenCalledTimes(1);
  });

  it('hides the imperial-exclusive Tarnfeld-Generator from rebel research state', async () => {
    techs = [
      makeTech(200501, 60, [], Faction.REBEL_ALLIANCE),
      makeTech(200503, 60, [], Faction.GALACTIC_EMPIRE),
      makeTech(
        60100,
        50,
        [{ type: 'REQUIRE', techIds: [200503] }],
        Faction.GALACTIC_EMPIRE,
      ),
    ];

    const rebelState = await service.getResearchState(
      42,
      Faction.REBEL_ALLIANCE,
    );
    const empireState = await service.getResearchState(
      42,
      Faction.GALACTIC_EMPIRE,
    );

    expect(rebelState.map((tech) => tech.id)).toEqual([200501]);
    expect(rebelState.map((tech) => tech.id)).not.toContain(60100);

    const empireCloakingGenerator = empireState.find(
      (tech) => tech.id === 60100,
    );
    expect(empireState.map((tech) => tech.id)).toEqual([200503, 60100]);
    expect(empireCloakingGenerator?.dependencies).toEqual([
      { type: 'REQUIRE', techIds: [200503] },
    ]);
  });

  it('includes excluded research in the tree payload with an EXCLUDED status', async () => {
    techs = [
      makeTech(10, 5, [{ type: 'EXCLUDE', techIds: [20] }]),
      makeTech(20, 5),
      makeTech(30, 5, [], Faction.GALACTIC_EMPIRE),
    ];
    mockRepo.find.mockResolvedValue([
      { techId: 10, status: 'IN_PROGRESS' } as never,
    ]);

    const state = await service.getResearchTreeState(
      42,
      Faction.REBEL_ALLIANCE,
    );
    const excluded = state.find((entry) => entry.id === 20);

    expect(state.map((entry) => entry.id)).toEqual([10, 20]);
    expect(state.find((entry) => entry.id === 10)?.dependencies).toEqual([
      { type: 'EXCLUDE', techIds: [20] },
    ]);
    expect(excluded?.status).toBe('EXCLUDED');
    expect(excluded?.dependencies).toEqual([]);
    expect(await service.getResearchState(42, Faction.REBEL_ALLIANCE)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: 20 })]),
    );
  });

  it('hides the excluded target after its source research starts', async () => {
    techs = [
      makeTech(10, 5, [{ type: 'EXCLUDE', techIds: [20] }]),
      makeTech(20, 5),
    ];
    mockRepo.find.mockResolvedValue([
      { techId: 10, status: 'IN_PROGRESS' } as never,
    ]);

    const state = await service.getResearchState(42, null);

    expect(state.map((tech) => tech.id)).toEqual([10]);
  });

  it('uses faction-specific duplicate tech definitions for imperial module dependencies', async () => {
    techs = [
      makeTech(200101, 12, [], Faction.REBEL_ALLIANCE),
      makeTech(200103, 12, [], Faction.GALACTIC_EMPIRE),
      makeTech(200501, 60, [], Faction.REBEL_ALLIANCE),
      makeTech(200503, 60, [], Faction.GALACTIC_EMPIRE),
      makeTech(
        290001,
        40,
        [{ type: 'REQUIRE', techIds: [200101] }],
        Faction.REBEL_ALLIANCE,
      ),
      makeTech(
        290001,
        40,
        [{ type: 'REQUIRE', techIds: [200103] }],
        Faction.GALACTIC_EMPIRE,
      ),
      makeTech(
        290004,
        180,
        [{ type: 'REQUIRE', techIds: [200501, 290001] }],
        Faction.REBEL_ALLIANCE,
      ),
      makeTech(
        290004,
        180,
        [{ type: 'REQUIRE', techIds: [200503, 290001] }],
        Faction.GALACTIC_EMPIRE,
      ),
    ];

    const rebelState = await service.getResearchState(
      42,
      Faction.REBEL_ALLIANCE,
    );
    const empireState = await service.getResearchState(
      42,
      Faction.GALACTIC_EMPIRE,
    );

    expect(rebelState.find((tech) => tech.id === 290001)?.dependencies).toEqual(
      [{ type: 'REQUIRE', techIds: [200101] }],
    );
    expect(rebelState.find((tech) => tech.id === 290004)?.dependencies).toEqual(
      [{ type: 'REQUIRE', techIds: [200501, 290001] }],
    );
    expect(
      empireState.find((tech) => tech.id === 290001)?.dependencies,
    ).toEqual([{ type: 'REQUIRE', techIds: [200103] }]);
    expect(
      empireState.find((tech) => tech.id === 290004)?.dependencies,
    ).toEqual([{ type: 'REQUIRE', techIds: [200503, 290001] }]);
  });
});

describe('ResearchService – completion notifications', () => {
  const completedTech = {
    ...makeTech(10, 5),
    mappedCommodityId: catalogCommodity(7),
  } as TechDef;

  function setup(remainingPoints: number, production = 5) {
    const research = {
      id: 91,
      userId: 42,
      techId: 10,
      status: 'IN_PROGRESS',
      remainingPoints,
      spentPoints: 0,
      progress: 0,
      finishesAt: new Date(),
      completedAt: null as Date | null,
      blockedReason: null,
    };
    const repository = {
      findOne: jest.fn().mockResolvedValueOnce(research),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(async (value) => value),
    };
    const messaging = { sendSystem: jest.fn().mockResolvedValue({}) };
    const gateway = { emitToUser: jest.fn() };
    const service = new ResearchService(
      repository as any,
      {
        getTech: () => completedTech,
        getTechTree: () => [completedTech],
        isResearchRoot: () => false,
      } as any,
      messaging as any,
      gateway as any,
    );

    return {
      service,
      research,
      repository,
      messaging,
      gateway,
      commodityProduction: new Map([[catalogCommodity(7), production]]),
    };
  }

  it('sets the completion timestamp and sends one colony message and websocket event', async () => {
    const context = setup(5);
    const beforeCompletion = new Date();

    await context.service.processTick(42, 0, context.commodityProduction);

    expect(context.research.completedAt).toEqual(expect.any(Date));
    expect(context.research.completedAt?.getTime()).toBeGreaterThanOrEqual(
      beforeCompletion.getTime(),
    );
    expect(context.messaging.sendSystem).toHaveBeenCalledWith(
      42,
      "Forschung 'Tech 10' wurde abgeschlossen",
      'research-completed:91',
      expect.anything(),
    );
    expect(context.gateway.emitToUser).toHaveBeenCalledWith(
      42,
      'RESEARCH_COMPLETED',
      { techId: 10, name: 'Tech 10' },
    );
  });

  it('does not notify when research remains in progress', async () => {
    const context = setup(10);

    await context.service.processTick(42, 0, context.commodityProduction);

    expect(context.messaging.sendSystem).not.toHaveBeenCalled();
    expect(context.gateway.emitToUser).not.toHaveBeenCalled();
  });

  it.each([
    [Faction.REBEL_ALLIANCE, 1.1, 11],
    [Faction.GALACTIC_EMPIRE, 1, 10],
  ])(
    'applies the %s research multiplier once to produced points',
    async (faction, researchMultiplier, expectedPoints) => {
      const context = setup(100, 10);
      const findByKey = jest.fn().mockResolvedValue({
        key: faction,
        modifiers: [{ researchMultiplier }],
      });
      const service = new ResearchService(
        context.repository as any,
        {
          getTech: () => completedTech,
          getTechTree: () => [completedTech],
          isResearchRoot: () => false,
        } as any,
        context.messaging as any,
        context.gateway as any,
        { findByKey } as any,
      );

      await service.processTick(42, 0, context.commodityProduction, faction);

      expect(context.research.spentPoints).toBe(expectedPoints);
      expect(context.research.remainingPoints).toBe(100 - expectedPoints);
      expect(findByKey).toHaveBeenCalledWith(faction);
    },
  );

  it('floors multiplied production without carrying fractional points', async () => {
    const context = setup(100, 5);
    const service = new ResearchService(
      context.repository as any,
      {
        getTech: () => completedTech,
        getTechTree: () => [completedTech],
        isResearchRoot: () => false,
      } as any,
      context.messaging as any,
      context.gateway as any,
      {
        findByKey: jest.fn().mockResolvedValue({
          modifiers: [{ researchMultiplier: 0.9 }],
        }),
      } as any,
    );

    await service.processTick(
      42,
      0,
      context.commodityProduction,
      Faction.GALACTIC_EMPIRE,
    );

    expect(context.research.spentPoints).toBe(4);
    expect(context.research.remainingPoints).toBe(96);
  });

  it('does not duplicate a durable completion message on a repeated tick', async () => {
    const context = setup(5);

    await context.service.processTick(42, 0, context.commodityProduction);
    await context.service.processTick(42, 0, context.commodityProduction);

    expect(context.messaging.sendSystem).toHaveBeenCalledTimes(1);
    expect(context.messaging.sendSystem).toHaveBeenCalledWith(
      42,
      expect.any(String),
      'research-completed:91',
      expect.anything(),
    );
  });
});

describe('ResearchService – award integration', () => {
  it('rejects starting research when its required award is not owned', async () => {
    const tech = {
      ...makeTech(10, 5),
      neededAwardKey: 'RESEARCH_STATIONS',
    } as TechDef;
    const service = new ResearchService(
      { find: jest.fn().mockResolvedValue([]) } as any,
      { getTechTree: () => [tech], getTech: () => tech, isResearchRoot: () => false } as any,
      {} as any,
      {} as any,
      undefined,
      { hasAward: jest.fn().mockResolvedValue(false) } as any,
    );

    await expect(service.startResearch(42, 10)).rejects.toThrow(
      'Required award not owned',
    );
  });

  it('grants the configured award when research completes', async () => {
    const tech = {
      ...makeTech(10, 5),
      mappedCommodityId: catalogCommodity(7),
      awardKey: 'RESEARCH_INTERSTELLAR',
    } as TechDef;
    const research = {
      id: 91,
      userId: 42,
      techId: 10,
      status: 'IN_PROGRESS',
      remainingPoints: 5,
      spentPoints: 0,
      progress: 0,
      finishesAt: new Date(),
      completedAt: null,
      blockedReason: null,
    };
    const grant = jest.fn().mockResolvedValue({ granted: true, count: 1 });
    const service = new ResearchService(
      {
        findOne: jest.fn().mockResolvedValueOnce(research),
        find: jest.fn().mockResolvedValue([]),
        save: jest.fn(async (value) => value),
      } as any,
      { getTech: () => tech, getTechTree: () => [tech], isResearchRoot: () => false } as any,
      { sendSystem: jest.fn().mockResolvedValue({}) } as any,
      { emitToUser: jest.fn() } as any,
      undefined,
      { grant } as any,
    );

    await service.processTick(42, 0, new Map([[catalogCommodity(7), 5]]));

    expect(grant).toHaveBeenCalledWith(42, 'RESEARCH_INTERSTELLAR');
  });
});

describe('ResearchService – restart state', () => {
  it('clears a stale blocked reason when research is restarted', async () => {
    const research = {
      userId: 42,
      techId: 10,
      status: 'AVAILABLE',
      queuePosition: null,
      blockedReason: 'NO_RESEARCH_PRODUCTION',
      remainingPoints: 5,
    };
    const repository = {
      find: jest.fn().mockResolvedValue([research]),
      save: jest.fn(async (value) => value),
    };
    const tech = makeTech(10, 5);
    const service = new ResearchService(
      repository as any,
      {
        getTechTree: () => [tech],
        getTech: () => tech,
        isResearchRoot: () => false,
      } as any,
      {} as any,
      {} as any,
    );

    await service.startResearch(42, 10);

    expect(research.blockedReason).toBeNull();
    expect(research.status).toBe('IN_PROGRESS');
  });
});

describe('ResearchService – ship reward completion', () => {
  const rewardTech = {
    ...makeTech(10, 5),
    mappedCommodityId: catalogCommodity(7),
    shipReward: { shipClassKey: 'frigate', moduleSelections: [] },
  } as unknown as TechDef;

  function setup(tech: TechDef, result: any) {
    const research = {
      id: 91,
      userId: 42,
      techId: 10,
      status: 'IN_PROGRESS',
      remainingPoints: 5,
      spentPoints: 0,
      progress: 0,
      finishesAt: new Date(),
      completedAt: null as Date | null,
      blockedReason: null,
    };
    const repository = {
      findOne: jest.fn().mockResolvedValueOnce(research),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(async (value) => value),
    };
    const messaging = { sendSystem: jest.fn().mockResolvedValue({}) };
    const service = new ResearchService(
      repository as any,
      { getTech: () => tech, getTechTree: () => [tech], isResearchRoot: () => false } as any,
      messaging as any,
      { emitToUser: jest.fn() } as any,
    );
    const granter = jest.fn(async () => result);
    service.registerShipRewardGranter(granter);
    return { service, messaging, granter };
  }
  const production = new Map([[catalogCommodity(7), 5]]);

  it('sends one ship folder message after a granted reward', async () => {
    const ctx = setup(rewardTech, {
      outcome: 'granted',
      shipId: 1,
      shipClassName: 'Frigate',
    });
    await ctx.service.processTick(42, 0, production);
    expect(ctx.granter).toHaveBeenCalledWith(42, 10);
    const calls = ctx.messaging.sendSystem.mock.calls.filter(
      (c: any[]) => c[3] === 'SHIP',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe(
      'Als Belohnung für den Abschluss der Forschung wurde dir ein Schiff vom Typ Frigate überstellt',
    );
    expect(calls[0][2]).toBe('research-reward-ship:42:10');
  });

  it.each(['no-mapping', 'no-colony', 'already-granted'])(
    'sends no ship message for outcome %s',
    async (outcome) => {
      const ctx = setup(rewardTech, { outcome });
      await ctx.service.processTick(42, 0, production);
      expect(
        ctx.messaging.sendSystem.mock.calls.filter(
          (c: any[]) => c[3] === 'SHIP',
        ),
      ).toHaveLength(0);
    },
  );

  it('does not call the granter without a reward mapping', async () => {
    const ctx = setup({ ...rewardTech, shipReward: undefined } as TechDef, {
      outcome: 'granted',
      shipClassName: 'X',
    });
    await ctx.service.processTick(42, 0, production);
    expect(ctx.granter).not.toHaveBeenCalled();
  });
});

describe('ResearchService – retiring research', () => {
  type Row = Record<string, any>;
  function setup(rows: Row[]) {
    const store = [...rows];
    const matches = (row: Row, where: Row) =>
      Object.entries(where).every(([key, value]) =>
        value && typeof value === 'object' && '_value' in value
          ? (value._value as unknown[]).includes(row[key])
          : row[key] === value,
      );
    const repository = {
      find: jest.fn(async ({ where }: { where: Row }) =>
        store
          .filter((row) => matches(row, where))
          .sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0)),
      ),
      findOne: jest.fn(
        async ({ where }: { where: Row }) =>
          store.find((row) => matches(row, where)) ?? null,
      ),
      save: jest.fn(async (value) => value),
      remove: jest.fn(async (removed: Row[]) => {
        for (const row of removed) store.splice(store.indexOf(row), 1);
        return removed;
      }),
    };
    const techs = [makeTech(275201, 10), makeTech(20, 8), makeTech(21, 8)];
    const messaging = { sendSystem: jest.fn().mockResolvedValue({}) };
    const service = new ResearchService(
      repository as any,
      { getTech: (id: number) => techs.find((t) => t.id === id) ?? null, isResearchRoot: () => false } as any,
      messaging as any,
      { emitToUser: jest.fn() } as any,
    );
    return { service, store, messaging };
  }
  const active = (over: Row = {}) => ({
    id: 2,
    userId: 1,
    techId: 20,
    status: 'IN_PROGRESS',
    remainingPoints: 8,
    spentPoints: 0,
    progress: 0,
    queuePosition: null,
    ...over,
  });

  it('removes the technology and credits its points to the active research', async () => {
    const yard = {
      id: 1,
      userId: 1,
      techId: 275201,
      status: 'COMPLETED',
      spentPoints: 10,
    };
    const ctx = setup([yard, active()]);
    expect(await ctx.service.retireResearch([275201])).toBe(1);
    expect(ctx.store.map((row) => row.techId)).toEqual([20]);
    expect(ctx.store[0]).toMatchObject({
      status: 'COMPLETED',
      remainingPoints: 0,
    });
    const calls = ctx.messaging.sendSystem.mock.calls;
    expect(calls[calls.length - 1][1]).toContain('8 von 10 Forschungspunkten');
  });

  it('carries leftover points on to the queue and completed rows count their effort', async () => {
    const yard = {
      id: 1,
      userId: 1,
      techId: 275201,
      status: 'COMPLETED',
      spentPoints: 0,
    };
    const queued = active({
      id: 3,
      techId: 21,
      status: 'QUEUED',
      queuePosition: 1,
    });
    const ctx = setup([yard, active(), queued]);
    await ctx.service.retireResearch([275201]);
    expect(ctx.store.find((r) => r.techId === 20)!.status).toBe('COMPLETED');
    expect(ctx.store.find((r) => r.techId === 21)).toMatchObject({
      status: 'IN_PROGRESS',
      remainingPoints: 6,
    });
  });

  it('does nothing when nobody holds the technology', async () => {
    const ctx = setup([active()]);
    expect(await ctx.service.retireResearch([275201])).toBe(0);
    expect(ctx.messaging.sendSystem).not.toHaveBeenCalled();
  });
});

describe('ResearchService – faction tree for admins', () => {
  it('lists start and award-locked techs of the faction, but no hidden or foreign ones', () => {
    const techs = [
      makeTech(1001, 5, [], Faction.REBEL_ALLIANCE),
      makeTech(1003, 5, [], Faction.GALACTIC_EMPIRE),
      { ...makeTech(20, 7), neededAwardKey: 'SCOUT_REBEL' },
      { ...makeTech(21, 7), hidden: true },
      { ...makeTech(22, 7), excludeFromNormalProgression: true },
    ] as TechDef[];
    const service = new ResearchService(
      {} as any,
      { getTechTree: () => techs, isResearchRoot: () => false } as any,
      {} as any,
      {} as any,
    );

    const tree = service.getFactionResearchTree(Faction.REBEL_ALLIANCE);

    expect(tree.map(({ id }) => id)).toEqual([1001, 20]);
    expect(tree[1]).toMatchObject({ status: 'LOCKED', progress: 0, pointsRequired: 7 });
  });
});

describe('ResearchService – exclusive alternatives', () => {
  type Row = { userId: number; techId: number; status: string; queuePosition: number | null; targetTechId?: number | null; remainingPoints?: number | null };
  let rows: Row[];
  const matches = (row: Row, where: Partial<Row>) =>
    Object.entries(where).every(([key, value]) => row[key as keyof Row] === value);
  const repository = {
    find: jest.fn(async ({ where }: { where: Partial<Row> }) =>
      rows.filter((row) => matches(row, where)).sort((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0)),
    ),
    findOne: jest.fn(async ({ where }: { where: Partial<Row> | Partial<Row>[] }) =>
      rows.find((row) => [where].flat().some((w) => matches(row, w))) ?? null,
    ),
    create: jest.fn((value: Row) => value),
    save: jest.fn(async (value: Row | Row[]) => {
      for (const row of [value].flat()) if (!rows.includes(row)) rows.push(row);
      return value;
    }),
  };
  // 10 and 20 exclude each other; 30 lists its exclusion of 40 on one side only, like the rebel Ilum data.
  const techs = [
    makeTech(10, 5, [{ type: 'EXCLUDE', techIds: [20] }]),
    makeTech(20, 5, [{ type: 'EXCLUDE', techIds: [10] }]),
    makeTech(30, 5, [{ type: 'EXCLUDE', techIds: [40] }]),
    makeTech(40, 5),
    makeTech(50, 5, [{ type: 'REQUIRE', techIds: [20] }]),
    makeTech(60, 5),
  ];
  const service = new ResearchService(
    repository as any,
    {
      getTechTree: () => techs,
      getTech: (id: number) => techs.find((tech) => tech.id === id),
      isResearchRoot: () => false,
    } as any,
    {} as any,
    {} as any,
  );
  const row = (techId: number, status: string, queuePosition: number | null = null): Row => ({ userId: 42, techId, status, queuePosition });

  it('refuses to start research whose alternative is already queued', async () => {
    rows = [row(60, 'IN_PROGRESS'), row(10, 'QUEUED', 1)];
    await expect(service.startResearch(42, 20)).rejects.toThrow('Excluded by started research');
  });

  it('refuses research that only the completed alternative lists as excluded', async () => {
    rows = [row(30, 'COMPLETED')];
    await expect(service.startResearch(42, 40)).rejects.toThrow('Excluded by started research');
  });

  it('refuses a target path that runs into the running alternative', async () => {
    rows = [row(10, 'IN_PROGRESS')];
    await expect(service.queueTarget(42, 50)).rejects.toThrow('Excluded by started research');
  });

  it('skips queued research once its alternative is completed', async () => {
    rows = [row(10, 'COMPLETED'), row(60, 'IN_PROGRESS'), row(20, 'QUEUED', 1), row(40, 'QUEUED', 2)];
    await service.cancelResearch(42, 60);
    expect(rows.find((r) => r.techId === 20)).toMatchObject({ status: 'AVAILABLE', queuePosition: null });
    expect(rows.find((r) => r.techId === 40)).toMatchObject({ status: 'IN_PROGRESS', queuePosition: null });
  });

  it('marks the one-sided counterpart as excluded in the tree', async () => {
    rows = [row(40, 'COMPLETED')];
    const state = await service.getResearchTreeState(42, null);
    expect(state.find((tech) => tech.id === 30)?.status).toBe('EXCLUDED');
  });
});
