import { droidCrewMin, isDroidClass } from './ship-class-rules';

/** A design fighter: one pilot and one jump seat. */
export const FIGHTER_JUMP_SEATS = 1;
/** Passenger shuttles always carry this many passengers on top of their crew. */
export const SHUTTLE_PASSENGERS = 10;
/** Freighters always carry this many passengers on top of their crew. */
export const FREIGHTER_PASSENGERS = 5;
/** A cruiser hull always has room for this many crew, whatever its fit; carried ships need that space. */
export const CRUISER_CREW_MAX = 100;

type CrewDef = {
  key: string;
  category: string;
  role?: string;
  crewMin: number;
  crewMax: number;
  buildMode?: string | null;
  sizeClass?: number | null;
};

/**
 * Crew limits of a hull: design fighters 1 pilot + 1 jump seat; droid hulls a fifth of the crew of a crewed
 * ship of their size (none on fighters and shuttles), no more than that; passenger shuttles carry 10 and
 * freighters 5 passengers on top of their crew (also droid shuttles and freighters); cruisers have room for 100.
 */
export function applyShipClassCrewRules<T extends CrewDef>(def: T, designFighter: boolean): T {
  let { crewMin, crewMax } = def;
  if (isDroidClass(def.buildMode)) {
    crewMin = droidCrewMin(def.sizeClass ?? 1);
    crewMax = crewMin;
  } else if (designFighter) {
    crewMin = 1;
    crewMax = crewMin + FIGHTER_JUMP_SEATS;
  }
  if (def.category === 'CRUISER' && !isDroidClass(def.buildMode)) crewMax = Math.max(crewMax, CRUISER_CREW_MAX);
  if (def.key.includes('_SHUTTLE_')) crewMax = Math.max(crewMax, crewMin + SHUTTLE_PASSENGERS);
  else if (def.category === 'FREIGHTER') crewMax = Math.max(crewMax, crewMin + FREIGHTER_PASSENGERS);
  return crewMin === def.crewMin && crewMax === def.crewMax ? def : { ...def, crewMin, crewMax };
}
