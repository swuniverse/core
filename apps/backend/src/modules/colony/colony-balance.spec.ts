import { getProductionBoostState, PRODUCTION_BOOST_COMMODITY_IDS } from '@swuniverse/shared';
import { BUG_HUNTER_COMMODITY_IDS } from '../awards/bug-hunter-award';
import { catalogDomains, catalogIds } from '../game-data/testing/real-game-data';
import {
  calculateColonyBalance,
  NO_BALANCE_MODIFIERS,
  accountLifeStandard,
  calculateFieldYield,
  simulateColonyTick,
  type ColonyBalanceModifiers,
} from './colony-balance';
import { Colony } from './entities/colony.entity';

const catalogCommodity = (sourceId: number) => catalogIds.commodity.map[String(sourceId)] ?? sourceId;

function createColony(): Colony {
  return {
    id: 1,
    energy: 25,
    energyMax: 100,
    population: 7,
    populationMax: 20,
    storageMax: 300,
    stats: { colonyId: 1, workers: 3, workless: 4, maxPopulation: 20, maxEnergy: 100, maxStorage: 300 },
  } as Colony;
}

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
  const catalog = {
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => definitions[id],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: () => [],
    getCommodity: (id: number) => ({ isDeposit: [1511, 1552].map(catalogCommodity).includes(id), isSaveable: true }),
  } as never;
  const createdAt = new Date('2027-01-10T10:00:00Z');
  let now = new Date('2027-01-12T12:00:00Z');
  const modifiers = (): ColonyBalanceModifiers => ({
    ...NO_BALANCE_MODIFIERS,
    productionBoost: getProductionBoostState(createdAt, now),
  });
  const balance = (buildingIds: number[], mods: ColonyBalanceModifiers = modifiers()) =>
    calculateColonyBalance(
      catalog,
      {
        ...createColony(),
        userId: 7,
        fields: buildingIds.map((buildingId, index) => ({
          id: index + 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S',
        })),
      } as unknown as Colony,
      mods,
    );
  const summaryFor = (buildingId: number) => balance([buildingId]);
  const at = (day: string) => {
    now = new Date(`${day}T12:00:00Z`);
  };

  beforeEach(() => at('2027-01-12'));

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
    at('2027-10-20'); // day 283: factor 1.1
    expect(summaryFor(10).productionDelta.get(catalogCommodity(2))).toBe(6);
    expect(summaryFor(11).productionDelta.get(catalogCommodity(3))).toBe(-4);
    expect(summaryFor(11).productionDelta.get(catalogCommodity(4))).toBe(5);
  });

  it('keeps balanced chains balanced by rounding once per colony and commodity', () => {
    // Phrik-Raffinerie: 6 Erz -> 3 Phrik; 3 Minen (12 Erz) speisen 2 Raffinerien (12 Erz).
    definitions[14] = { epsProc: -5, bevUse: 0, bevPro: 0, lager: 0, bonuses: {}, production: [{ commodityId: 800000146, amount: -6 }, { commodityId: 800000277, amount: 3 }], researchPoints: 0 };
    const chain = (day: string) => {
      at(day);
      return balance([12, 12, 12, 14, 14]);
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
    at('2027-05-25'); // Tag 135: Faktor 2,6
    const summary = balance([15, 16, 16, 16]);
    // 1 Raffinerie versorgt 3 Gen-Farmen bei jedem Faktor: aufgerundet(3 × 2,6) = 8 auf beiden Seiten.
    expect(summary.productionDelta.get(catalogCommodity(3))).toBe(0);
    // Die Grundversorgung selbst wird nicht geboostet.
    expect(summary.productionDelta.get(catalogCommodity(1300))).toBe(336);
  });

  it('does nothing once the boost has ended or without modifiers', () => {
    at('2027-10-27');
    expect(summaryFor(10).productionDelta.get(catalogCommodity(2))).toBe(5);
    at('2027-01-12');
    expect(balance([10], NO_BALANCE_MODIFIERS).productionDelta.get(catalogCommodity(2))).toBe(5);
  });

  describe('Kammerjäger', () => {
    const withBugHunter = (boosts: number, roll?: () => number) =>
      calculateColonyBalance(
        catalog,
        { ...createColony(), fields: [10, 11, 13].map((buildingId, index) => ({
          id: index + 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S',
        })) } as unknown as Colony,
        { ...NO_BALANCE_MODIFIERS, bugHunterBoosts: boosts },
        { roll },
      ).productionDelta;

    it.each([
      // boosts, roll, Doonium (5), Kunststoff (4)
      [0, undefined, 5, 4],
      [1, undefined, 5, 4], // 5 % von 5 = 0,25: Anzeige rundet ab
      [1, () => 0, 6, 5], // Nachkommaanteil ausgezahlt
      [4, undefined, 6, 4], // 20 %: 1 ganzer Bonus auf Doonium, 0,8 auf Kunststoff
    ])('%i Boosts, Zufall %p → Doonium %i, Kunststoff %i', (boosts, roll, doonium, plastic) => {
      const delta = withBugHunter(boosts, roll);
      expect(delta.get(catalogCommodity(2))).toBe(doonium);
      expect(delta.get(catalogCommodity(4))).toBe(plastic);
    });

    it('lässt Verbrauch und andere Waren unberührt', () => {
      const delta = withBugHunter(3, () => 0);
      expect(delta.get(catalogCommodity(3))).toBe(-3); // Chemikalien-Verbrauch
      expect(delta.get(catalogCommodity(20))).toBe(-3); // Phrik-Verbrauch der Beskar-Anlage
      expect(delta.get(catalogCommodity(21))).toBe(-4); // Durastahl-Verbrauch: kein Bonus auf Negatives
    });
  });
});
/**
 * Der Zuschnitt Kapazität/Koloniebilanz trägt nur, solange Boosts ausschließlich lagerbare Waren treffen:
 * Leser von Effektwaren (Grundversorgung, Hoffnung, Logistik) rechnen ohne Account-Modifier.
 */
describe('Katalog-Invariante der Koloniebilanz', () => {
  const commodities = new Map(
    (catalogDomains.commodities.commodities as Array<{ id: number; isSaveable: boolean }>).map((c) => [c.id, c]),
  );
  const buildings = catalogDomains.buildings.buildings as Array<{
    id: number;
    productionBoostConsumer?: boolean;
    production: Array<{ commodityId: number; amount: number }>;
  }>;

  it('boostet nur lagerbare Waren', () => {
    for (const id of [...PRODUCTION_BOOST_COMMODITY_IDS, ...BUG_HUNTER_COMMODITY_IDS]) {
      expect({ id, saveable: commodities.get(id)?.isSaveable }).toEqual({ id, saveable: true });
    }
  });

  it('kein geboostetes Gebäude erzeugt Effektwaren', () => {
    const offenders = buildings
      .filter((b) => b.production.some((p) => p.amount > 0 && PRODUCTION_BOOST_COMMODITY_IDS.has(p.commodityId)))
      .filter((b) => b.production.some((p) => p.amount > 0 && commodities.get(p.commodityId)?.isSaveable === false))
      .map((b) => b.id);
    expect(offenders).toEqual([]);
  });
});

describe('simulateColonyTick', () => {
  const DOONIUM = 1;
  const FOOD = 2;
  const ORE = 3; // Vorkommen
  const B = { DOONIUM_SMELTER: 10, FARM: 11, EMPLOYER: 12, ENERGY: 13, MINE: 14, WAREHOUSE: 15 };
  const building = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
    id, name, epsProc: 0, bevUse: 0, bevPro: 0, researchPoints: 0, bonuses: { storage: 0 }, production: [], ...extra,
  });
  const buildings: Record<number, unknown> = {
    [B.DOONIUM_SMELTER]: building(B.DOONIUM_SMELTER, 'Schmelze', { production: [{ commodityId: DOONIUM, amount: 10 }] }),
    [B.FARM]: building(B.FARM, 'Farm', { epsProc: -1, production: [{ commodityId: FOOD, amount: -2 }] }),
    [B.EMPLOYER]: building(B.EMPLOYER, 'Arbeitgeber', { bevUse: 5 }),
    [B.ENERGY]: building(B.ENERGY, 'Verbraucher', { epsProc: -1 }),
    [B.MINE]: building(B.MINE, 'Mine', { production: [{ commodityId: ORE, amount: -3 }] }),
    16: building(16, 'Mehrfachverbraucher', { production: [{ commodityId: DOONIUM, amount: -1 }, { commodityId: FOOD, amount: -1 }] }),
    17: building(17, 'Erzeuger', { production: [{ commodityId: FOOD, amount: 1 }] }),
    18: building(18, 'Verbraucher B', { production: [{ commodityId: FOOD, amount: -1 }] }),
    [B.WAREHOUSE]: building(B.WAREHOUSE, 'Lager', { bonuses: { storage: 100 }, production: [{ commodityId: FOOD, amount: -1 }] }),
  };
  const catalog = {
    getBuildingFunctions: () => [],
    getBuilding: (id: number) => buildings[id],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: () => [],
    getCommodity: (id: number) => ({ id, name: `Ware ${id}`, sort: id, isDeposit: id === ORE, isSaveable: id !== ORE }),
  } as never;

  const simulate = (
    buildingIds: number[],
    { storage = {}, deposits = {}, energy = 10, housing = 20, workers = 0, storageMax = 100, bugHunter = 0 }:
      { storage?: Record<number, number>; deposits?: Record<number, number>; energy?: number; housing?: number;
        workers?: number; storageMax?: number; bugHunter?: number } = {},
  ) => {
    const colony = {
      id: 1, energy, energyMax: 100, population: 20, populationMax: housing, storageMax,
      stats: { colonyId: 1, workers, workless: 20 - workers, maxPopulation: housing, maxEnergy: 100, maxStorage: storageMax },
      fields: buildingIds.map((buildingId, index) => ({
        id: index + 1, fieldIndex: index + 1, buildingId, isBuilding: false, isActive: true, bonusMarker: null, terrainTileId: 'S',
      })),
    } as unknown as Colony;
    const entries = (record: Record<number, number>) => new Map(Object.entries(record).map(([k, v]) => [Number(k), v]));
    const result = simulateColonyTick(
      catalog, colony, { ...NO_BALANCE_MODIFIERS, bugHunterBoosts: bugHunter },
      { storage: entries(storage), depositsLeft: entries(deposits) },
    );
    return { ...result, colony, removed: result.deactivations.map((d) => `${d.buildingName}:${d.reason}`) };
  };

  it.each([
    // Lager 95/100, +10 Doonium, 1 Kammerjäger (10,5 → 10 ohne Zufall): gebucht +5, Lager voll.
    ['Lager voll', { storage: { [DOONIUM]: 95 }, bugHunter: 1 }, [B.DOONIUM_SMELTER], [[DOONIUM, 5]], DOONIUM, 100],
    ['Lager frei', { storage: { [DOONIUM]: 10 } }, [B.DOONIUM_SMELTER], [[DOONIUM, 10]], undefined, 20],
  ] as const)('%s', (_name, options, ids, booked, storageFull, storageUsed) => {
    const result = simulate([...ids], options);
    expect([...result.booked]).toEqual(booked);
    expect(result.storageFull).toBe(storageFull);
    expect(result.storageUsed).toBe(storageUsed);
  });

  it.each([
    ['Farm ohne Input wird zuerst abgeschaltet', [B.ENERGY, B.FARM], { energy: 1 }, ['Farm:kein Ware 2']],
    ['Ware vor Wohnraum vor Energie', [B.ENERGY, B.EMPLOYER, B.FARM], { energy: 0, housing: 0, workers: 5 },
      ['Farm:kein Ware 2', 'Arbeitgeber:Wohnraum', 'Verbraucher:Energie']],
    ['erschöpftes Vorkommen ist Mangel', [B.MINE], { deposits: { [ORE]: 2 } }, ['Mine:kein Ware 3']],
    ['fehlendes Vorkommen ist Mangel', [B.MINE], {}, ['Mine:kein Ware 3']],
    ['Vorkommen deckt den Bedarf', [B.MINE], { deposits: { [ORE]: 3 } }, []],
    ['rechnet nach jeder Abschaltung neu (Mehrfachverbraucher)', [16, 18, 17], {}, ['Mehrfachverbraucher:kein Ware 1']],
    ['je Ware eine Abschaltung pro Runde, dann Energie, dann wiederholen', [18, 18, B.ENERGY], { energy: 0 },
      ['Verbraucher B:kein Ware 2', 'Verbraucher:Energie', 'Verbraucher B:kein Ware 2']],
    ['Lager deckt den Verbrauch', [B.FARM], { storage: { [FOOD]: 2 } }, []],
  ] as const)('%s', (_name, ids, options, removed) => {
    expect(simulate([...ids], options).removed).toEqual(removed);
  });

  it('verbraucht Vorkommen und bucht Verbrauch', () => {
    const result = simulate([B.MINE, B.FARM], { deposits: { [ORE]: 10 }, storage: { [FOOD]: 5 } });
    expect(result.depositsLeft.get(ORE)).toBe(7);
    expect(result.booked.get(FOOD)).toBe(-2);
    expect(result.energy).toBe(9);
  });

  it('abgeschaltetes Gebäude behält seinen Lagerbonus', () => {
    const result = simulate([B.WAREHOUSE, B.DOONIUM_SMELTER], { storage: { [DOONIUM]: 95 } });
    expect(result.removed).toEqual(['Lager:kein Ware 2']);
    expect(result.booked.get(DOONIUM)).toBe(10);
    expect(result.storageFull).toBeUndefined();
  });

  it('gibt Arbeiter und Wohnraum abgeschalteter Gebäude frei, ohne die Kolonie zu ändern', () => {
    const result = simulate([B.EMPLOYER, B.EMPLOYER], { housing: 5, workers: 10 });
    expect(result.removed).toEqual(['Arbeitgeber:Wohnraum']);
    expect(result.colony.fields.every((field) => field.isActive)).toBe(true);
    expect(result.colony.stats).toMatchObject({ workers: 10, maxPopulation: 5 });
  });

  it('schaltet ab, bis die Energie reicht, auch über 100 Gebäude', () => {
    expect(simulate(Array(105).fill(B.ENERGY), { energy: 0 }).deactivations).toHaveLength(105);
  });
});

describe('Wachstum und Lebensstandard', () => {
  const LIFE = 900;
  const catalog = {
    getBuildingFunctions: () => [],
    getBuilding: (id: number) =>
      ({ 1: { id: 1, epsProc: 0, bevUse: 0, bevPro: 0, researchPoints: 0, bonuses: { storage: 0 }, production: [{ commodityId: LIFE, amount: 30 }] } })[id],
    getColonyClass: () => ({ bevGrowthRate: 100, baseProduction: [] }),
    getCategoriesForTerrainTile: () => [],
    getCommodity: (id: number) => ({ id, isSaveable: id !== LIFE }),
    getSocialEffects: () => ({ lifeStandardCommodityId: LIFE }),
  } as never;
  const colony = (
    stats: Partial<{ workers: number; workless: number; maxPopulation: number; populationLimit: number; immigrationEnabled: boolean }>,
    extra: Partial<Colony> = {},
  ) =>
    ({
      id: 1, colonyClassId: 1, population: 999, energy: 0, energyMax: 0, storageMax: 0, fields: [],
      stats: { workers: 0, workless: 0, maxPopulation: 0, populationLimit: 0, immigrationEnabled: true, ...stats },
      ...extra,
    }) as unknown as Colony;
  const growth = (c: Colony, percent: number) =>
    calculateColonyBalance(catalog, c, { ...NO_BALANCE_MODIFIERS, lifeStandard: { absolute: 0, population: 0, workers: 0, percent } }).growth;

  it.each([
    // workers, workless, Wohnraum, Limit, Einwanderung an, Lebensstandard %, Erwartung
    ['STU-Beispiel', 24, 60, 168, 0, true, 100, 57],
    // 84 / 3 / 100 × 100 × 50 / 50 ist im Gleitkomma 28,000…004; ceil → 29, wie STU in PHP.
    ['halber Lebensstandard', 24, 60, 168, 0, true, 50, 29],
    ['ohne Lebensstandard', 24, 60, 168, 0, true, 0, 0],
    ['Wohnraum voll', 450, 180, 630, 0, true, 100, 0],
    ['überbelegt', 20, 132, 100, 0, true, 100, 0],
    ['Einwanderung aus', 24, 60, 168, 0, false, 100, 0],
    ['Bevölkerungslimit', 24, 60, 168, 100, true, 100, 16],
  ] as const)('%s', (_name, workers, workless, maxPopulation, populationLimit, immigrationEnabled, percent, expected) => {
    expect(growth(colony({ workers, workless, maxPopulation, populationLimit, immigrationEnabled }), percent)).toBe(expected);
  });

  it('rechnet mit Arbeitern + Arbeitslosen, nicht mit colony.population', () => {
    const c = colony({ workers: 24, workless: 60, maxPopulation: 168 }, { population: 10 } as Partial<Colony>);
    expect(growth(c, 100)).toBe(57);
  });

  it('zählt Effektwaren nicht ins Lager-Delta', () => {
    const producer = { ...colony({ workers: 20, workless: 0 }), fields: [{ id: 1, buildingId: 1, isActive: true, isBuilding: false }] } as unknown as Colony;
    const { effectiveState } = calculateColonyBalance(catalog, producer, NO_BALANCE_MODIFIERS);
    expect(effectiveState.production.effects).toEqual([{ commodityId: LIFE, amount: 30 }]);
    expect(effectiveState.storage.delta).toBe(0);
  });

  it('poolt Grundversorgung über aktive Kolonien des Accounts', () => {
    const producer = { ...colony({ workers: 20, workless: 0 }), id: 1, fields: [{ id: 1, buildingId: 1, isActive: true, isBuilding: false }] } as unknown as Colony;
    const hungry = { ...colony({ workers: 20, workless: 0 }), id: 2 } as unknown as Colony;
    const abandoned = { ...colony({ workers: 100, workless: 0 }), id: 3, isAbandoned: true } as unknown as Colony;
    expect(accountLifeStandard(catalog, [producer, hungry, abandoned])).toEqual({
      absolute: 30, population: 40, workers: 40, percent: 75,
    });
  });
});

describe('Feldertrag', () => {
  const DOONIUM = 800000276;
  const ORE = 77;
  const buildings: Record<number, unknown> = {
    // Kettengebäude mit Vorkommensverbrauch
    10: { id: 10, epsProc: -5, bevPro: 0, production: [{ commodityId: DOONIUM, amount: 5 }, { commodityId: ORE, amount: -2 }] },
    // Wohngebäude mit Energie
    11: { id: 11, epsProc: 4, bevPro: 10, production: [] },
  };
  const catalog = {
    getBuilding: (id: number) => buildings[id],
    getCategoriesForTerrainTile: () => ['bergbau'],
    getCommodity: (id: number) => ({ id, isDeposit: id === ORE }),
  } as never;
  const boost = { ...NO_BALANCE_MODIFIERS, productionBoost: { factor: 3 } as never, bugHunterBoosts: 1 };

  it('teilt Basis, Marker, Start-Boost und Kammerjäger auf; Vorkommen bleiben ungeboostet', () => {
    const result = calculateFieldYield(catalog, { solarOutputTJ: null }, { bonusMarker: 'PHRIK', terrainTileId: 'B640' }, 10, boost);
    expect(result?.production).toEqual([
      // 5 × 2 (Marker) = 10, × 3 = 30, +5 % = 31,5 → 31
      { commodityId: DOONIUM, base: 5, marker: 5, boost: 20, bugHunter: 1 },
      { commodityId: ORE, base: -2, marker: 0, boost: 0, bugHunter: 0 },
    ]);
    expect(result?.energy).toEqual({ base: -5, marker: 0 });
  });

  it('ohne Modifier und Marker nur der Katalogwert', () => {
    const result = calculateFieldYield(catalog, { solarOutputTJ: null }, { bonusMarker: null, terrainTileId: null }, 11, NO_BALANCE_MODIFIERS);
    expect(result).toEqual({ energy: { base: 4, marker: 0 }, housing: { base: 10, marker: 0 }, production: [] });
  });

  it('kennt kein unbekanntes Gebäude', () => {
    expect(calculateFieldYield(catalog, { solarOutputTJ: null }, { bonusMarker: null, terrainTileId: null }, 99, NO_BALANCE_MODIFIERS)).toBeNull();
  });
});
