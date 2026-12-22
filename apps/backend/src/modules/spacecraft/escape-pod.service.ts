import { ESCAPE_POD_CATEGORY, isEscapePod } from './escape-pod-category';
import { closestCrewTradePost, CREW_LOCATION_RELATIONS } from './crew-trade-post';
import { Crew } from '../colony/entities/crew.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import type {
  LostCrewPodDto,
  SpacecraftSalvagePodsResultDto,
} from '@swuniverse/shared';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { User } from '../auth/user.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { Colony } from '../colony/entities/colony.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { NpcKey } from '../auth/npc-account.service';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService } from '../messaging/messaging.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { Spacecraft, SpacecraftKind, SpacecraftStatus } from './entities/spacecraft.entity';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { resolveSpaceLocation } from './spacecraft-field';
import { spacecraftMessageTarget } from './spacecraft-status.util';
import { shutdownSystemsBelowMinimumCrew } from './spacecraft-crew-shutdown';
import { releaseTractorBeam, sendTractorReleaseNotices } from './tractor-beam-release';
import { GameDataService } from '../game-data/game-data.service';
import { staffCrewPositions } from './crew-positions';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';

type FlightDirection = 'TOP' | 'RIGHT' | 'BOTTOM' | 'LEFT';

/** Deterministic fallback order when the last flight direction is unusable. */
const DIRECTION_ORDER: readonly FlightDirection[] = [
  'TOP',
  'RIGHT',
  'BOTTOM',
  'LEFT',
];
const DIRECTION_DELTA: Record<FlightDirection, [number, number]> = {
  TOP: [0, -1],
  RIGHT: [1, 0],
  BOTTOM: [0, 1],
  LEFT: [-1, 0],
};

export { ESCAPE_POD_CATEGORY, isEscapePod };

/** Ship counts for statistics: escape pods belong to "Niemand", not to the players. */
export const PLAYER_SHIPS = { where: { shipClass: { category: Not(ESCAPE_POD_CATEGORY) } } };

/** Class ids of the escape pods, for ships loaded without their ship class relation. */
export async function escapePodClassIds(manager: EntityManager): Promise<Set<number>> {
  const classes = await manager.find(ShipClassDef, { where: { category: ESCAPE_POD_CATEGORY }, select: { id: true } });
  return new Set(classes.map((shipClass) => shipClass.id));
}

/**
 * After crew left the given ships: pods among them get their crew count back in step, empty ones go
 * (STU `SpacecraftRemover`); other ships are left alone. Returns how many pods went.
 * Pods carry no modules, cargo or fleet, so the row is all there is.
 */
export async function settleEscapePods(manager: EntityManager, podIds: number[]): Promise<number> {
  if (!podIds.length) return 0;
  await manager.query(
    `UPDATE spacecraft s SET crew = (SELECT count(*) FROM crew_assignments a WHERE a."spacecraftId" = s.id)
       FROM ship_class_defs c WHERE s.id = ANY($1::int[]) AND c.id = s."shipClassId" AND c.category = $2`,
    [podIds, ESCAPE_POD_CATEGORY],
  );
  const pullers = await manager.find(Spacecraft, { where: { tractoredShipId: In(podIds) } });
  const [removed]: [Array<{ id: number }>, number] = await manager.query(
    `DELETE FROM spacecraft s USING ship_class_defs c
      WHERE s.id = ANY($1::int[]) AND c.id = s."shipClassId" AND c.category = $2
        AND NOT EXISTS (SELECT 1 FROM crew_assignments a WHERE a."spacecraftId" = s.id)
      RETURNING s.id`,
    [podIds, ESCAPE_POD_CATEGORY],
  );
  const gone = new Set(removed.map((row) => row.id));
  for (const puller of pullers.filter((ship) => gone.has(ship.tractoredShipId ?? 0))) {
    releaseTractorBeam(puller);
    await manager.save(puller);
  }
  return gone.size;
}

/**
 * STU `LaunchEscapePods::launch`: an empty pod of the owner's faction on the ship's (safe) field.
 * Null when the faction has no pods or the owner is an NPC (STU lets that crew die).
 */
export async function launchEscapePod(
  manager: EntityManager,
  ship: Pick<Spacecraft, 'id' | 'userId' | 'locationId' | 'lastGalaxyFlightDirection'>,
  crew = 0,
): Promise<Spacecraft | null> {
  const owner = await manager.findOne(User, { where: { id: ship.userId } });
  if (!owner || owner.isNpc || owner.factionId == null) return null;
  const [podClass, noone] = await Promise.all([
    manager.findOne(ShipClassDef, { where: { category: ESCAPE_POD_CATEGORY, factionId: owner.factionId } }),
    manager.findOne(User, { where: { npcKey: NpcKey.NOONE } }),
  ]);
  if (!podClass || !noone) return null;
  const location = await resolvePodLocation(manager, ship);
  const pod = await manager.save(
    manager.create(Spacecraft, {
      name: `Rettungskapseln von (${ship.id})`,
      shipClassId: podClass.id,
      userId: noone.id,
      locationId: location.id,
      kind: SpacecraftKind.SHIP,
      hull: 1,
      hullMax: 1,
      shields: 0,
      shieldsMax: 0,
      energy: 0,
      energyMax: 0,
      warpSpeed: 0,
      crew,
      crewMax: crew,
      crewRequired: 0,
      runtimeSystems: {},
    }),
  );
  pod.shipClass = podClass;
  return pod;
}

/**
 * The ship's own field, or - when that field deals special damage - the
 * neighbour in the last flight direction, else the first passable
 * orthogonal neighbour; the origin if none exists.
 */
async function resolvePodLocation(
  manager: EntityManager,
  ship: Pick<Spacecraft, 'locationId' | 'lastGalaxyFlightDirection'>,
): Promise<SpaceLocation> {
  const origin = await manager.findOne(SpaceLocation, {
    where: { id: ship.locationId },
    relations: ['galaxyField', 'systemField'],
  });
  if (!origin) throw new NotFoundException('Position des Schiffs nicht gefunden');
  const field = origin.galaxyField ?? origin.systemField;
  if (!field || (field.damage ?? 0) === 0) return origin;

  const preferred = ship.lastGalaxyFlightDirection;
  const order = preferred
    ? [preferred, ...DIRECTION_ORDER.filter((d) => d !== preferred)]
    : DIRECTION_ORDER;
  for (const direction of order) {
    const neighbour = await findPassableNeighbour(
      manager,
      origin,
      direction,
    );
    if (neighbour) return neighbour;
  }
  return origin;
}

async function findPassableNeighbour(
  manager: EntityManager,
  origin: SpaceLocation,
  direction: FlightDirection,
): Promise<SpaceLocation | null> {
  const [dx, dy] = DIRECTION_DELTA[direction];
  if (origin.galaxyField) {
    const target = await manager.findOne(GalaxyField, {
      where: {
        layerId: origin.galaxyField.layerId,
        cx: origin.galaxyField.cx + dx,
        cy: origin.galaxyField.cy + dy,
      },
    });
    if (!target || !(target.passableOverride ?? target.isPassable)) {
      return null;
    }
    return manager.findOne(SpaceLocation, {
      where: { galaxyFieldId: target.id },
      relations: ['galaxyField'],
    });
  }
  if (origin.systemField) {
    const target = await manager.findOne(SystemField, {
      where: {
        starSystemId: origin.systemField.starSystemId,
        sx: origin.systemField.sx + dx,
        sy: origin.systemField.sy + dy,
      },
    });
    if (!target || !target.isPassable) return null;
    return manager.findOne(SpaceLocation, {
      where: { systemFieldId: target.id },
      relations: ['systemField'],
    });
  }
  return null;
}

/** EPS cost of one salvage action (STU parity). */
export const SALVAGE_EPS_COST = 1;

export interface EscapePodEvacuation {
  crewCount: number;
  /** STU `SpacecraftLeaver::evacuate` line for the fight information. */
  line: string;
}

/**
 * STU escape pods: spacecraft of the faction's pod class owned by "Niemand", launched with the individual
 * crew of a lost ship and landed on a colony of the crew's owner by the tick.
 */
@Injectable()
export class EscapePodService {
  private readonly logger = new Logger(EscapePodService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly colonyCrewService: ColonyCrewService,
    private readonly messagingService: MessagingService,
    private readonly runtimeState: SpacecraftRuntimeStateService = {
      initialize: () => ({}),
    } as unknown as SpacecraftRuntimeStateService,
    private readonly gameData?: GameDataService,
    @Optional() private readonly crewEnhancement?: CrewEnhancementService,
  ) {}

  /**
   * STU `SpacecraftLeaver::evacuate` inside the caller's transaction: the crew leaves in a pod; aboard a pod
   * or without pods it dies. Null when nobody is aboard. The caller persists the ship.
   */
  async launchForShip(manager: EntityManager, ship: Spacecraft): Promise<EscapePodEvacuation | null> {
    const assignments = await manager.find(CrewAssignment, {
      where: { spacecraftId: ship.id },
      order: { crewId: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (assignments.length === 0) return null;
    const shipClass = ship.shipClass ?? (await manager.findOne(ShipClassDef, { where: { id: ship.shipClassId } }));
    const crewCount = assignments.length;
    ship.crew = 0;
    if (shipClass?.category === ESCAPE_POD_CATEGORY) {
      await this.letCrewDie(manager, assignments);
      return { crewCount, line: '-- Die Rettungskapseln wurden zerstört, die Crew ist daher verstorben!' };
    }
    const pod = await launchEscapePod(manager, ship, crewCount);
    if (!pod) {
      await this.letCrewDie(manager, assignments);
      return { crewCount, line: '-- Keine Rettungskapseln vorhanden, die Crew ist daher verstorben!' };
    }
    for (const assignment of assignments) {
      assignment.spacecraftId = pod.id;
      assignment.slot = null;
    }
    await manager.save(assignments);
    return { crewCount, line: '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!' };
  }

  private async letCrewDie(manager: EntityManager, assignments: CrewAssignment[]): Promise<void> {
    // Assignments and skills go with the crew row (ON DELETE CASCADE).
    await manager.delete(Crew, { id: In(assignments.map((assignment) => assignment.crewId)) });
  }

  /** Life support failure: the ship survives, its crew leaves in a pod. */
  async evacuateLifeSupportFailure(ship: Spacecraft): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const owner = await manager.findOne(User, { where: { id: ship.userId } });
      if (!owner || owner.isNpc) return 0;
      const result = await this.launchForShip(manager, ship);
      if (!result) return 0;
      await manager.save(ship);
      return result.crewCount;
    });
  }

  /** Pods holding crew of `userId`, for the "Verschollene Crew" list. */
  async listLostCrew(userId: number): Promise<LostCrewPodDto[]> {
    const rows: Array<{ podId: number; cnt: string }> = await this.dataSource
      .getRepository(CrewAssignment)
      .createQueryBuilder('ca')
      .innerJoin(Spacecraft, 'pod', 'pod.id = ca.spacecraftId')
      .innerJoin('pod.shipClass', 'podClass')
      .select('ca.spacecraftId', 'podId')
      .addSelect('COUNT(*)', 'cnt')
      .where('ca.userId = :userId AND podClass.category = :category', { userId, category: ESCAPE_POD_CATEGORY })
      .groupBy('ca.spacecraftId')
      .getRawMany();
    if (rows.length === 0) return [];
    const pods = await this.dataSource.getRepository(Spacecraft).find({
      where: { id: In(rows.map((row) => row.podId)) },
      relations: { shipClass: true, location: { galaxyField: true, systemField: true } },
      order: { id: 'ASC' },
    });
    const counts = new Map(rows.map((row) => [row.podId, Number(row.cnt)]));
    return pods.map((pod) => {
      const location = resolveSpaceLocation(pod.location);
      return {
        podId: pod.id,
        name: pod.name,
        crewCount: counts.get(pod.id) ?? 0,
        displayName: pod.shipClass.name,
        location: location
          ? {
              scope: location.scope,
              x: location.x,
              y: location.y,
              ...(location.scope === 'SYSTEM'
                ? { systemId: location.systemId }
                : { layerId: location.layerId }),
            }
          : null,
      };
    });
  }

  /**
   * Salvages own crew aboard and transfers foreign crew to accessible posts.
   */
  async salvage(
    shipId: number,
    userId: number,
    podId: number,
  ): Promise<SpacecraftSalvagePodsResultDto> {
    const afterCommit: Array<() => void> = [];
    const result = await this.dataSource.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, {
        where: { id: shipId, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      const pod = await manager.findOne(Spacecraft, {
        where: { id: podId },
        relations: ['shipClass'],
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!pod || !isEscapePod(pod) || pod.locationId !== ship.locationId) {
        throw new BadRequestException('Rettungskapseln nicht gefunden');
      }
      if (ship.status !== SpacecraftStatus.IDLE) {
        throw new BadRequestException('Das Schiff ist nicht bereit');
      }
      const systems = this.runtimeState.initialize(ship);
      if (systems.WARPDRIVE?.active === true) {
        throw new BadRequestException('Der Hyperantrieb ist aktiviert');
      }
      if (systems.SHIELDS?.active === true) {
        throw new BadRequestException('Die Schilde sind aktiviert');
      }
      if (ship.energy < SALVAGE_EPS_COST) {
        throw new BadRequestException('Nicht genug Energie vorhanden');
      }

      const podCrew = await manager.find(CrewAssignment, {
        where: { spacecraftId: pod.id },
        order: { crewId: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const own = podCrew.filter((member) => member.userId === userId);
      const foreignCrew = podCrew.filter((member) => member.userId !== userId);
      const foreign = foreignCrew.length;
      if (!podCrew.length)
        throw new BadRequestException(
          'In den Rettungskapseln befindet sich keine Crew',
        );
      // Resolve every destination before modifying even the first assignment.
      const destinations = new Map<
        number,
        NonNullable<Awaited<ReturnType<typeof closestCrewTradePost>>>
      >();
      for (const ownerId of [
        ...new Set(foreignCrew.map((member) => member.userId)),
      ].sort((a, b) => a - b)) {
        const destination = await closestCrewTradePost(
          manager,
          ship.locationId,
          ownerId,
        );
        if (!destination)
          throw new BadRequestException(
            'Kein erreichbarer Handelsposten, an den die fremde Crew überstellt werden könnte',
          );
        destinations.set(ownerId, destination);
      }
      const aboard = await manager.count(CrewAssignment, {
        where: { spacecraftId: ship.id },
      });
      if ((ship.crewRequired ?? 0) > 0 && aboard < ship.crewRequired) {
        throw new BadRequestException('Nicht genügend Crew vorhanden');
      }
      const free = Math.max(0, ship.crewMax - aboard);
      if (free === 0 && foreign === 0) {
        throw new BadRequestException('Nicht genug Crewkapazität');
      }
      const boarding = own.slice(0, free);
      for (const member of boarding) {
        member.spacecraftId = ship.id;
        member.slot = null;
      }
      for (const member of foreignCrew) {
        member.spacecraftId = null;
        member.colonyId = null;
        member.tradePostId = destinations.get(member.userId)!.post.id;
        member.slot = null;
      }
      await manager.save([...boarding, ...foreignCrew]);
      await staffCrewPositions(manager, this.gameData, [ship.id]);
      // settleEscapePods releases pullers on its own copies; keep this one in step before saving it.
      const podEmptied = (await settleEscapePods(manager, [pod.id])) > 0;
      if (podEmptied && ship.tractoredShipId === pod.id) releaseTractorBeam(ship);
      for (const [ownerId, destination] of destinations) {
        const count = foreignCrew.filter(
          (member) => member.userId === ownerId,
        ).length;
        await this.messagingService.sendSystem(
          ownerId,
          `Die ${ship.name} hat ${count} deiner Crewmitglieder geborgen und an den Handelsposten "${destination.post.name}" (Sektor ${destination.point.x}|${destination.point.y}, Ebene ${destination.point.layerId}) überstellt.`,
          undefined,
          MessageFolder.SYSTEM,
          undefined,
          false,
          { manager, afterCommit },
        );
      }
      ship.crew = aboard + boarding.length;
      ship.energy -= SALVAGE_EPS_COST;
      await manager.save(ship);
      // STU grants only once the pods are emptied and removed.
      if (podEmptied) {
        await this.crewEnhancement?.enhanceSpacecraft(ship.id, CrewEnhancementEvent.SALVAGE_EMERGENCY_PODS, manager);
      }

      const remaining = own.length - boarding.length;
      return {
        salvaged: boarding.length,
        remaining,
        foreign,
        energy: ship.energy,
        message:
          `${boarding.length} Crewmitglieder wurden von den Rettungskapseln geborgen` +
          (remaining > 0
            ? `, ${remaining} weitere haben keinen Platz mehr an Bord`
            : '') +
          (foreign > 0
            ? `, ${foreign} fremde Crewmitglieder wurden an Handelsposten überstellt`
            : ''),
      };
    });
    for (const notify of afterCommit) notify();
    return result;
  }

  async listCrewAtTradePosts(userId: number) {
    const assignments = await this.dataSource
      .getRepository(CrewAssignment)
      .find({ where: { userId }, order: { crewId: 'ASC' } });
    const counts = new Map<number, number>();
    for (const member of assignments)
      if (member.tradePostId != null)
        counts.set(
          member.tradePostId,
          (counts.get(member.tradePostId) ?? 0) + 1,
        );
    if (!counts.size) return [];
    const posts = await this.dataSource
      .getRepository(TradePost)
      .find({ where: { id: In([...counts.keys()]) }, order: { id: 'ASC' } });
    const locations = await this.dataSource
      .getRepository(SpaceLocation)
      .find({
        where: { id: In(posts.map((post) => post.locationId)) },
        relations: CREW_LOCATION_RELATIONS,
      });
    return posts.map((post) => ({
      tradePostId: post.id,
      name: post.name,
      crewCount: counts.get(post.id) ?? 0,
      location: resolveSpaceLocation(
        locations.find((location) => location.id === post.locationId),
      ),
    }));
  }

  async listCrewOnForeignShips(userId: number) {
    return this.dataSource
      .getRepository(CrewAssignment)
      .createQueryBuilder('ca')
      .innerJoin(Spacecraft, 'ship', 'ship.id = ca.spacecraftId')
      .innerJoin('ship.shipClass', 'shipClass')
      .innerJoin(Crew, 'crew', 'crew.id = ca.crewId')
      .select('ca.crewId', 'crewId')
      .addSelect('crew.name', 'name')
      .addSelect('ship.id', 'shipId')
      .addSelect('ship.name', 'shipName')
      .where('ca.userId = :userId AND ship.userId != :userId', { userId })
      .andWhere('ship.rpgHidden = false')
      .andWhere('shipClass.category != :pod', { pod: ESCAPE_POD_CATEGORY })
      .orderBy('ca.crewId', 'ASC')
      .getRawMany<{
        crewId: number;
        name: string;
        shipId: number;
        shipName: string;
      }>();
  }

  /** Either the host dismisses foreign crew or the crew owner withdraws it. */
  async releaseForeignCrew(shipId: number, crewId: number, userId: number) {
    const afterCommit: Array<() => void> = [];
    const result = await this.dataSource.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, {
        where: { id: shipId },
        lock: { mode: 'pessimistic_write' },
      });
      const assignment = await manager.findOne(CrewAssignment, {
        where: { crewId, spacecraftId: shipId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !ship ||
        !assignment ||
        (ship.userId !== userId && assignment.userId !== userId)
      )
        throw new NotFoundException('Crewmitglied nicht gefunden');
      if (ship.userId === assignment.userId)
        throw new BadRequestException(
          'Eigene Crew kann hier nicht abgelegt werden',
        );
      const crew = await manager.findOne(Crew, { where: { id: crewId } });
      // STU `SpacecraftLeaver::leaveSpacecraft`: without pods the crewman is executed.
      const pod = await launchEscapePod(manager, ship, 1);
      if (pod) {
        assignment.spacecraftId = pod.id;
        assignment.slot = null;
        await manager.save(assignment);
      } else {
        await this.letCrewDie(manager, [assignment]);
      }
      const survival = pod ? 'in einer Rettungskapsel verlassen' : 'verlassen und wurde exekutiert';
      ship.crew = await manager.count(CrewAssignment, {
        where: { spacecraftId: ship.id },
      });
      await manager.save(ship);
      const releaseNotices = await shutdownSystemsBelowMinimumCrew(manager, [ship.id]);
      afterCommit.push(() => void sendTractorReleaseNotices(this.messagingService, releaseNotices));
      const withdrawn = userId === assignment.userId;
      await this.messagingService.sendSystem(
        withdrawn ? ship.userId : assignment.userId,
        `Crewmitglied ${crew?.name ?? crewId} hat die ${ship.name} ${survival}${withdrawn ? ' (vom Crew-Eigner abgezogen)' : ' (vom Schiffseigner abgelegt)'}.`,
        undefined,
        MessageFolder.SHIP,
        withdrawn ? spacecraftMessageTarget(ship) : undefined,
        false,
        { manager, afterCommit },
      );
      return {
        podId: pod?.id ?? null,
        message: pod
          ? 'Das Crewmitglied hat das Schiff in einer Rettungskapsel verlassen.'
          : 'Der Crewman wurde exekutiert!',
      };
    });
    for (const notify of afterCommit) notify();
    return result;
  }

  /** Tick: land crew on the colony of its owner; drop empty pods. */
  async processTick(): Promise<void> {
    const pods = await this.dataSource.getRepository(Spacecraft).find({
      select: { id: true },
      where: { shipClass: { category: ESCAPE_POD_CATEGORY } },
      order: { id: 'ASC' },
    });
    const landedByOwner = new Map<number, Map<string, number>>();
    for (const { id } of pods) {
      try {
        await this.dataSource.transaction((manager) =>
          this.landPod(manager, id, landedByOwner),
        );
      } catch (error) {
        this.logger.error(
          `Escape pod ${id} could not be processed`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    for (const [userId, byColony] of landedByOwner) {
      const total = [...byColony.values()].reduce((sum, n) => sum + n, 0);
      const detail = [...byColony]
        .map(([name, count]) => `${count} auf ${name}`)
        .join(', ');
      await this.messagingService.sendSystem(
        userId,
        `${total} deiner Crewmitglieder sind aus Rettungskapseln gelandet: ${detail}.`,
        undefined,
        MessageFolder.COLONY,
      );
    }
  }

  private async landPod(
    manager: EntityManager,
    podId: number,
    landedByOwner: Map<number, Map<string, number>>,
  ): Promise<void> {
    const pod = await manager.findOne(Spacecraft, {
      where: { id: podId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!pod) return;
    const assignments = await manager.find(CrewAssignment, {
      where: { spacecraftId: pod.id },
      order: { crewId: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (assignments.length === 0) {
      await settleEscapePods(manager, [pod.id]);
      return;
    }
    const location = await manager.findOne(SpaceLocation, {
      where: { id: pod.locationId },
      relations: ['systemField'],
    });
    const field = location?.systemField;
    if (!field) return;
    const colony = await manager.findOne(Colony, {
      where: [
        { systemFieldId: field.id },
        { starSystemId: field.starSystemId, posX: field.sx, posY: field.sy },
      ],
      relations: ['fields', 'changeable'],
    });
    if (!colony || colony.userId == null) return;

    const own = assignments.filter(
      (assignment) => assignment.userId === colony.userId,
    );
    const colonyCrew = await manager.find(CrewAssignment, {
      where: { colonyId: colony.id },
      lock: { mode: 'pessimistic_write' },
    });
    const free = Math.max(
      0,
      (await this.colonyCrewService.getLocalCrewLimit(colony)) -
        colonyCrew.length,
    );
    const landing = own.slice(0, free);
    if (landing.length === 0) return;

    for (const assignment of landing) {
      assignment.spacecraftId = null;
      assignment.slot = null;
      assignment.colonyId = colony.id;
    }
    await manager.save(landing);
    await manager.update(
      ColonyChangeable,
      { colonyId: colony.id },
      { trainedCrew: colonyCrew.length + landing.length },
    );
    await settleEscapePods(manager, [pod.id]);

    const byColony = landedByOwner.get(colony.userId) ?? new Map();
    byColony.set(
      colony.name,
      (byColony.get(colony.name) ?? 0) + landing.length,
    );
    landedByOwner.set(colony.userId, byColony);
  }
}
