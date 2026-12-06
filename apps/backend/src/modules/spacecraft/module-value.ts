import type { ShipyardModuleStatsDef } from '../game-data/game-data.service';

/** STU `ModuleValueCalculator::calculateModuleValue` for non-sensor modules. */
export function moduleValue(
  shipClassModuleLevel: number,
  stats: Pick<ShipyardModuleStatsDef, 'level' | 'upgradeFactor' | 'downgradeFactor' | 'defaultFactor'>,
  base: number,
): number {
  const factor =
    shipClassModuleLevel > stats.level ? -stats.downgradeFactor
    : shipClassModuleLevel < stats.level ? stats.upgradeFactor
    : stats.defaultFactor;
  return Math.round(base + (base / 100) * factor);
}
