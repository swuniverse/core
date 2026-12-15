import type { SpacecraftModule } from './entities/spacecraft-module.entity';
import { BadRequestException } from '@nestjs/common';

// Only profiles backed by currently buildable SWU modules belong here.
export const REACTOR_FUEL_PROFILES = {
  LIGHT_HYPERMATTER: {
    key: 'LIGHT_HYPERMATTER',
    label: 'Leichter Hypermaterie-Reaktor',
    loadUnits: 2,
    capacityMultiplier: 10,
    costs: [{ commodityId: 800000353, amount: 1 }],
  },
  HYPERMATTER: {
    key: 'HYPERMATTER',
    label: 'Hypermaterie-Reaktor',
    // STU's mapped core mechanics, expressed entirely in Star Wars fiction.
    loadUnits: 30,
    capacityMultiplier: 15,
    costs: [
      { commodityId: 800000381, amount: 1 }, // Kyber-Kristalle
      { commodityId: 800000363, amount: 2 }, // Antimaterie
      { commodityId: 800000353, amount: 2 }, // Hypermaterie
    ],
  },
} as const;

export type ReactorFuelProfile =
  (typeof REACTOR_FUEL_PROFILES)[keyof typeof REACTOR_FUEL_PROFILES];

const MODULE_PROFILES: Record<string, keyof typeof REACTOR_FUEL_PROFILES> = {
  'Leichter Hypermaterie-Reaktor': 'LIGHT_HYPERMATTER',
  'Hypermaterie-Reaktor': 'HYPERMATTER',
  'Allianz-Hypermaterie-Reaktor': 'HYPERMATTER',
};

/** Whether a reactor module has a load profile; every buildable reactor name must have one. */
export const hasReactorProfile = (moduleType: string): boolean => moduleType in MODULE_PROFILES;

export function installedReactor(
  modules: SpacecraftModule[] = [],
): SpacecraftModule | undefined {
  const unsupported = modules.find(
    (module) =>
      module.category === 'REACTOR' && !MODULE_PROFILES[module.moduleType],
  );
  if (unsupported)
    throw new BadRequestException(
      `Reaktor-Ladeprofil fehlt für ${unsupported.moduleType}`,
    );
  const reactors = modules.filter(
    (module) => MODULE_PROFILES[module.moduleType],
  );
  if (reactors.length > 1)
    throw new BadRequestException(
      'Nur ein alternatives Reaktormodul darf eingebaut sein',
    );
  return reactors[0];
}

export function reactorFuelProfile(
  modules: SpacecraftModule[] = [],
): ReactorFuelProfile {
  // Installed type determines fuel and recycling even while damaged/offline.
  const reactor = installedReactor(modules);
  if (reactor)
    return REACTOR_FUEL_PROFILES[MODULE_PROFILES[reactor.moduleType]];
  // Existing hulls without a module retain the established built-in profile.
  return REACTOR_FUEL_PROFILES.HYPERMATTER;
}

/** Recover the input mix for whole remaining loads, as on STU disassembly. */
export function recoverableReactorFuel(
  fuel: number,
  modules: SpacecraftModule[],
): Array<{ commodityId: number; amount: number }> {
  const profile = reactorFuelProfile(modules);
  const loads = Math.floor(Math.max(0, fuel ?? 0) / profile.loadUnits);
  return loads > 0
    ? profile.costs.map((cost) => ({
        commodityId: cost.commodityId,
        amount: loads * cost.amount,
      }))
    : [];
}
