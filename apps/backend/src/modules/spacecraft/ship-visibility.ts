import type { Spacecraft } from './entities/spacecraft.entity';
import { isRpgHidden, type RpgVisibility } from './rpg-visibility';
import { isCloaked } from './spacecraft-cloak';

type VisibleShip = Pick<Spacecraft, 'runtimeSystems' | 'userId'> &
  RpgVisibility & { privateToUserId?: number | null; carriedById?: number | null };

/** Answer to every action on a ship the player cannot perceive; it must not betray the ship (STU `entityNotAvailable`). */
export const TARGET_NOT_FOUND = 'Das Ziel wurde nicht gefunden';

/**
 * Whether a player cannot perceive a ship at its place. `seesCloaks` (a tachyon
 * scan, shared live positions) lifts the cloak only, never another reason.
 */
export function isHiddenFromViewer(
  ship: VisibleShip,
  viewerId: number,
  { seesCloaks = false } = {},
): boolean {
  return (
    isRpgHidden(ship) ||
    // Its carrier is seen instead.
    ship.carriedById != null ||
    // Private Schiffe (Hutten-Auftrag) sieht nur ihr Spieler.
    (ship.privateToUserId != null && ship.privateToUserId !== viewerId) ||
    (!seesCloaks && ship.userId !== viewerId && isCloaked(ship))
  );
}

/** A foreign ship that only its cloak hides: what a tachyon scan detects. */
export function isHiddenByCloak(ship: VisibleShip, viewerId: number): boolean {
  return (
    isHiddenFromViewer(ship, viewerId) &&
    !isHiddenFromViewer(ship, viewerId, { seesCloaks: true })
  );
}
