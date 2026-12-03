import type { EntityManager } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Spacecraft, SpacecraftKind, SpacecraftStatus } from './entities/spacecraft.entity';

type SystemState = { active?: boolean } & Record<string, unknown>;

/**
 * STU `DismissCrew` → `SpacecraftSystemManager::deactivate`: a ship that drops below its
 * minimum crew switches every system off except life support, releases its tractor beam
 * and stops tracking. Call inside the transaction that removed the crew; the caller holds the ship lock.
 */
export async function shutdownSystemsBelowMinimumCrew(
  manager: EntityManager,
  shipIds: number[],
): Promise<void> {
  for (const id of new Set(shipIds)) {
    const ship = await manager.findOne(Spacecraft, { where: { id } });
    if (!ship || ship.status === SpacecraftStatus.DESTROYED) continue;
    const required = Math.max(0, ship.crewRequired ?? 0);
    if (required <= 0) continue;
    // Stations count only their owner's crew, as in `SpacecraftCrewService.hasEnoughCrew`.
    const assigned = await manager.count(CrewAssignment, {
      where:
        ship.kind === SpacecraftKind.STATION
          ? { spacecraftId: id, userId: ship.userId }
          : { spacecraftId: id },
    });
    if (assigned >= required) continue;

    const systems = { ...(ship.runtimeSystems ?? {}) } as Record<string, SystemState | undefined>;
    for (const [key, state] of Object.entries(systems)) {
      if (key === 'LIFE_SUPPORT' || state?.active !== true) continue;
      systems[key] = { ...state, active: false };
    }
    if (systems.TRACKER) systems.TRACKER = { ...systems.TRACKER, active: false, targetId: null };
    // shortcut: flights in progress are not aborted here; the movement path only checks crew at start.
    await manager.update(
      Spacecraft,
      { id },
      { runtimeSystems: systems, tractoredShipId: null } as QueryDeepPartialEntity<Spacecraft>,
    );
  }
}
