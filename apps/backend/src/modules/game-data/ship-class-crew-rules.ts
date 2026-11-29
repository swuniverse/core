/** Droid hulls fly without crew. */
export const DROID_SHIP_CLASS_KEYS: ReadonlySet<string> = new Set([
  'SALVAGE_SHUTTLE_SHEATHIPEDE',
  'SALVAGE_FREIGHTER_MAXILLIPEDE',
  'SALVAGE_FIGHTER_VULTURE_DROID',
  'SALVAGE_FIGHTER_VULTURE_B_DROID',
  'SALVAGE_CORVETTE_C9979',
]);

/** A design fighter: one pilot and one jump seat. */
export const FIGHTER_JUMP_SEATS = 1;
/** Passenger shuttles always carry this many passengers on top of their crew. */
export const SHUTTLE_PASSENGERS = 10;
/** Freighters always carry this many passengers on top of their crew. */
export const FREIGHTER_PASSENGERS = 5;

type CrewDef = { key: string; category: string; role?: string; crewMin: number; crewMax: number };

/**
 * Crew limits of a hull: design fighters 1 pilot + 1 jump seat, droids 0 crew; passenger shuttles
 * carry 10 and freighters 5 passengers regardless of their crew (also droid shuttles/freighters).
 */
export function applyShipClassCrewRules<T extends CrewDef>(def: T, designFighter: boolean): T {
  let { crewMin, crewMax } = def;
  if (DROID_SHIP_CLASS_KEYS.has(def.key)) {
    crewMin = 0;
    crewMax = 0;
  } else if (designFighter) {
    crewMin = 1;
    crewMax = crewMin + FIGHTER_JUMP_SEATS;
  }
  if (def.key.includes('_SHUTTLE_')) crewMax = Math.max(crewMax, crewMin + SHUTTLE_PASSENGERS);
  else if (def.category === 'FREIGHTER') crewMax = Math.max(crewMax, crewMin + FREIGHTER_PASSENGERS);
  return crewMin === def.crewMin && crewMax === def.crewMax ? def : { ...def, crewMin, crewMax };
}
