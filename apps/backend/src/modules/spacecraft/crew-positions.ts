import { In, type EntityManager } from 'typeorm';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CrewType } from '../colony/entities/crew.entity';
import type { GameDataService } from '../game-data/game-data.service';
import { CrewSkill } from './entities/crew-skill.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft } from './entities/spacecraft.entity';

/** STU `CrewTypeEnum::getOrder`. */
export const CREW_POSITION_ORDER = [
  CrewType.CAPTAIN,
  CrewType.COMMAND,
  CrewType.SECURITY,
  CrewType.SCIENCE,
  CrewType.TECHNICAL,
  CrewType.NAVIGATION,
  CrewType.CREWMAN,
] as const;

export type CrewPositionTargets = Partial<Record<CrewType, number>>;
type PositionData = Pick<GameDataService, 'getShipClassDefByKey' | 'getRumpCrewPositions'>;

/** STU `stu_rumps_cat_role_crew`: positions per rump, without CREWMAN (unlimited). */
export function crewPositionTargets(
  gameData: PositionData | undefined,
  shipClass: Pick<ShipClassDef, 'key'> | null | undefined,
): CrewPositionTargets {
  const definition = shipClass ? gameData?.getShipClassDefByKey?.(shipClass.key) : undefined;
  return gameData?.getRumpCrewPositions?.(definition?.stuRumpId) ?? {};
}

/**
 * Who leaves a ship first: CREWMAN and unassigned, then officers in reverse position order
 * (captain last), lowest crew id first within a position. Deliberately kinder than STU,
 * which takes the first N regardless of position.
 */
export function pickDepartingCrew<T extends { crewId: number; slot: CrewType | null }>(
  crew: T[],
  amount: number,
): T[] {
  const rank = (slot: CrewType | null) =>
    slot == null ? CREW_POSITION_ORDER.length : CREW_POSITION_ORDER.indexOf(slot as never);
  return [...crew]
    .sort((a, b) => rank(b.slot) - rank(a.slot) || a.crewId - b.crewId)
    .slice(0, Math.max(0, amount));
}

/**
 * STU `CrewCreator::createCrewAssignments`: free positions in STU order, each taken by the
 * arrival with the most expertise there, else by the next arrival; the rest are CREWMAN.
 * shortcut: STU picks the unskilled fallback at random, this takes the lowest crew id.
 */
export function pickCrewPositions(
  arrivals: Array<{ crewId: number; expertise: CrewPositionTargets }>,
  free: CrewPositionTargets,
): Map<number, CrewType> {
  const remaining = [...arrivals].sort((a, b) => a.crewId - b.crewId);
  const picked = new Map<number, CrewType>();
  for (const position of CREW_POSITION_ORDER) {
    if (position === CrewType.CREWMAN) break;
    for (let slots = free[position] ?? 0; slots > 0 && remaining.length; slots--) {
      const skilled = remaining
        .filter((arrival) => arrival.expertise[position] != null)
        .sort((a, b) => b.expertise[position]! - a.expertise[position]!)[0];
      const crew = skilled ?? remaining[0];
      remaining.splice(remaining.indexOf(crew), 1);
      picked.set(crew.crewId, position);
    }
  }
  for (const crew of remaining) picked.set(crew.crewId, CrewType.CREWMAN);
  return picked;
}

/**
 * Staffs the owner's crew without a position (just arrived) on each ship. Call it inside the
 * transaction that brought the crew aboard, after saving the assignments.
 */
export async function staffCrewPositions(
  manager: EntityManager,
  gameData: PositionData | undefined,
  shipIds: number[],
): Promise<void> {
  for (const shipId of new Set(shipIds)) {
    const ship = await manager.findOneBy(Spacecraft, { id: shipId });
    if (!ship) continue;
    const crew = await manager.find(CrewAssignment, { where: { spacecraftId: shipId, userId: ship.userId } });
    const arrivals = crew.filter((assignment) => assignment.slot == null);
    if (!arrivals.length) continue;
    const [shipClass, skills] = await Promise.all([
      manager.findOneBy(ShipClassDef, { id: ship.shipClassId }),
      manager.findBy(CrewSkill, { crewId: In(arrivals.map((assignment) => assignment.crewId)) }),
    ]);
    const targets = crewPositionTargets(gameData, shipClass);
    const free: CrewPositionTargets = {};
    for (const position of CREW_POSITION_ORDER) {
      const taken = crew.filter((assignment) => assignment.slot === position).length;
      free[position] = Math.max(0, (targets[position] ?? 0) - taken);
    }
    const picked = pickCrewPositions(
      arrivals.map((assignment) => ({
        crewId: assignment.crewId,
        expertise: Object.fromEntries(
          skills.filter((skill) => skill.crewId === assignment.crewId).map((skill) => [skill.position, skill.expertise]),
        ),
      })),
      free,
    );
    for (const assignment of arrivals) assignment.slot = picked.get(assignment.crewId)!;
    await manager.save(arrivals);
  }
}
