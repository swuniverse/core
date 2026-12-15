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
import {
  resetProductionBoostAccounts,
  setProductionBoostAccounts,
} from './production-boost.registry';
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
  const service = new ColonyStatsService({
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => definitions[id],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: (tile: string) =>
      ({ W: ['wasser_alles'], S: ['standard'], G: ['geothermal'] })[tile] ?? [],
    getCommodity: () => ({ isDeposit: false, isSaveable: true }),
  } as never);
  const summaryFor = (bonusMarker: string | null, terrainTileId = 'W') =>
    service.calculateSummary({
      ...createColony(),
      fields: [{ id: 1, buildingId: 1, isBuilding: false, isActive: true, bonusMarker, terrainTileId }],
    } as unknown as Colony);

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

describe('start production boost', () => {
  const definitions: Record<number, unknown> = {
    // Doonium-Schmelze
    10: { epsProc: -5, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000276, amount: 5 }], researchPoints: 0 },
    // Kunststoffwerk
    11: { epsProc: -7, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000336, amount: -3 }, { commodityId: 800000343, amount: 4 }], researchPoints: 0 },
    // Phrik-Mine: consumes a deposit
    12: { epsProc: -5, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000146, amount: 4 }, { commodityId: 800000226, amount: -1 }], researchPoints: 0 },
    // Beskar-Anlage: consumes chain goods, produces something else
    13: { epsProc: -12, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000277, amount: -3 }, { commodityId: 800000284, amount: -4 }, { commodityId: 800000335, amount: 1 }], researchPoints: 0 },
  };
  const service = new ColonyStatsService({
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => definitions[id],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: () => [],
    getCommodity: (id: number) => ({ isDeposit: [1511, 1552].map(catalogCommodity).includes(id), isSaveable: true }),
  } as never);
  const summaryFor = (buildingId: number) =>
    service.calculateSummary({
      ...createColony(),
      userId: 7,
      fields: [{ id: 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S' }],
    } as unknown as Colony);

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-12T12:00:00Z'));
    setProductionBoostAccounts([{ id: 7, createdAt: new Date('2027-01-10T10:00:00Z') }]);
  });
  afterEach(() => {
    resetProductionBoostAccounts();
    jest.useRealTimers();
  });

  it('triples throughput of chain buildings but not energy', () => {
    const smelter = summaryFor(10);
    expect(smelter.productionDelta.get(catalogCommodity(2))).toBe(15);
    expect(smelter.energyDelta).toBe(-5);
    const plastics = summaryFor(11);
    expect(plastics.productionDelta.get(catalogCommodity(3))).toBe(-9);
    expect(plastics.productionDelta.get(catalogCommodity(4))).toBe(12);
    expect(plastics.energyDelta).toBe(-7);
  });

  it('leaves deposits and non-chain consumers alone', () => {
    const mine = summaryFor(12);
    expect(mine.productionDelta.get(catalogCommodity(11))).toBe(12);
    expect(mine.depositDelta.get(catalogCommodity(1511))).toBe(-1);
    const beskar = summaryFor(13);
    expect(beskar.productionDelta.get(catalogCommodity(20))).toBe(-3);
    expect(beskar.productionDelta.get(catalogCommodity(21))).toBe(-4);
  });

  it('rounds magnitudes up late in the taper', () => {
    jest.setSystemTime(new Date('2027-10-20T12:00:00Z')); // day 283: factor 1.1
    expect(summaryFor(10).productionDelta.get(catalogCommodity(2))).toBe(6);
    expect(summaryFor(11).productionDelta.get(catalogCommodity(3))).toBe(-4);
    expect(summaryFor(11).productionDelta.get(catalogCommodity(4))).toBe(5);
  });

  it('keeps balanced chains balanced by rounding once per colony and commodity', () => {
    // Phrik-Raffinerie: 6 Erz -> 3 Phrik; 3 Minen (12 Erz) speisen 2 Raffinerien (12 Erz).
    definitions[14] = { epsProc: -5, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000146, amount: -6 }, { commodityId: 800000277, amount: 3 }], researchPoints: 0 };
    const chain = (day: string) => {
      jest.setSystemTime(new Date(`${day}T12:00:00Z`));
      return service.calculateSummary({
        ...createColony(),
        userId: 7,
        fields: [12, 12, 12, 14, 14].map((buildingId, index) => ({
          id: index + 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S',
        })),
      } as unknown as Colony);
    };
    // Faktor 2,7 (Tag 125): je Gebäude gerundet fehlte 1 Erz (3 × 11 = 33 < 2 × 17 = 34).
    const taper = chain('2027-05-15');
    expect(taper.productionDelta.get(catalogCommodity(11))).toBe(0);
    expect(taper.productionDelta.get(catalogCommodity(20))).toBe(17); // 6 Phrik × 2,7 = 16,2
    // Faktor 1,2 (Tag 275): 15 < 16 bei Rundung je Gebäude.
    expect(chain('2027-10-12').productionDelta.get(catalogCommodity(11))).toBe(0);
  });

  it('scales the chain-good consumption of boost consumers like the Gen-Farm', () => {
    // Chemie-Raffinerie +3; Gen-Farm verbraucht 1 Chemikalie und erzeugt 112 Grundversorgung.
    definitions[15] = { epsProc: -5, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000336, amount: 3 }], researchPoints: 0 };
    definitions[16] = { epsProc: -6, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000336, amount: -1 }, { commodityId: 800000211, amount: 112 }], researchPoints: 0, productionBoostConsumer: true };
    jest.setSystemTime(new Date('2027-05-25T12:00:00Z')); // Tag 135: Faktor 2,6
    const summary = service.calculateSummary({
      ...createColony(),
      userId: 7,
      fields: [15, 16, 16, 16].map((buildingId, index) => ({
        id: index + 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S',
      })),
    } as unknown as Colony);
    // 1 Raffinerie versorgt 3 Gen-Farmen bei jedem Faktor: aufgerundet(3 × 2,6) = 8 auf beiden Seiten.
    expect(summary.productionDelta.get(catalogCommodity(3))).toBe(0);
    // Die Grundversorgung selbst wird nicht geboostet.
    expect(summary.productionDelta.get(catalogCommodity(1300))).toBe(336);
  });

  it('does nothing once the boost has ended or without loaded accounts', () => {
    jest.setSystemTime(new Date('2027-10-27T12:00:00Z'));
    expect(summaryFor(10).productionDelta.get(catalogCommodity(2))).toBe(5);
    resetProductionBoostAccounts();
    jest.setSystemTime(new Date('2027-01-12T12:00:00Z'));
    expect(summaryFor(10).productionDelta.get(catalogCommodity(2))).toBe(5);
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
  const service = new ColonyStatsService({
    getSwuLetterResources: () => profile,
  } as never);
  const production = (isStarter: boolean) =>
    (service as unknown as { getSwuBaseProduction(c: Colony): Array<{ commodityId: number; amount: number }> })
      .getSwuBaseProduction({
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
