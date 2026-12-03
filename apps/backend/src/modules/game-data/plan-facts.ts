/** A module of a buildplan with the figures its definition carries. */
export interface PlanFactsModule {
  /** Slot type of the module: ENERGY_WEAPON, TORPEDO_BANK, SENSORS, ... */
  shipyardType?: string | null;
  level: number;
  /** `secret.baseDamage` of a weapon module. */
  baseDamage?: number;
  /** `public.baseSensorRange` of a sensor module. */
  baseSensorRange?: number;
  /** `secret.projectileDamageMultiplier` of a torpedo launcher. */
  torpedoFactor?: number;
}

/** What the ship's long range sensors reach: its best sensor module (a worse module is a worse ship); 3 without one. */
export function plannedSensorRange(modules: PlanFactsModule[]): number {
  const ranges = modules
    .filter((module) => module.shipyardType === 'SENSORS')
    .map((module) => (module.baseSensorRange ?? 2) + module.level - 1);
  return ranges.length ? Math.max(...ranges) : 3;
}

/**
 * Damage of one volley of the energy weapons, as the combat computes a shot without variance and critical hit:
 * base damage, level scaling and the damage factor of the ship category. Torpedoes depend on the torpedo that is
 * loaded and are not part of it.
 */
export function plannedWeaponDamage(
  modules: PlanFactsModule[],
  formulas: { levelScaling: number; categoryDamage: number; baseMultiplier: number },
): number {
  return Math.round(
    modules
      .filter((module) => module.shipyardType === 'ENERGY_WEAPON')
      .reduce(
        (sum, module) =>
          sum + Math.round((module.baseDamage ?? 10) * (1 + (module.level - 1) * formulas.levelScaling) * formulas.categoryDamage * formulas.baseMultiplier),
        0,
      ),
  );
}

/** The best torpedo a ship of this category can load: its level and the damage it does before variance and critical hit. */
export function plannedTorpedo(
  modules: PlanFactsModule[],
  category: string,
  types: Array<{ level: number; baseDamage: number; compatibleShipCategories?: string[] }>,
): { level: number; damage: number } | null {
  if (!modules.some((module) => module.shipyardType === 'TORPEDO_BANK')) return null;
  const best = types
    .filter((type) => type.compatibleShipCategories?.includes(category))
    .reduce<{ level: number; baseDamage: number } | null>((top, type) => (!top || type.level > top.level ? type : top), null);
  const factor = Math.max(1, ...modules.map((module) => module.torpedoFactor ?? 1));
  return best ? { level: best.level, damage: Math.round(best.baseDamage * factor) } : null;
}
