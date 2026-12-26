export interface SupplyGood {
  commodityId: number;
  /** Smallest amount and the step between the five possible amounts. */
  base: number;
  step: number;
}

/**
 * Goods the front asks for. Amounts follow what a building yields per tick, and most loads fit a corvette
 * (about 100 units); larger ones take a freighter or several trips. Everybody has plenty of Doonium, so it comes in large loads.
 */
export const SUPPLY_GOODS: readonly SupplyGood[] = [
  { commodityId: 800000343, base: 40, step: 10 }, // Kunststoff
  { commodityId: 800000353, base: 100, step: 25 }, // Hypermaterie
  { commodityId: 800000336, base: 30, step: 10 }, // Chemikalien
  { commodityId: 800000284, base: 40, step: 10 }, // Durastahl-Legierung
  { commodityId: 800000363, base: 60, step: 10 }, // Antimaterie
  { commodityId: 800000277, base: 20, step: 5 }, // Phrik
  { commodityId: 800000374, base: 30, step: 10 }, // Plasma
  { commodityId: 800000276, base: 100, step: 25 }, // Doonium
];
const AMOUNTS = 5;

/**
 * What a system needs on a game day (YYYY-MM-DD). The same for everyone, so cancelling cannot reroll it.
 * The last digits of the five front systems differ, so on one day each of them asks for another good.
 */
export function supplyOf(day: string, systemId: number) {
  const number = Date.parse(day) / 86_400_000;
  const { commodityId, base, step } = SUPPLY_GOODS[(number + (systemId % 10)) % SUPPLY_GOODS.length];
  return { commodityId, amount: base + step * ((number + systemId) % AMOUNTS) };
}
