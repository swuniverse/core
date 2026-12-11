import type { Spacecraft } from './entities/spacecraft.entity';

/** Droid hulls that run crewless; every other ship that needs crew has all systems off without it. */
export const CREWLESS_SHIP_CLASS_KEYS: ReadonlySet<string> = new Set([
  'SALVAGE_SHUTTLE_SHEATHIPEDE',
  'SALVAGE_FREIGHTER_MAXILLIPEDE',
  'SALVAGE_FIGHTER_VULTURE_DROID',
  'SALVAGE_FIGHTER_VULTURE_B_DROID',
  'SALVAGE_CORVETTE_C9979',
]);

type SystemStates = Record<string, unknown>;

const withActive = (state: unknown, active: boolean) =>
  state && typeof state === 'object' ? { ...(state as object), active } : state;

const isActive = (state: unknown) => Boolean(state && typeof state === 'object' && (state as { active?: boolean }).active);

/** Whether the ship needs crew but has none (stations, droid hulls and crewless-by-design ships excluded). */
export function isCrewlessShip(ship: Pick<Spacecraft, 'crew' | 'crewRequired' | 'kind'>, shipClassKey: string | null | undefined): boolean {
  return ship.kind !== 'STATION' && ship.crew <= 0 && ship.crewRequired > 0 && !(shipClassKey && CREWLESS_SHIP_CLASS_KEYS.has(shipClassKey));
}

/** All systems off (this includes the warp drive, so the ship leaves hyperspace). `null` if nothing was active. */
export function allSystemsOff(systems: SystemStates | null | undefined): SystemStates | null {
  if (!systems || !Object.values(systems).some(isActive)) return null;
  return Object.fromEntries(Object.entries(systems).map(([key, state]) => [key, withActive(state, false)]));
}

/** Systems without a switch of their own: they come on with the first crew aboard. */
export const AUTO_ON_WITH_CREW = ['LIFE_SUPPORT', 'COMPUTER', 'REACTOR', 'EPS', 'REACTOR_CHARGE_TRANSFER', 'SUBLIGHT_DRIVE'] as const;

/** Boarding crew switches the basic systems (life support, computer, ...) on. `null` if nothing changes. */
export function basicSystemsOn(systems: SystemStates | null | undefined): SystemStates | null {
  if (!systems) return null;
  const next = { ...systems };
  let changed = false;
  for (const key of AUTO_ON_WITH_CREW) {
    if (systems[key] && !isActive(systems[key])) {
      next[key] = withActive(systems[key], true);
      changed = true;
    }
  }
  return changed ? next : null;
}
