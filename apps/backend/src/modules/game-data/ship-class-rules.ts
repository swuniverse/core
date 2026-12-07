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

/**
 * Building function that builds a size, or null when players cannot build it (size 6 is NPC only):
 * 0 hangar of the Landeplattform (airfield), 1 Jägerwerft (spaceport / Raumhafen), 2 Korvettenwerft,
 * 3 Fregattenwerft, 4 Zerstörerwerft, 5 Kreuzerwerft.
 */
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

/**
 * Fighters and shuttles are hangar hulls of the Jägerwerft; colony ships, freighters and the work bees (size 0)
 * belong to the Landefeld (Landeplattform).
 */
export const isFighterYardClass = (def: { category: string; isColonizer?: boolean; role?: string }): boolean =>
  def.category === 'FIGHTER' && !def.isColonizer && def.role !== 'WORKBEE';

/**
 * Base modules a hull needs several of, always the same module each time: destroyers 2, cruisers 4. The special
 * slots (energy distributor and the like) stay single. A slot of such a category is filled with one pick; the
 * build consumes that many identical modules from the storage (and a dismantling or retrofit hands that many back),
 * while the ship carries it once, so its values stay the balanced class values.
 */
export const BASE_MODULE_SLOT_CATEGORIES: ReadonlySet<string> = new Set([
  'HULL', 'SHIELDS', 'SUBLIGHT_DRIVE', 'REACTOR', 'COMPUTER', 'SENSORS', 'HYPERDRIVE', 'ENERGY_WEAPON', 'TORPEDO_BANK',
]);
const BASE_MODULE_COUNT_BY_SIZE: Readonly<Record<number, number>> = { 4: 2, 5: 4 };

/** How many identical modules a slot of this category takes on a hull of this size. */
export const moduleCount = (sizeClass: number | null | undefined, slotCategory: string): number =>
  BASE_MODULE_SLOT_CATEGORIES.has(slotCategory) ? (BASE_MODULE_COUNT_BY_SIZE[sizeClass ?? 1] ?? 1) : 1;

/** Fixed modules and a fixed hull value: the hull never grows with installed modules. */
export const hasFixedHull = (buildMode: string | null | undefined): boolean => buildMode === 'HULL';

/** Only hull and module classes are built by players. */
export const isPlayerBuildable = (buildMode: string | null | undefined): boolean =>
  buildMode === 'HULL' || buildMode === 'MODULE';

/** Size 0 flies with the stats of size 1. */
export const statsSize = (sizeClass: number): number => Math.max(1, sizeClass);

/** One special slot per size step, one more on scouts and on multi ships. */
export const specialSlotCount = (sizeClass: number, role: string): number =>
  sizeClass + (role === 'SCOUT' || role === 'MULTI' ? 1 : 0);

/**
 * Ship hangar (formerly Shuttlerampe): a module holds 5 hangar points, a ship takes up points by size. Points only
 * decide whether a ship fits; fleet points stay the crew requirement. Size 4+ cannot be carried.
 */
export const HANGAR_MODULE_POINTS = 5;
/** Module names (lower case) of the hangar; the old name stays until the module is renamed in the game data. */
export const HANGAR_MODULE_NAMES: ReadonlySet<string> = new Set(['schiffshangar', 'shuttlerampe']);
/** Cost of launching one ship from a hangar. */
export const HANGAR_LAUNCH_ENERGY = 10;
export const HANGAR_LAUNCH_HYPERMATTER = 10;
/** Crew every hangar module needs on the mother ship. */
export const HANGAR_MODULE_CREW = 2;
const HANGAR_POINTS_BY_SIZE: Readonly<Record<number, number>> = { 0: 1, 1: 1, 2: 10, 3: 20 };
/** Chance 1:X that a carried ship escapes unharmed when its carrier is destroyed. */
const HANGAR_ESCAPE_ODDS_BY_SIZE: Readonly<Record<number, number>> = { 0: 4, 1: 4, 2: 8, 3: 16 };

/** Hangar points a ship of this size takes up; 0 means it cannot be carried. */
export const hangarPointsForSize = (sizeClass: number | null | undefined): number =>
  HANGAR_POINTS_BY_SIZE[sizeClass ?? -1] ?? 0;

export const hangarEscapeOdds = (sizeClass: number | null | undefined): number | null =>
  HANGAR_ESCAPE_ODDS_BY_SIZE[sizeClass ?? -1] ?? null;

/** Corvettes and frigates take one hangar, destroyers, cruisers and the super cruiser as many as they have special slots, others none. */
export const maxHangarModules = (sizeClass: number | null | undefined, role: string): number => {
  if (sizeClass == null) return 0;
  if (sizeClass === 2 || sizeClass === 3) return 1;
  if (sizeClass === 4 || sizeClass === 5 || sizeClass === 6) return specialSlotCount(sizeClass, role);
  return 0;
};

/** Hangars in the standard fit of a hull: frigates one, destroyers and cruisers two, the super cruiser four, everything else none. */
export const standardHangarCount = (sizeClass: number | null | undefined, role: string): number =>
  Math.min(maxHangarModules(sizeClass, role), sizeClass === 3 ? 1 : sizeClass === 4 || sizeClass === 5 ? 2 : sizeClass === 6 ? 4 : 0);

/** Hangar points a ship provides with this many hangar modules. */
export const hangarCapacity = (hangarModules: number): number => hangarModules * HANGAR_MODULE_POINTS;

/** Role of the multi-platform carriers (CR25, Gozanti): the only hulls that take a colonization sphere. */
export const MULTI_ROLE = 'MULTI';
/** Special module (lower case) that founds a colony from a multi ship; the module is consumed, the ship stays. */
export const COLONY_SPHERE_MODULE_NAME = 'kolonisierungssphäre';
export const isColonySphereModule = (moduleType: string | null | undefined): boolean =>
  moduleType?.toLowerCase() === COLONY_SPHERE_MODULE_NAME;

/** Special modules a multi ship may carry: the ship hangar and the colonization sphere, nothing else for now. */
export const isMultiSpecialModule = (moduleType: string | null | undefined): boolean =>
  isColonySphereModule(moduleType) || (!!moduleType && HANGAR_MODULE_NAMES.has(moduleType.toLowerCase()));

export const isDroidClass = (buildMode: string | null | undefined): boolean => buildMode === 'DROID';

/** Droid hulls need a fifth of the crew of a crewed ship of their size, rounded down (fighters and shuttles none). */
export const droidCrewMin = (sizeClass: number): number => Math.floor((REFERENCE_CREW_BY_SIZE[sizeClass] ?? 1) / 5);

/**
 * Fleet points: crew requirement of crewed ships; droid ships count the crew they would need
 * as a crewed ship of their size (at least 1) so a fleet of droids is limited like any other.
 */
export function fleetPoints(ship: { buildMode?: string | null; crewRequired: number }, sizeClass: number): number {
  if (!isDroidClass(ship.buildMode)) return Math.max(0, ship.crewRequired);
  return Math.max(1, REFERENCE_CREW_BY_SIZE[sizeClass] ?? 1);
}

/** The same fleet points as SQL, for queries over many ships (columns of `ship_class_defs` as `c`, `spacecraft` as `s`). */
export const FLEET_POINTS_SQL = `CASE WHEN c."buildMode" = 'DROID'
    THEN GREATEST(1, CASE c."sizeClass" ${Object.entries(REFERENCE_CREW_BY_SIZE).map(([size, crew]) => `WHEN ${size} THEN ${crew}`).join(' ')} ELSE 1 END)
    ELSE GREATEST(s."crewRequired", 0) END`;

/** Torpedo hulls carry the multi launcher (heavy torpedo launcher) in their standard fit. */
export const MULTI_TORPEDO_MODULE = 'Mehrfach-Torpedorampe';

type WeaponWeight = 'LIGHT' | 'HEAVY';

/** Blasters by module type: the "Schwerer ..." turbolasers are heavy, the light ones are not. */
const BLASTER_TYPES: ReadonlySet<string> = new Set(['Leichter Turbolaser', 'Schwerer Turbolaser']);
/** Torpedo launchers by module type: the multi launcher is heavy, the proton and Imperial launchers are light. */
const LAUNCHER_TYPES: ReadonlySet<string> = new Set(['Protonentorpedo-Werfer', 'Imperiale Torpedorampe', MULTI_TORPEDO_MODULE]);

/** Weapon profile of a role: PULSE heavy blasters, TORPEDO heavy launchers, STANDARD and MULTI light everything. */
export const ROLE_WEAPON_PROFILES: Readonly<Record<string, { blaster: WeaponWeight; launcher: WeaponWeight }>> = {
  PULSE: { blaster: 'HEAVY', launcher: 'LIGHT' },
  TORPEDO: { blaster: 'LIGHT', launcher: 'HEAVY' },
  STANDARD: { blaster: 'LIGHT', launcher: 'LIGHT' },
  // Multi ships (CR25, Gozanti) are standard hulls: light weapons only.
  MULTI: { blaster: 'LIGHT', launcher: 'LIGHT' },
};

/** Whether a blaster or launcher is a heavy one (heavy blasters, the multi launcher); other modules are not. */
export const isHeavyWeapon = (moduleType: string | null | undefined): boolean =>
  !!moduleType && (BLASTER_TYPES.has(moduleType) ? moduleType.startsWith('Schwer') : moduleType === MULTI_TORPEDO_MODULE);

/**
 * Whether a module may be fitted to a hull of this role. Roles with a weapon profile take exactly its
 * blasters and launchers and nothing else; all other modules and all other roles are not restricted.
 */
export function weaponAllowedForRole(role: string, moduleType: string | null | undefined): boolean {
  const profile = ROLE_WEAPON_PROFILES[role];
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
  def: { key: string; role: string; factionKey?: string | null; sizeClass?: number | null },
  modules: Array<{ moduleType: string; faction?: string | null; category?: string | null }>,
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
  const specialTypes = new Set<string>();
  for (const module of modules) {
    const type = module.moduleType.toLowerCase();
    if (HANGAR_MODULE_NAMES.has(type) || !module.category || module.category !== 'SPECIAL') continue;
    if (specialTypes.has(type)) problems.push(`${def.key}: ${module.moduleType} darf nur einmal im Rumpf verbaut werden`);
    specialTypes.add(type);
  }
  if (def.role !== MULTI_ROLE && modules.some((module) => isColonySphereModule(module.moduleType))) {
    problems.push(`${def.key}: Die Kolonisierungssphäre passt nur in ein Multi-Schiff`);
  }
  if (def.role === MULTI_ROLE) {
    for (const module of modules) {
      if (module.category === 'SPECIAL' && !isMultiSpecialModule(module.moduleType)) {
        problems.push(`${def.key}: ${module.moduleType} passt nicht in ein Multi-Schiff (nur Schiffshangar und Kolonisierungssphäre)`);
      }
    }
  }
  const hangars = modules.filter((module) => HANGAR_MODULE_NAMES.has(module.moduleType.toLowerCase())).length;
  if (hangars > maxHangarModules(def.sizeClass, def.role)) {
    problems.push(`${def.key}: ${hangars} Schiffshangar(s) sind zu viel (erlaubt ${maxHangarModules(def.sizeClass, def.role)})`);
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
