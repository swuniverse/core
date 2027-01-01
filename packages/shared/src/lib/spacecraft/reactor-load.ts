/** What the reactor of a ship delivers, in percent. A fit above it cannot be built. */
export const REACTOR_LIMIT = 100;

/** Points per module level above or below the size of the ship. */
const LOAD_PER_LEVEL = 3;

export interface ReactorLoadModule {
  shipyardType?: string | null;
  moduleLevel?: number | null;
  /** Load in percent at the standard level; modules without one need nothing from the reactor. */
  reactorLoad?: number | null;
}

/**
 * Load of one module in percent of the reactor output. The standard level is the size of the ship; a module above it
 * needs more, one below it less. A better droid manages the energy better and needs less. Special modules have one level.
 */
export function moduleReactorLoad(module: ReactorLoadModule, sizeClass: number | null | undefined): number {
  const base = module.reactorLoad ?? 0;
  if (base <= 0 || module.shipyardType === 'SPECIAL') return Math.max(0, base);
  const standardLevel = Math.max(1, sizeClass ?? 1);
  const levels = (module.moduleLevel ?? standardLevel) - standardLevel;
  return Math.max(0, base + LOAD_PER_LEVEL * (module.shipyardType === 'COMPUTER' ? -levels : levels));
}

export const shipReactorLoad = (modules: ReactorLoadModule[], sizeClass: number | null | undefined): number =>
  modules.reduce((sum, module) => sum + moduleReactorLoad(module, sizeClass), 0);
