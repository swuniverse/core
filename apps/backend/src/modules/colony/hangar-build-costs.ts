import type { HangarShipDef } from '../game-data/game-data.service';

type CostLine = { commodityId: number; amount: number };
type ModuleLookup = (
  commodityId: number,
) => { outputAmount?: number; costs?: CostLine[] } | undefined;

/** Module commodities start here; everything below is a raw resource. */
const MODULE_COMMODITY_MIN = 10_000;

/** A module's value in raw resources (nested module costs are resolved recursively). */
function addModuleRawCosts(
  totals: Map<number, number>,
  commodityId: number,
  amount: number,
  lookup: ModuleLookup | undefined,
  depth = 0,
): void {
  const item = commodityId >= MODULE_COMMODITY_MIN ? lookup?.(commodityId) : undefined;
  if (!item?.costs?.length || depth > 5) {
    totals.set(commodityId, (totals.get(commodityId) ?? 0) + amount);
    return;
  }
  const output = item.outputAmount && item.outputAmount > 0 ? item.outputAmount : 1;
  for (const cost of item.costs)
    addModuleRawCosts(totals, cost.commodityId, (cost.amount * amount) / output, lookup, depth + 1);
}

/**
 * Raw-resource cost of building `amount` hangar hulls at an airfield. No modules are consumed:
 * a hull without explicit costs costs the converted raw value of its standard modules.
 */
export function hangarBuildCosts(
  hangarDef: Pick<HangarShipDef, 'buildCosts' | 'defaultModuleCommodityIds'>,
  amount: number,
  lookup?: ModuleLookup,
): CostLine[] {
  const totals = new Map<number, number>();
  for (const cost of hangarDef.buildCosts ?? [])
    totals.set(cost.commodityId, (totals.get(cost.commodityId) ?? 0) + cost.amount * amount);
  if (totals.size === 0)
    for (const commodityId of hangarDef.defaultModuleCommodityIds ?? [])
      addModuleRawCosts(totals, commodityId, amount, lookup);
  return Array.from(totals, ([commodityId, required]) => ({ commodityId, amount: Math.ceil(required) }));
}
