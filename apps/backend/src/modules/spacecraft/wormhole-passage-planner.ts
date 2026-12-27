import { BadRequestException } from '@nestjs/common';
import type { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import type { WormholeDto } from '../starmap/wormhole.service';
import type { Spacecraft } from './entities/spacecraft.entity';
import {
  resolveSpacecraftLocation,
  sameSpaceLocation,
} from './spacecraft-field';
import { assertSpacecraftNotInStandby } from './spacecraft-mode.util';
import {
  initializeSpacecraftRuntimeSystems,
  isCoolingDown,
} from './spacecraft-runtime-state.service';

export type WormholeDirection = 'ENTRY' | 'EXIT';

export interface WormholePassageParticipant {
  shipId: number;
  activateSublight: boolean;
  activationEps: number;
}

export interface WormholePassagePlan {
  readonly wormholeId: number;
  readonly direction: WormholeDirection;
  readonly origin: Readonly<{ layerId: number; cx: number; cy: number }>;
  readonly destination: Readonly<{
    id: number;
    layerId: number;
    cx: number;
    cy: number;
  }>;
  readonly participants: readonly Readonly<WormholePassageParticipant>[];
  /** STU `ShipMover::leaveFleet`: fleet members failing a precondition stay behind. */
  readonly leftFleet: readonly Readonly<{
    shipId: number;
    name: string;
    reason: string;
  }>[];
}

export interface WormholeAccessPolicy {
  snapshot?(
    manager: import('typeorm').EntityManager,
    ships: readonly Spacecraft[],
    wormholes: readonly WormholeDto[],
  ): Promise<WormholeAccessPolicy>;
  allows(
    ship: Spacecraft,
    wormhole: WormholeDto,
    direction: 'ENTRY' | 'EXIT',
  ): boolean | Promise<boolean>;
}

export const allowAllWormholeAccess: WormholeAccessPolicy = {
  allows: () => true,
};

export interface WormholePassageInput {
  userId: number;
  ships: readonly Spacecraft[];
  wormholes: readonly WormholeDto[];
  fields: readonly GalaxyField[];
  wormholeId?: number;
  random?: () => number;
  /** Current impulse activation costs no EPS; future authoritative costs can be supplied per ship. */
  activationEps?: (ship: Spacecraft) => number;
  accessPolicy?: WormholeAccessPolicy;
  /** Flying ship; defaults to the first ship. */
  leaderId?: number;
  /** The leader's fleet; its other untowed members may drop out like in STU. */
  fleet?: Readonly<{ id: number; isFixed: boolean }> | null;
  /** Assigned crew per ship; without it crew is not checked. */
  crewAssigned?: ReadonlyMap<number, number>;
}

/** Plans from transaction-scoped, fully hydrated snapshots; never persists or executes a passage. */
export async function planWormholePassage(
  input: WormholePassageInput,
): Promise<WormholePassagePlan> {
  if (!input.ships.length) throw new BadRequestException('Keine Schiffe ausgewählt');
  if (new Set(input.ships.map((ship) => ship.id)).size !== input.ships.length)
    throw new BadRequestException('Schiff doppelt ausgewählt');
  const leader =
    input.ships.find((ship) => ship.id === (input.leaderId ?? input.ships[0].id));
  if (!leader) throw new BadRequestException('Schiff nicht gefunden');
  const location = resolveSpacecraftLocation(leader);
  if (location?.scope !== 'GALAXY')
    throw new BadRequestException('Das Schiff befindet sich nicht auf einem Galaxiefeld');
  const fleet = input.fleet ?? null;
  const towed = new Set(input.ships.map((ship) => ship.tractoredShipId));
  const droppable = (ship: Spacecraft) =>
    fleet != null &&
    ship.fleetId === fleet.id &&
    ship.id !== leader.id &&
    !towed.has(ship.id);
  // Like the normal fleet flight, members elsewhere neither fly nor leave.
  const remote = new Set(
    input.ships
      .filter((ship) => {
        const current = resolveSpacecraftLocation(ship);
        return (
          droppable(ship) &&
          current?.scope === 'GALAXY' &&
          !sameSpaceLocation(location, current)
        );
      })
      .map((ship) => ship.id),
  );
  const candidates = input.wormholes.filter(
    (hole) =>
      hole.isActive &&
      ((hole.entryLayerId === location.layerId &&
        hole.entryCx === location.x &&
        hole.entryCy === location.y) ||
        (hole.isBidirectional &&
          hole.exitLayerId === location.layerId &&
          hole.exitCx === location.x &&
          hole.exitCy === location.y)),
  );
  if (input.wormholeId == null && candidates.length > 1)
    throw new BadRequestException('Select a wormhole');
  const wormhole =
    input.wormholeId == null
      ? candidates[0]
      : candidates.find((hole) => hole.id === input.wormholeId);
  if (!wormhole) throw new BadRequestException('Wurmloch nicht verfügbar');
  const direction =
    location.layerId === wormhole.entryLayerId &&
    location.x === wormhole.entryCx &&
    location.y === wormhole.entryCy
      ? 'ENTRY'
      : 'EXIT';
  const policy = input.accessPolicy ?? allowAllWormholeAccess;

  const plannedShip = async (
    ship: Spacecraft,
  ): Promise<WormholePassageParticipant> => {
    if (ship.userId !== input.userId)
      throw new BadRequestException('Das Schiff gehört dir nicht');
    if (ship.kind === 'STATION')
      throw new BadRequestException('Stationen können nicht fliegen');
    assertSpacecraftNotInStandby(ship, 'dem Flug');
    if (ship.status === 'IN_COMBAT')
      throw new BadRequestException('Während eines Kampfes ist kein Flug möglich');
    if (ship.status === 'DESTROYED')
      throw new BadRequestException('Das Schiff ist zerstört');
    const current = resolveSpacecraftLocation(ship);
    if (current?.scope !== 'GALAXY')
      throw new BadRequestException('Das Schiff befindet sich nicht auf einem Galaxiefeld');
    if (!sameSpaceLocation(location, current))
      throw new BadRequestException('Die Schiffe müssen sich auf demselben Feld befinden');
    if (
      input.crewAssigned &&
      (input.crewAssigned.get(ship.id) ?? 0) < Math.max(0, ship.crewRequired)
    )
      throw new BadRequestException('Nicht genügend Crew');
    if (!ship.modules) throw new BadRequestException('Schiffsmodule nicht geladen');
    const copy = {
      ...ship,
      runtimeSystems: Object.fromEntries(
        Object.entries(ship.runtimeSystems ?? {}).map(([key, value]) => [
          key,
          value && typeof value === 'object' ? { ...value } : value,
        ]),
      ),
    } as Spacecraft;
    const systems = initializeSpacecraftRuntimeSystems(copy);
    if (systems.WARPDRIVE?.active)
      throw new BadRequestException('Der Hyperantrieb ist aktiviert');
    let allowed = false;
    try {
      allowed = await policy.allows(ship, wormhole, direction);
    } catch {
      // An unavailable authorization source never grants passage.
    }
    if (!allowed)
      throw new BadRequestException(
        direction === 'ENTRY'
          ? 'Du hast keine Berechtigung um in das Wurmloch einzufliegen'
          : 'Du hast keine Berechtigung um das Wurmloch zu verlassen',
      );
    if (direction === 'EXIT')
      return { shipId: ship.id, activateSublight: false, activationEps: 0 };
    const drive = systems.SUBLIGHT_DRIVE;
    if (!drive) throw new BadRequestException('Kein Sublichtantrieb installiert');
    if (drive.integrity <= 0)
      throw new BadRequestException('Sublichtantrieb zerstört');
    if (isCoolingDown(drive))
      throw new BadRequestException('Sublichtantrieb kühlt noch ab');
    const activationEps = drive.active ? 0 : (input.activationEps?.(ship) ?? 0);
    if (!Number.isFinite(activationEps) || activationEps < 0)
      throw new BadRequestException('Ungültige Aktivierungsenergie');
    if (ship.energy < activationEps)
      throw new BadRequestException('Nicht genügend Energie');
    return { shipId: ship.id, activateSublight: !drive.active, activationEps };
  };

  const outcomes = new Map<
    number,
    WormholePassageParticipant | BadRequestException
  >();
  for (const ship of input.ships) {
    if (remote.has(ship.id)) continue;
    try {
      outcomes.set(ship.id, await plannedShip(ship));
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      outcomes.set(ship.id, error);
    }
  }
  const leftFleet = input.ships
    .filter((ship) => droppable(ship) && outcomes.get(ship.id) instanceof BadRequestException)
    .map((ship) => ({
      shipId: ship.id,
      name: ship.name,
      reason: (outcomes.get(ship.id) as BadRequestException).message,
    }));
  if (fleet?.isFixed && leftFleet.length)
    throw new BadRequestException(
      `Fixierte Flotte kann nicht fliegen: ${leftFleet[0].name}: ${leftFleet[0].reason}`,
    );
  // Ships held by a ship that stays behind stay too, with their fleets.
  const byId = new Map(input.ships.map((ship) => [ship.id, ship]));
  const staying = new Set([...remote, ...leftFleet.map((left) => left.shipId)]);
  for (const id of staying) {
    const targetId = byId.get(id)!.tractoredShipId;
    const target = targetId == null ? undefined : byId.get(targetId);
    if (!target || staying.has(target.id)) continue;
    if (target.id === leader.id || (fleet && target.fleetId === fleet.id))
      throw new BadRequestException('Ein Schiff wird von einem Traktorstrahl gehalten');
    staying.add(target.id);
    for (const other of input.ships)
      if (target.fleetId != null && other.fleetId === target.fleetId)
        staying.add(other.id);
  }
  const participants: WormholePassageParticipant[] = [];
  for (const ship of [leader, ...input.ships.filter((ship) => ship !== leader)]) {
    if (staying.has(ship.id)) continue;
    const outcome = outcomes.get(ship.id)!;
    if (outcome instanceof BadRequestException) throw outcome;
    participants.push(outcome);
  }
  participants.sort(
    (a, b) =>
      input.ships.findIndex((ship) => ship.id === a.shipId) -
      input.ships.findIndex((ship) => ship.id === b.shipId),
  );
  const target =
    direction === 'ENTRY'
      ? {
          layerId: wormhole.exitLayerId,
          cx: wormhole.exitCx,
          cy: wormhole.exitCy,
        }
      : {
          layerId: wormhole.entryLayerId,
          cx: wormhole.entryCx,
          cy: wormhole.entryCy,
        };
  let destination: GalaxyField | undefined;
  if (wormhole.isRandomExit) {
    const passable = input.fields.filter(
      (field) => field.layerId === target.layerId && field.isPassable,
    );
    if (!passable.length)
      throw new BadRequestException('Kein passierbares Ziel');
    const random = (input.random ?? Math.random)();
    if (!Number.isFinite(random) || random < 0 || random >= 1)
      throw new BadRequestException('Ungültiger Zufallswert');
    destination = passable[Math.floor(random * passable.length)];
  } else {
    destination = input.fields.find(
      (field) =>
        field.layerId === target.layerId &&
        field.cx === target.cx &&
        field.cy === target.cy,
    );
  }
  if (!destination)
    throw new BadRequestException('Zielfeld nicht gefunden');
  if (!destination.isPassable)
    throw new BadRequestException('Das Zielfeld ist nicht passierbar');
  return {
    wormholeId: wormhole.id,
    direction,
    origin: { layerId: location.layerId, cx: location.x, cy: location.y },
    destination: {
      id: destination.id,
      layerId: destination.layerId,
      cx: destination.cx,
      cy: destination.cy,
    },
    participants,
    leftFleet,
  };
}
