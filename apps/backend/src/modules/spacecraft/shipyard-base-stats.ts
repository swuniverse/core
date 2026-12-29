import type { GameDataService } from '../game-data/game-data.service';
import { hasFixedHull } from '../game-data/ship-class-rules';
import type { ShipClassDef } from './entities/ship-class-def.entity';
import { fixedShipCrew } from './ship-crew-required';

/** Both yards expose the same class basis; equipment is calculated separately. */
export function shipyardBaseStats(gameData: GameDataService, shipClass: ShipClassDef) {
  const rump = gameData.getShipyardRumpStats(shipClass.key);
  if (!rump) return null;
  const definition = gameData.getShipClassDefByKey(shipClass.key);
  const formulas = gameData.getCombatFormulas();
  return {
    ...rump,
    baseCrew: shipClass.crewMin,
    baseModuleCrew: definition?.baseModuleCrew ?? 0,
    fixedCrew: fixedShipCrew(gameData, shipClass),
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
