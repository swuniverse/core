import { BadRequestException } from '@nestjs/common';
import {
  adjustColonyEnergy,
  adjustColonyPopulationParts,
  ColonyStatsService,
  deductColonyEnergy,
  getColonyChangeable,
  setColonyMaxPopulation,
  setColonyEnergy,
  setColonyPopulationParts,
} from './colony-stats.service';
import { Colony } from './entities/colony.entity';
import { calculateColonyBalance, NO_BALANCE_MODIFIERS, swuBaseProduction } from './colony-balance';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogCommodity = (sourceId: number) => catalogIds.commodity.map[String(sourceId)] ?? sourceId;

function createColony(): Colony {
  return {
    id: 1,
    energy: 25,
    energyMax: 100,
    population: 7,
    populationMax: 20,
    storageMax: 300,
    stats: {
      colonyId: 1,
      workers: 3,
      workless: 4,
      maxPopulation: 20,
      maxEnergy: 100,
      maxStorage: 300,
    },
  } as Colony;
}

describe('colony state helpers', () => {
  it('sets changeable energy and syncs legacy snapshot', () => {
    const colony = createColony();

    expect(setColonyEnergy(colony, 12)).toBe(12);

    expect(getColonyChangeable(colony).energy).toBe(12);
    expect(colony.energy).toBe(12);
    expect(colony.energyMax).toBe(100);
    expect(colony.population).toBe(7);
    expect(colony.populationMax).toBe(20);
    expect(colony.storageMax).toBe(300);
  });

  it('adjusts energy relative to current changeable state', () => {
    const colony = createColony();

    expect(adjustColonyEnergy(colony, -5)).toBe(20);

    expect(getColonyChangeable(colony).energy).toBe(20);
    expect(colony.energy).toBe(20);
  });

  it('deducts energy or throws without mutating when insufficient', () => {
    const colony = createColony();

    expect(deductColonyEnergy(colony, 10)).toBe(15);
    expect(() => deductColonyEnergy(colony, 20)).toThrow(BadRequestException);
    expect(getColonyChangeable(colony).energy).toBe(15);
    expect(colony.energy).toBe(15);
  });

  it('sets and adjusts population parts while syncing legacy population', () => {
    const colony = createColony();

    expect(setColonyPopulationParts(colony, 5, 6)).toEqual({
      workers: 5,
      workless: 6,
    });
    expect(colony.population).toBe(11);

    expect(adjustColonyPopulationParts(colony, -2, 3)).toEqual({
      workers: 3,
      workless: 9,
    });
    expect(colony.population).toBe(12);
  });

  it('sets max population and syncs legacy population max', () => {
    const colony = createColony();

    expect(setColonyMaxPopulation(colony, 42)).toBe(42);

    expect(getColonyChangeable(colony).maxPopulation).toBe(42);
    expect(colony.populationMax).toBe(42);
  });
});

describe('bonus marker yield', () => {
  const definitions: Record<number, unknown> = {
    1: { epsProc: 10, bevUse: 0, bevPro: 5, lager: 0, bonuses: { storage: 0, energy: 0 }, production: [{ commodityId: 800000001, amount: 4 }, { commodityId: 800000276, amount: -3 }], researchPoints: 0 },
  };
  const catalog = {
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => definitions[id],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: (tile: string) =>
      ({ W: ['wasser_alles'], S: ['standard'], G: ['geothermal'] })[tile] ?? [],
    getCommodity: () => ({ isDeposit: false, isSaveable: true }),
  } as never;
  const summaryFor = (bonusMarker: string | null, terrainTileId = 'W') =>
    calculateColonyBalance(catalog, {
      ...createColony(),
      fields: [{ id: 1, buildingId: 1, isBuilding: false, isActive: true, bonusMarker, terrainTileId }],
    } as unknown as Colony, NO_BALANCE_MODIFIERS);

  it('doubles only the matching positive output', () => {
    const plain = summaryFor(null);
    expect(plain.energyDelta).toBe(10);
    expect(plain.housingBonus).toBe(5);
    expect(plain.productionDelta.get(catalogCommodity(1))).toBe(4);

    expect(summaryFor('ENERGY').energyDelta).toBe(20);
    expect(summaryFor('ATTRACTIVE', 'S').housingBonus).toBe(10);
    const fertile = summaryFor('FERTILE_WATER');
    expect(fertile.productionDelta.get(catalogCommodity(1))).toBe(8);
    expect(fertile.productionDelta.get(catalogCommodity(2))).toBe(-3);
    expect(summaryFor('PHRIK', 'S').productionDelta.get(catalogCommodity(1))).toBe(4);
  });

  it('gives no bonus once the tile no longer fits the marker (landfill under a jellyfish)', () => {
    expect(summaryFor('FERTILE_WATER', 'W').productionDelta.get(catalogCommodity(1))).toBe(8);
    expect(summaryFor('FERTILE_WATER', 'S').productionDelta.get(catalogCommodity(1))).toBe(4);
    expect(summaryFor('ATTRACTIVE', 'W').housingBonus).toBe(5);
    expect(summaryFor('ENERGY', 'S').energyDelta).toBe(10);
  });
});

describe('storage and EPS capacity (STU ColonyCorrector)', () => {
  const building = (lager: number, energy: number, production: unknown[] = []) => ({
    epsProc: 0, bevUse: 0, bevPro: 0, bonuses: { storage: lager, energy }, production, researchPoints: 0,
  });
  const definitions: Record<number, unknown> = {
    1: building(500, 0),
    2: building(0, 200),
    3: building(300, 0, [{ commodityId: 800000239, amount: -1 }]),
    4: building(0, 0, [{ commodityId: 800000239, amount: 19 }]),
  };
  const service = new ColonyStatsService({
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => definitions[id],
    getColonyClass: () => undefined,
    getCommodity: () => ({ isDeposit: false, isSaveable: false }),
  } as never);
  const field = (id: number, buildingId: number, state: { isActive?: boolean; isBuilding?: boolean } = {}) => ({
    id, buildingId, isActive: state.isActive ?? true, isBuilding: state.isBuilding ?? false,
  });
  const capacity = (fields: unknown[], excluded = new Set<number>()) => {
    const summary = service.calculateSummary({ ...createColony(), fields } as unknown as Colony, excluded);
    return { storage: summary.effectiveStorageMax, energy: summary.effectiveState.energy.max };
  };

  it('counts finished buildings whether active or not, but not buildings under construction', () => {
    expect(capacity([field(1, 1, { isActive: false }), field(2, 2, { isActive: false })])).toEqual({ storage: 800, energy: 300 });
    expect(capacity([field(1, 1, { isActive: false, isBuilding: true })])).toEqual({ storage: 300, energy: 100 });
  });

  it('counts underground logistics consumers only with an active logistics producer', () => {
    expect(capacity([field(3, 3, { isActive: false })]).storage).toBe(300);
    expect(capacity([field(3, 3, { isActive: false }), field(4, 4, { isActive: false })]).storage).toBe(300);
    expect(capacity([field(3, 3, { isActive: false }), field(4, 4)]).storage).toBe(600);
  });

  it('leaves out excluded fields (demolition or replacement)', () => {
    expect(capacity([field(1, 1), field(2, 2)], new Set([1]))).toEqual({ storage: 300, energy: 300 });
  });
});

describe('special ores on the onboarding colony', () => {
  const profile = [
    { commodityId: 800000226, planet: 12, moon: 6 },
    { commodityId: 800000230, planet: 3, moon: 1 },
    { commodityId: 800000227, planet: 1, moon: 0 },
  ];
  const catalog = { getSwuLetterResources: () => profile } as never;
  const production = (isStarter: boolean) =>
    swuBaseProduction(catalog, {
        swuZoneSlot: 1,
        isStarter,
        fields: [],
        celestialObject: { classId: 90020, objectType: 'PLANET', name: 'Test' },
      } as unknown as Colony)
      .map((entry) => entry.commodityId)
      .sort();

  it('gives the follow-up colony its special ores', () => {
    expect(production(false)).toEqual([catalogCommodity(1511), catalogCommodity(1512), catalogCommodity(1515)].sort());
  });

  it('keeps only the base ores on the starter colony', () => {
    expect(production(true)).toEqual([catalogCommodity(1511)]);
  });
});
