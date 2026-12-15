import type { HangarShipDef } from '../game-data/game-data.service';

export function hangarBuildCosts(hangar: Pick<HangarShipDef, 'buildCosts'>, amount: number) {
  return hangar.buildCosts.map(cost => ({ commodityId: cost.commodityId, amount: cost.amount * amount }));
}
