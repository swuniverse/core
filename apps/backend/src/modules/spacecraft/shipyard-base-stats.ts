import type { GameDataService } from '../game-data/game-data.service';
import { hasFixedHull } from '../game-data/ship-class-rules';
import type { ShipClassDef } from './entities/ship-class-def.entity';
import { reactorLimit } from './ship-reactor-load';

/** Both yards expose the same class basis; equipment is calculated separately. */
export function shipyardBaseStats(gameData: GameDataService, shipClass: ShipClassDef) {
  const rump = gameData.getShipyardRumpStats(shipClass.key);
  if (!rump) return null;
  const formulas = gameData.getCombatFormulas();
  return {
    ...rump,
    baseCrew: shipClass.crewMin,
    reactorLimit: reactorLimit(shipClass),
    baseHull: shipClass.hullBase,
    baseShield: shipClass.shieldBase,
    baseEps: shipClass.epsBase,
    baseReactor: shipClass.reactorBase,
    baseSensorRange: shipClass.sensorRangeBase,
    baseWarpdrive: shipClass.warpdriveBase,
    baseEvadeChance: shipClass.evadeBase,
    baseDamage: 0,
    damageFactor: (formulas.ship_class_modifiers[shipClass.category]?.damage ?? 1) * formulas.damage.base_multiplier,
    standardLevel: shipClass.sizeClass,
    /** The hull of these classes never grows with armour. */
    fixedHull: hasFixedHull(shipClass.buildMode),
  };
}

/**
 * Raw goods a hull costs besides its modules. Fighter hulls list their standard modules as costs; the player pays the
 * chosen modules instead, not these on top.
 */
export function hullMaterialCosts(gameData: GameDataService, shipClassKey: string) {
  return (gameData.getShipClassDefByKey(shipClassKey)?.buildCosts ?? []).filter(
    (cost) => cost.amount > 0 && !gameData.getFabricationItemByOutputCommodity(cost.commodityId)?.moduleType,
  );
}
