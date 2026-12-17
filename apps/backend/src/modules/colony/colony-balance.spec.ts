import { getProductionBoostState, PRODUCTION_BOOST_COMMODITY_IDS } from '@swuniverse/shared';
import { BUG_HUNTER_COMMODITY_IDS } from '../awards/bug-hunter-award';
import { catalogDomains, catalogIds } from '../game-data/testing/real-game-data';
import {
  calculateColonyBalance,
  NO_BALANCE_MODIFIERS,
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
    productionBoost: getProductionBoostState(createdAt, now),
    bugHunterBoosts: 0,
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
        { productionBoost: null, bugHunterBoosts: boosts },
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
