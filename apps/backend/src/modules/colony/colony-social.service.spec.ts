import { ColonySocialService } from './colony-social.service';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogCommodity = (sourceId: number) => catalogIds.commodity.map[String(sourceId)];

function createService() {
  const gameData = {
    getSocialEffects: jest.fn(() => ({
      lifeStandardCommodityId: 800000211,
      fallback: {
        primaryEffectCommodityId: 800000005,
        secondaryEffectCommodityId: 800000241,
      },
      factions: {},
    })),
    getCommodity: jest.fn((id: number) => ({ id, name: `Commodity ${id}` })),
  };
  return new ColonySocialService(gameData as any);
}

describe('ColonySocialService', () => {
  it('requires the social catalog for social production calculations', () => {
    const service = new ColonySocialService({
      getSocialEffects: jest.fn(() => undefined),
    } as any);
    const summary = { productionDelta: new Map() } as any;

    expect(() => service.getLifeStandardProduction(summary)).toThrow(
      'Sozialkatalog fehlt',
    );
    expect(() => service.getPositivePrimaryEffect(summary)).toThrow(
      'Sozialkatalog fehlt',
    );
  });

  it('calculates life standard percentage like STU', () => {
    const service = createService();
    expect(service.getLifeStandardPercent(100, 0)).toBe(0);
    expect(service.getLifeStandardPercent(100, 50)).toBe(50);
    expect(service.getLifeStandardPercent(100, 100)).toBe(100);
    expect(service.getLifeStandardPercent(100, 150)).toBe(100);
  });

  it('calculates negative effect as ceil population / 70', () => {
    const service = createService();
    expect(service.getNegativeEffect(0)).toBe(0);
    expect(service.getNegativeEffect(1)).toBe(1);
    expect(service.getNegativeEffect(70)).toBe(1);
    expect(service.getNegativeEffect(71)).toBe(2);
  });

  it('calculates generated crew from the STU wiki formula', () => {
    const service = createService();
    expect(
      service.calculateGeneratedCrew({
        primaryEffect: 40,
        secondaryEffect: 1,
        negativeEffect: 9,
        workers: 100,
        lifeStandardPercent: 13,
      }),
    ).toBe(10);
    expect(
      service.calculateGeneratedCrew({
        primaryEffect: 100,
        secondaryEffect: 20,
        negativeEffect: 5,
        workers: 50,
        lifeStandardPercent: 100,
      }),
    ).toBe(20);
  });

  it('builds local social summary values from production deltas', () => {
    const service = createService();
    const colony = { population: 100, stats: { workers: 50 } } as any;
    const summary = {
      productionDelta: new Map([
        [catalogCommodity(1001), 100],
        [catalogCommodity(1601), 20],
        [catalogCommodity(1300), 100],
      ]),
      workersUsed: 50,
    } as any;

    const result = service.buildSocialSummary(colony, summary, {
      globalCrewLimit: 20,
      crewOnShips: 2,
      availableCrewOnColony: 4,
      inTraining: 1,
      trainableRemaining: 13,
    });

    expect(result.local.primaryEffect.value).toBe(100);
    expect(result.local.secondaryEffect.value).toBe(20);
    expect(result.local.lifeStandard.percent).toBe(100);
    expect(result.global.globalCrewLimit).toBe(20);
  });

  it('pools life standard, population and workers of an account', () => {
    const service = createService();
    const account = service.poolLifeStandard([
      { absolute: 0, population: 100, workers: 60 },
      { absolute: 50, population: 100, workers: 30 },
    ]);
    expect(account).toEqual({
      absolute: 50,
      population: 200,
      workers: 90,
      percent: 25,
    });
    expect(service.getSatisfiedWorkerCount(account)).toBe(50);
  });

  it('uses the account life standard for the generated crew of a colony', () => {
    const service = createService();
    const colony = { population: 100, stats: { workers: 50 } } as any;
    const summary = {
      productionDelta: new Map([
        [catalogCommodity(1001), 100],
        [catalogCommodity(1601), 20],
        [catalogCommodity(1300), 0],
      ]),
      workersUsed: 50,
    } as any;
    const global = {
      globalCrewLimit: 20,
      crewOnShips: 0,
      availableCrewOnColony: 0,
      inTraining: 0,
      trainableRemaining: 0,
    };
    const account = { absolute: 500, population: 400, workers: 200, percent: 100 };

    const result = service.buildSocialSummary(colony, summary, global, undefined, account);

    expect(result.local.lifeStandard.percent).toBe(0);
    expect(result.local.accountLifeStandard).toEqual(account);
    // min(100, 50 workers) / 5 at 100 % = +10
    expect(result.local.generatedCrew).toBe(20);
    expect(service.calculateLocalCrewLimit(colony, summary, undefined, 100)).toBe(20);
    expect(service.calculateLocalCrewLimit(colony, summary)).toBe(10);
  });

  describe('Elend', () => {
    function createMiseryService(affectsCrew: boolean) {
      const gameData = {
        getSocialEffects: jest.fn(() => ({
          lifeStandardCommodityId: 800000211,
          fallback: {
            primaryEffectCommodityId: 800000005,
            secondaryEffectCommodityId: 800000241,
          },
          factions: {},
          misery: {
            affectsCrew,
            workersPerPoint: 10,
            workerBuildingIds: [21010100, 23010101, 21310100],
            extraPoints: { 21310100: 2 },
            housingPerPoint: 60,
            housingBuildingIds: [12010100, 14010100],
          },
        })),
        getCommodity: jest.fn((id: number) => ({ id, name: `Commodity ${id}` })),
        getBuilding: jest.fn((id: number) => ({
          id,
          bevUse: ({ 23010101: 42, 21010100: 12, 21310100: 18 } as Record<number, number>)[id] ?? 30,
          bevPro: ({ 12010100: 186, 14010100: 30 } as Record<number, number>)[id] ?? 0,
        })),
      };
      return new ColonySocialService(gameData as any);
    }
    const field = (buildingId: number, isActive = true, isBuilding = false) => ({
      buildingId,
      isActive,
      isBuilding,
    });

    it('counts farm workers / 10, upgrade points and dome housing / 60', () => {
      const service = createMiseryService(true);
      const colony = {
        population: 70,
        fields: [
          field(21010100), // 12 workers
          field(23010101), // 42 workers
          field(21310100), // 18 workers, Genetik +2
          field(12010100), // Habitatkuppel 186 -> 4
          field(14010100), // Hauptkuppel 30 -> 1
          field(21010100, false), // inactive
          field(21010100, true, true), // under construction
          field(99999999), // causes no misery
        ],
      } as any;
      expect(service.getMiseryBreakdown(colony)).toEqual({
        workers: 72,
        fromWorkers: 8,
        fromUpgrades: 2,
        fromHousing: 5,
        total: 15,
      });
      expect(service.getTotalNegativeEffect(colony)).toBe(16);
    });

    const colony = {
      population: 70,
      stats: { workers: 100 },
      fields: [field(21010100), field(21010100)], // 24 workers -> Elend 3
    } as any;
    const summary = {
      productionDelta: new Map([
        [catalogCommodity(1001), 100],
        [catalogCommodity(1601), 1],
        [catalogCommodity(1300), 100],
      ]),
      workersUsed: 100,
    } as any;
    const global = {
      globalCrewLimit: 0,
      crewOnShips: 0,
      availableCrewOnColony: 0,
      inTraining: 0,
      trainableRemaining: 0,
    };

    it('is shown but does not lower the crew while switched off', () => {
      const service = createMiseryService(false);
      // N = 1, S = 1 -> P = 100 -> 10 + 100 / 5 = 30
      expect(service.calculateLocalCrewLimit(colony, summary, undefined, 100)).toBe(30);
      expect(service.buildSocialSummary(colony, summary, global).local).toMatchObject({
        populationEffect: 1,
        misery: 3,
        miseryActive: false,
        negativeEffect: 1,
        generatedCrew: 30,
      });
    });

    it('adds to the negative effect of the crew formula once switched on', () => {
      const service = createMiseryService(true);
      // N = 1 + 3 = 4, S = 1 -> P = 100 - 4 * 3 = 88 -> 10 + 88 / 5 = 27.6
      expect(service.calculateLocalCrewLimit(colony, summary, undefined, 100)).toBe(27);
      expect(service.buildSocialSummary(colony, summary, global).local).toMatchObject({
        misery: 3,
        miseryActive: true,
        negativeEffect: 4,
        generatedCrew: 27,
      });
    });
  });
  it('takes the workers from colony_changeable, not from stale colony_stats', () => {
    const service = createService();
    const colony = {
      population: 70,
      stats: { workers: 0 },
      changeable: { workers: 100 },
    } as any;
    const summary = {
      productionDelta: new Map([
        [catalogCommodity(1001), 100],
        [catalogCommodity(1601), 1],
        [catalogCommodity(1300), 100],
      ]),
      workersUsed: 100,
    } as any;
    // N = 1, S = 1 -> P = 100, capped by 100 workers -> 10 + 100 / 5 = 30
    expect(service.calculateLocalCrewLimit(colony, summary, undefined, 100)).toBe(30);
  });
});
