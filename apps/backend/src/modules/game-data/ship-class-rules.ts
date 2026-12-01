/**
 * Ship class model: every class is described by four axes (build mode, size, type, role); the
 * rules below derive everything else from them, so a value is defined in exactly one place.
 *
 * - Build mode: HULL (fixed modules and fixed hull), MODULE (designed freely), DROID, WRECK.
 *   Droids and wrecks cannot be built by players.
 * - Size 0..6: yard, special slots and base stats. Size 0 uses the stats of size 1 but is built in the airfield.
 * - Type (`category`) and role (`role`): slot layout and weapon profile.
 */
export const BUILD_MODES = ['HULL', 'MODULE', 'DROID', 'WRECK'] as const;
export type ShipBuildMode = (typeof BUILD_MODES)[number];

export const MIN_SIZE_CLASS = 0;
export const MAX_SIZE_CLASS = 6;

/** Building function that builds a size, or null when players cannot build it (size 6 is NPC only). */
export const YARD_FUNCTION_BY_SIZE: Readonly<Record<number, number | null>> = {
  0: 4, // airfield / spaceport hangar
  1: 5, // fighter yard
  2: 6, // corvette yard
  3: 7, // frigate yard
  4: 21, // destroyer yard
  5: 8, // cruiser yard
  6: null,
};

/** Crew of a standard crewed ship per size; a fleet holds at most CREW_PER_FLEET of them. */
export const REFERENCE_CREW_BY_SIZE: Readonly<Record<number, number>> = {
  0: 1,
  1: 1,
  2: 6,
  3: 12,
  4: 25,
  5: 60,
  6: 100,
};

export interface ShipClassRuleInput {
  key: string;
  category: string;
  role: string;
  buildMode?: string | null;
  sizeClass?: number | null;
  starterAllowed?: boolean;
}

/** Stations are placed by workbees and do not take part in the size model. */
export const isStationClass = (def: Pick<ShipClassRuleInput, 'category'>): boolean => def.category === 'STATION';

/** Fixed modules and a fixed hull value: the hull never grows with installed modules. */
export const hasFixedHull = (buildMode: string | null | undefined): boolean => buildMode === 'HULL';

/** Only hull and module classes are built by players. */
export const isPlayerBuildable = (buildMode: string | null | undefined): boolean =>
  buildMode === 'HULL' || buildMode === 'MODULE';

/** Size 0 flies with the stats of size 1. */
export const statsSize = (sizeClass: number): number => Math.max(1, sizeClass);

/** One special slot per size step, one more on scouts. */
export const specialSlotCount = (sizeClass: number, role: string): number => sizeClass + (role === 'SCOUT' ? 1 : 0);

/**
 * Fleet points: crew requirement of crewed ships; droid ships count the crew they would need
 * as a crewed ship of their size (at least 1) so a fleet of droids is limited like any other.
 */
export function fleetPoints(ship: { buildMode?: string | null; crewRequired: number }, sizeClass: number): number {
  if (ship.buildMode !== 'DROID') return Math.max(0, ship.crewRequired);
  return Math.max(1, REFERENCE_CREW_BY_SIZE[sizeClass] ?? 1);
}

/** Torpedo hulls carry the multi launcher (heavy torpedo launcher) in their standard fit. */
export const MULTI_TORPEDO_MODULE = 'Mehrfach-Torpedorampe';

type WeaponWeight = 'LIGHT' | 'HEAVY';

/** Blasters by module type: the "Schwerer ..." turbolasers are heavy, the light ones are not. */
const BLASTER_TYPES: ReadonlySet<string> = new Set(['Leichter Turbolaser', 'Schwerer Turbolaser']);
/** Torpedo launchers by module type: the multi launcher is heavy, the proton and Imperial launchers are light. */
const LAUNCHER_TYPES: ReadonlySet<string> = new Set(['Protonentorpedo-Werfer', 'Imperiale Torpedorampe', MULTI_TORPEDO_MODULE]);

/** Weapon profile of a role: PULSE heavy blasters, TORPEDO heavy launchers, STANDARD light everything. */
const ROLE_WEAPONS: Readonly<Record<string, { blaster: WeaponWeight; launcher: WeaponWeight }>> = {
  PULSE: { blaster: 'HEAVY', launcher: 'LIGHT' },
  TORPEDO: { blaster: 'LIGHT', launcher: 'HEAVY' },
  STANDARD: { blaster: 'LIGHT', launcher: 'LIGHT' },
};

/**
 * Whether a module may be fitted to a hull of this role. Roles with a weapon profile take exactly its
 * blasters and launchers and nothing else; all other modules and all other roles are not restricted.
 */
export function weaponAllowedForRole(role: string, moduleType: string | null | undefined): boolean {
  const profile = ROLE_WEAPONS[role];
  if (!profile || !moduleType) return true;
  if (BLASTER_TYPES.has(moduleType)) return (moduleType.startsWith('Schwer') ? 'HEAVY' : 'LIGHT') === profile.blaster;
  if (LAUNCHER_TYPES.has(moduleType)) return (moduleType === MULTI_TORPEDO_MODULE ? 'HEAVY' : 'LIGHT') === profile.launcher;
  return true;
}

const PLAYER_FACTIONS: ReadonlySet<string> = new Set(['REBEL_ALLIANCE', 'GALACTIC_EMPIRE']);

/**
 * Problems of a module fit (standard configuration or buildplan) against the class: Rebel and Imperial
 * hulls take no module reserved for the other faction, and the TORPEDO role needs the multi launcher.
 */
export function validateFit(
  def: { key: string; role: string; factionKey?: string | null },
  modules: Array<{ moduleType: string; faction?: string | null }>,
): string[] {
  const problems: string[] = [];
  if (def.factionKey && PLAYER_FACTIONS.has(def.factionKey)) {
    for (const module of modules) {
      if (module.faction && module.faction !== def.factionKey) problems.push(`${def.key}: ${module.moduleType} ist einer anderen Fraktion vorbehalten`);
    }
  }
  if (def.role === 'TORPEDO' && !modules.some((module) => module.moduleType === MULTI_TORPEDO_MODULE)) {
    problems.push(`${def.key}: Torpedo-Rumpf braucht eine ${MULTI_TORPEDO_MODULE}`);
  }
  for (const module of modules) {
    if (!weaponAllowedForRole(def.role, module.moduleType)) problems.push(`${def.key}: ${module.moduleType} passt nicht zur Rolle ${def.role}`);
  }
  return problems;
}

/** Problems of one class against the model; an empty list means the class is consistent. */
export function validateShipClassRules(def: ShipClassRuleInput): string[] {
  if (isStationClass(def)) return [];
  const problems: string[] = [];
  const { buildMode, sizeClass } = def;
  if (!BUILD_MODES.includes(buildMode as ShipBuildMode)) problems.push(`${def.key}: buildMode "${buildMode}" ist ungültig`);
  if (!Number.isInteger(sizeClass) || (sizeClass as number) < MIN_SIZE_CLASS || (sizeClass as number) > MAX_SIZE_CLASS) {
    problems.push(`${def.key}: sizeClass "${sizeClass}" ist ungültig (${MIN_SIZE_CLASS} bis ${MAX_SIZE_CLASS})`);
  }
  if (!isPlayerBuildable(buildMode) && def.starterAllowed) problems.push(`${def.key}: ${buildMode}-Rümpfe sind kein Startschiff`);
  return problems;
}
