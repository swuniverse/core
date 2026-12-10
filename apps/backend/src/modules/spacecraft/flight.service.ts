import { Inject, Injectable, NotFoundException, BadRequestException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, QueryFailedError, Repository } from 'typeorm';
import { lockFleetParticipants } from './fleet-lock';
import { applyMovementState, assertMovementState, captureMovementState, captureMovementOriginals, refreshMovementFields, type MovementOriginals } from './movement-state';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';
import { isSpacecraftDestroyed } from './spacecraft-status.util';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { Fleet } from './entities/fleet.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { LayerKnowledgeService } from '../starmap/layer-knowledge.service';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ShipClassService } from './ship-class.service';
import { SpacecraftCrewService } from './spacecraft-crew.service';
import { isCoolingDown, SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { GameGateway } from '../websocket/game.gateway';
import { type MovementResultDto, WsEventType, type CombatReportDto } from '@swuniverse/shared';
import { Colony } from '../colony/entities/colony.entity';
import { MessagingService, type TransactionalNotifications } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { assertSpacecraftNotInStandby } from './spacecraft-mode.util';
import { resolveSpacecraftField, sameSpacecraftLocation, spacecraftSectorString } from './spacecraft-field';
import {
  releaseTractorBeam,
  sendTractorReleaseNotices,
  tractorReleaseNotice,
  type TractorReleaseNotice,
} from './tractor-beam-release';
import { FLOWN_FIELDS_EVENT } from '../statistics/statistic-events';
import { StatisticsService } from '../statistics/statistics.service';
import { FlightSignatureService } from './flight-signature.service';
import type { FlightDirection } from './entities/flight-signature.entity';
import {
  FlightConsequencePipeline,
  type FlightConsequenceField,
} from './flight-consequence-pipeline';
import { DOCK_EPS_COST } from './docking.constants';
import { FieldTransitionExecutor, type FieldCoordinate } from './field-transition-executor';
import { ORBIT_ORDER_LIFECYCLE, type OrbitOrderLifecyclePort } from './orbit-order-lifecycle.port';
import { SpacecraftService } from './spacecraft.service';

/** Ship after a field-by-field flight and how the flight ended. */
export interface SpacecraftMovement {
  ship: Spacecraft;
  movement: MovementResultDto;
}

/** Where a flight goes: field by field to a target, or through a system's edge. */
export type FlightOrder =
  | { route: 'SYSTEM' | 'GALAXY'; x: number; y: number }
  | { route: 'ENTER_SYSTEM' | 'LEAVE_SYSTEM' };
type FieldFlightOrder = Extract<FlightOrder, { x: number }>;
type PassageOrder = Exclude<FlightOrder, FieldFlightOrder>;
type PassageResult = Spacecraft & { combatReports?: CombatReportDto[] };

type Position = NonNullable<ReturnType<typeof resolveSpacecraftField>>;
type SystemPosition = Extract<Position, { scope: 'SYSTEM' }>;
type GalaxyPosition = Extract<Position, { scope: 'GALAXY' }>;
type Direction = NonNullable<Spacecraft['lastGalaxyFlightDirection']>;

interface RouteRules {
  startsIn: 'SYSTEM' | 'GALAXY';
  drive: 'SUBLIGHT_DRIVE' | 'WARPDRIVE';
  action: string;
  wrongStart: string;
  inCombat: string;
}

const ROUTES: Record<FlightOrder['route'], RouteRules> = {
  SYSTEM: {
    startsIn: 'SYSTEM',
    drive: 'SUBLIGHT_DRIVE',
    action: 'dem Flug',
    wrongStart: 'Das Schiff befindet sich nicht in einem System. Nutze den Galaxieflug.',
    inCombat: 'Während eines Kampfes ist keine Navigation möglich',
  },
  GALAXY: {
    startsIn: 'GALAXY',
    drive: 'WARPDRIVE',
    action: 'dem Flug',
    wrongStart: 'Das Schiff befindet sich in einem System. Verlasse zuerst das System.',
    inCombat: 'Während eines Kampfes ist kein Flug möglich',
  },
  ENTER_SYSTEM: {
    startsIn: 'GALAXY',
    drive: 'SUBLIGHT_DRIVE',
    action: 'dem Systemeintritt',
    wrongStart: 'Das Schiff befindet sich bereits in einem System',
    inCombat: 'Während eines Kampfes kann kein System angeflogen werden',
  },
  LEAVE_SYSTEM: {
    startsIn: 'SYSTEM',
    drive: 'WARPDRIVE',
    action: 'dem Systemaustritt',
    wrongStart: 'Das Schiff befindet sich nicht in einem System',
    inCombat: 'Während eines Kampfes kann das System nicht verlassen werden',
  },
};

/** A running flight; the leader changes when it is destroyed (STU `ChangeFleetLeader`). */
interface Flight {
  leader: Spacecraft;
  /** The ship that started the flight; only it holds a tractor beam. */
  puller: Spacecraft;
  participants: Spacecraft[];
  towed: Spacecraft | null;
  /** Fleet members that cannot fly; they leave the fleet with the first field. */
  leftBehind: Array<{ member: Spacecraft; reason: string }>;
  originals: MovementOriginals;
}

interface FlightStep {
  field: FlightConsequenceField;
  destination: SpaceLocation | null;
  direction: Direction;
  /** Galaxy coordinate whose surroundings the leader explores. */
  discover?: { layerId: number; x: number; y: number };
}

/** Moves a player's ship, its fleet and a towed ship along a flight route. */
@Injectable()
export class FlightService {
  constructor(
    private readonly spacecraft: SpacecraftService,
    private readonly dataSource: DataSource,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(SpacecraftModule)
    private readonly moduleRepo: Repository<SpacecraftModule>,
    @InjectRepository(Fleet)
    private readonly fleetRepo: Repository<Fleet>,
    @InjectRepository(StarSystem)
    private readonly systemRepo: Repository<StarSystem>,
    @InjectRepository(GalaxyField)
    private readonly galaxyFieldRepo: Repository<GalaxyField>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    private readonly shipClassService: ShipClassService,
    private readonly spacecraftCrewService: SpacecraftCrewService,
    private readonly spacecraftRuntimeStateService: SpacecraftRuntimeStateService,
    private readonly gameGateway: GameGateway,
    private readonly messagingService: MessagingService,
    private readonly statisticsService: StatisticsService,
    private readonly flightSignatureService: FlightSignatureService,
    private readonly flightConsequencePipeline: FlightConsequencePipeline,
    private readonly fieldTransitionExecutor: FieldTransitionExecutor,
    private readonly layerKnowledgeService: LayerKnowledgeService,
    @Optional()
    @Inject(ORBIT_ORDER_LIFECYCLE)
    private readonly orbitOrders?: OrbitOrderLifecyclePort,
  ) {}

  /**
   * Flies a player's ship with its fleet and a towed ship. Every entered field
   * commits on its own; a flight that enters none changes nothing.
   */
  async fly(shipId: number, userId: number, order: FieldFlightOrder): Promise<SpacecraftMovement>;
  async fly(shipId: number, userId: number, order: PassageOrder): Promise<PassageResult>;
  async fly(
    shipId: number,
    userId: number,
    order: FlightOrder,
  ): Promise<SpacecraftMovement | PassageResult> {
    const rules = ROUTES[order.route];
    const ship = await this.spacecraft.findOne(shipId, userId);
    await this.assertNoOrbitOrderFlightLock(shipId);
    const originals = captureMovementOriginals(ship);
    if (ship.kind === 'STATION')
      throw new BadRequestException('Stationen können nicht fliegen');
    await this.assertFleetLeader(ship, userId);
    const start = resolveSpacecraftField(ship);
    assertSpacecraftNotInStandby(ship, rules.action);
    await this.assertNotTractored(ship);
    if (ship.status === SpacecraftStatus.IN_COMBAT)
      throw new BadRequestException(rules.inCombat);
    if (ship.status === SpacecraftStatus.DESTROYED)
      throw new BadRequestException('Das Schiff ist zerstört');
    if (start?.scope !== rules.startsIn)
      throw new BadRequestException(rules.wrongStart);
    if (order.route === 'LEAVE_SYSTEM' && ship.status !== SpacecraftStatus.IDLE)
      throw new BadRequestException('Das Schiff muss angedockt sein, um das System zu verlassen');
    await this.assertEnoughCrew(ship);
    this.activateDriveForFlight(ship, rules.drive);
    this.assertSystemsForFlight(ship, rules.drive);

    if (start.scope === 'SYSTEM') {
      const system = await this.systemRepo.findOne({ where: { id: start.systemId } });
      if (!system) throw new NotFoundException('Aktuelles Sternensystem nicht gefunden');
      return order.route === 'SYSTEM'
        ? this.flySystem(ship, originals, start, system, order)
        : this.leaveSystem(ship, originals, system);
    }
    return order.route === 'GALAXY'
      ? this.flyGalaxy(ship, originals, start, order)
      : this.enterSystem(ship, originals, start);
  }

  /** In-system impulse flight: ship-class EPS per entered field. */
  private flySystem(
    ship: Spacecraft,
    originals: MovementOriginals,
    start: SystemPosition,
    system: StarSystem,
    target: FieldCoordinate,
  ): Promise<SpacecraftMovement> {
    if (target.x < 1 || target.x > system.maxX || target.y < 1 || target.y > system.maxY) {
      throw new BadRequestException(
        `Ziel außerhalb des Systems. Systemgröße: ${system.maxX}x${system.maxY}`,
      );
    }
    return this.flyFields<SystemField>(ship, originals, start, target, {
      drive: 'SUBLIGHT_DRIVE',
      resource: 'energy',
      exhausted: 'Nicht genügend EPS für die Navigation',
      findField: (x, y) =>
        this.systemFieldRepo.findOne({ where: { starSystemId: start.systemId, sx: x, sy: y } }),
      findLocation: (field) => this.findLocationBySystemField(field.id),
    });
  }

  /** Galaxy-map flight: 1 hyperdrive point per entered field. */
  private flyGalaxy(
    ship: Spacecraft,
    originals: MovementOriginals,
    start: GalaxyPosition,
    target: FieldCoordinate,
  ): Promise<SpacecraftMovement> {
    return this.flyFields<GalaxyField>(ship, originals, start, target, {
      drive: 'WARPDRIVE',
      resource: 'warpdrive',
      exhausted: 'Nicht genügend Hyperantriebsladung für den Galaxieflug',
      layerId: start.layerId,
      findField: (x, y) =>
        this.galaxyFieldRepo.findOne({ where: { layerId: start.layerId, cx: x, cy: y } }),
      findLocation: (field) => this.spacecraft.findLocationByGalaxyField(field.id),
    });
  }

  private async flyFields<TField extends GalaxyField | SystemField>(
    ship: Spacecraft,
    originals: MovementOriginals,
    start: SystemPosition | GalaxyPosition,
    target: FieldCoordinate,
    route: {
      drive: RouteRules['drive'];
      resource: 'energy' | 'warpdrive';
      exhausted: string;
      /** Galaxy layer explored on the way. */
      layerId?: number;
      findField(x: number, y: number): Promise<TField | null>;
      findLocation(field: TField): Promise<SpaceLocation | null>;
    },
  ): Promise<SpacecraftMovement> {
    this.assertBlindFlightDistance(
      this.spacecraftRuntimeStateService.initialize(ship),
      Math.abs(target.x - start.x) + Math.abs(target.y - start.y),
    );
    const shipClass = await this.shipClassService.findById(ship.shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    const flight = await this.gatherFleet(ship, originals, route.drive);
    const { flightCost, releaseNotice } = await this.prepareTowing(flight, shipClass, route.resource);
    const direction = this.directionFromMove(start.x, start.y, target.x, target.y);
    const { layerId } = route;
    if (layerId != null) {
      for (const member of flight.participants) member.lastGalaxyFlightDirection = direction;
    }
    const alive = () => flight.participants.filter((member) => !isSpacecraftDestroyed(member));

    const result = await this.fieldTransitionExecutor.execute<TField>({
      start: { x: start.x, y: start.y },
      target: { x: target.x, y: target.y },
      resolveField: (x, y) => route.findField(x, y),
      isPassable: (field) => field.isPassable,
      participants: flight.participants.map((member) => ({
        id: member.id,
        canPay: () => member[route.resource] >= flightCost(member),
        pay: () => {
          member[route.resource] -= flightCost(member);
        },
        isDestroyed: () => isSpacecraftDestroyed(member),
      })),
      enter: async (field, coordinate) => {
        await this.enterField(flight, {
          field,
          destination: await route.findLocation(field),
          direction,
          discover: layerId != null ? { layerId, ...coordinate } : undefined,
        });
        await this.statisticsService.countEvent(FLOWN_FIELDS_EVENT);
      },
      reactionContext: (field, coordinate) => ({
        scope: start.scope,
        fieldId: field.id,
        coordinate,
        leader: flight.leader,
        participants: alive(),
      }),
      refreshParticipants: () =>
        this.refreshMovementParticipants(flight.participants, originals, flight, flight.towed),
    });
    if (result.completedSteps === 0 && result.stopReason === 'INSUFFICIENT_ENERGY') {
      throw new BadRequestException(route.exhausted);
    }
    // The broken beam is persisted with the first entered field.
    if (releaseNotice && result.completedSteps > 0)
      await sendTractorReleaseNotices(this.messagingService, [releaseNotice]);
    // Every participant may have been destroyed and removed.
    if (isSpacecraftDestroyed(flight.leader)) return { ship: flight.leader, movement: result };
    const leader = await this.spacecraft.findOne(flight.leader.id, ship.userId);
    if (result.completedSteps > 0) {
      await this.reportTowedShip(
        leader,
        flight.towed,
        (name) => `Die ${name} wurde via Traktorstrahl bis ${spacecraftSectorString(leader)} mitgezogen`,
      );
    }
    return { ship: leader, movement: result };
  }

  private async enterSystem(
    ship: Spacecraft,
    originals: MovementOriginals,
    start: GalaxyPosition,
  ): Promise<PassageResult> {
    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId: start.layerId, cx: start.x, cy: start.y },
    });
    if (!galaxyField?.starSystemId) {
      throw new BadRequestException('An dieser Position gibt es kein Sternensystem');
    }
    const system = await this.systemRepo.findOne({ where: { id: galaxyField.starSystemId } });
    if (!system) throw new NotFoundException('Sternensystem nicht gefunden');
    const field = await this.findSystemEntryField(system, ship.lastGalaxyFlightDirection);
    const flight = await this.gatherFleet(ship, originals, 'SUBLIGHT_DRIVE');
    for (const member of flight.participants) {
      const systems = this.spacecraftRuntimeStateService.initialize(member);
      if (systems.WARPDRIVE) systems.WARPDRIVE.active = false;
      member.runtimeSystems = systems;
    }
    return this.passSystemEdge(
      flight,
      field,
      await this.findLocationBySystemField(field.id),
      (name) => `Die ${name} wurde mit in das System gezogen`,
    );
  }

  private async leaveSystem(
    ship: Spacecraft,
    originals: MovementOriginals,
    system: StarSystem,
  ): Promise<PassageResult> {
    const field = await this.galaxyFieldRepo.findOne({
      where: { layerId: system.layerId, cx: system.cx, cy: system.cy },
    });
    if (!field) throw new NotFoundException('Position nicht gefunden');
    const flight = await this.gatherFleet(ship, originals, 'WARPDRIVE');
    return this.passSystemEdge(
      flight,
      field,
      await this.spacecraft.findLocationByGalaxyField(field.id),
      (name) => `Die ${name} wurde mit aus dem System gezogen`,
    );
  }

  /** STU passes a system's edge on a normal flight route: the beam tows along and alerts react. */
  private async passSystemEdge(
    flight: Flight,
    field: FlightConsequenceField,
    destination: SpaceLocation | null,
    towedText: (name: string) => string,
  ): Promise<PassageResult> {
    const ship = flight.leader;
    flight.towed = await this.loadTowedShip(ship, flight.originals);
    await this.enterField(flight, {
      field,
      destination,
      direction: ship.lastGalaxyFlightDirection ?? 'TOP',
    });
    await this.reportTowedShip(ship, flight.towed, towedText);
    return this.spacecraft.reactInPlace(ship, flight.participants);
  }

  /** Undocks the ship and every fleet member that can fly along. */
  private async gatherFleet(
    ship: Spacecraft,
    originals: MovementOriginals,
    drive: RouteRules['drive'],
  ): Promise<Flight> {
    this.undockForFlight(ship);
    const { movable, blocked } = await this.prepareFleetMembers(
      ship,
      ship.userId,
      (member) => {
        originals.set(member, captureMovementState(member));
        this.activateDriveForFlight(member, drive);
        this.assertSystemsForFlight(member, drive);
        this.undockForFlight(member);
      },
      originals,
    );
    return {
      leader: ship,
      puller: ship,
      participants: [ship, ...movable],
      towed: null,
      leftBehind: blocked,
      originals,
    };
  }

  /**
   * STU flight lock: the leader of a fleet holding a colony orbit order stays
   * in orbit. Early check before a flight changes anything; the binding check
   * runs again under the fleet lock in `lockParticipants`.
   */
  private async assertNoOrbitOrderFlightLock(
    shipId: number,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<void> {
    const lifecycle = this.orbitOrders?.lifecycle;
    if (!lifecycle) return;
    const ship = await manager.findOneBy(Spacecraft, { id: shipId });
    if (ship?.fleetId == null) return;
    const fleet = await manager.findOneBy(Fleet, { id: ship.fleetId });
    if (fleet?.leaderId !== shipId) return;
    const reason = await lifecycle.flightBlockReason(manager, fleet.id);
    if (reason) throw new BadRequestException(reason);
  }

  private async assertEnoughCrew(ship: Spacecraft): Promise<void> {
    if (!(await this.spacecraftCrewService.hasEnoughCrew(ship))) {
      throw new BadRequestException('Nicht genügend Crew');
    }
  }

  private async assertNotTractored(ship: Spacecraft): Promise<void> {
    const tractor = await this.shipRepo.findOneBy({ tractoredShipId: ship.id });
    if (tractor) {
      throw new BadRequestException(
        `Die ${ship.name ?? 'Schiff'} wird von einem Traktorstrahl gehalten`,
      );
    }
  }

  /** The towed ship of a flight; it may belong to another player (sc-WP-TRACT-1b). */
  private async loadTowedShip(
    ship: Spacecraft,
    originals: Map<Spacecraft, ReturnType<typeof captureMovementState>>,
  ): Promise<Spacecraft | null> {
    if (!ship.tractoredShipId) return null;
    const towed = await this.spacecraft.loadShip({ id: ship.tractoredShipId });
    originals.set(towed, captureMovementState(towed));
    return towed;
  }

  /** STU `ShipMovementInformationAdder::pulledTractoredShip` for a beam that still holds the ship. */
  private async reportTowedShip(
    puller: Spacecraft,
    towed: Spacecraft | null | undefined,
    text: (name: string) => string,
  ): Promise<void> {
    if (!towed || puller.tractoredShipId !== towed.id || isSpacecraftDestroyed(towed)) return;
    await this.messagingService.sendFromPlayer(puller.userId, towed.userId, text(towed.name), MessageFolder.SHIP);
  }

  /**
   * STU `TractorConsequence`: the towed ship follows the puller, which pays
   * both flight costs; the beam breaks before departure if it cannot.
   */
  private async prepareTowing(
    flight: Flight,
    shipClass: { flightEnergyCost: number },
    resource: 'energy' | 'warpdrive',
  ) {
    const ship = flight.puller;
    const tractoredShip = await this.loadTowedShip(ship, flight.originals);
    flight.towed = tractoredShip;
    let releaseNotice: TractorReleaseNotice | null = null;
    const tractoredShipClass = tractoredShip
      ? await this.shipClassService.findById(tractoredShip.shipClassId)
      : null;
    // In-system flight pays class EPS per field; hyperspace flight pays 1
    // hyperdrive point per field (towed ship included).
    const classCost = (cls: { flightEnergyCost: number }) =>
      resource === 'warpdrive' ? 1 : cls.flightEnergyCost;
    if (
      tractoredShip &&
      tractoredShipClass &&
      ship[resource] < classCost(shipClass) + classCost(tractoredShipClass)
    ) {
      releaseTractorBeam(ship);
      releaseNotice = tractorReleaseNotice(ship, tractoredShip);
    }
    const flightCost = (member: Spacecraft) =>
      classCost(shipClass) +
      (member === ship && ship.tractoredShipId && tractoredShipClass
        ? classCost(tractoredShipClass)
        : 0);
    return { flightCost, releaseNotice };
  }

  /**
   * After losses or a reaction (alert combat) changed moving ships: destroyed
   * ones drop out of the flight and the fleet expectation, survivors continue
   * with their persisted damage as the new original state. A destroyed leader
   * is replaced by the fleet's new leader chosen on destruction.
   */
  private async refreshMovementParticipants(
    participants: Spacecraft[],
    originals: MovementOriginals,
    flight: { leader: Spacecraft },
    towed?: Spacecraft | null,
  ): Promise<void> {
    // The alert reaction attacks a towed ship on its own (STU ShipMover).
    if (towed) await this.refreshMovementParticipants([towed], originals, { leader: towed });
    const rows = await this.shipRepo.findBy({
      id: In(participants.map((member) => member.id)),
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    for (const member of participants) {
      if (isSpacecraftDestroyed(member) && !originals.has(member)) continue;
      const row = byId.get(member.id);
      if (!row || row.status === SpacecraftStatus.DESTROYED) {
        member.status = SpacecraftStatus.DESTROYED;
        originals.delete(member);
        if (originals.fleet) {
          originals.fleet.memberIds = originals.fleet.memberIds.filter(
            (id) => id !== member.id,
          );
          originals.fleet.memberLocations.delete(member.id);
        }
        continue;
      }
      refreshMovementFields(member, row);
      if (originals.get(member)?.modules) {
        member.modules = await this.moduleRepo.find({
          where: { spacecraftId: member.id },
          order: { id: 'ASC' },
        });
      }
      originals.set(member, captureMovementState(member));
    }
    if (!isSpacecraftDestroyed(flight.leader)) return;
    const survivors = participants
      .filter((member) => !isSpacecraftDestroyed(member))
      .sort((a, b) => a.id - b.id);
    if (!survivors.length) return;
    const fleet = originals.fleet
      ? await this.fleetRepo.findOneBy({ id: originals.fleet.id })
      : null;
    flight.leader =
      survivors.find((member) => member.id === fleet?.leaderId) ?? survivors[0];
    if (originals.fleet) {
      if (fleet) originals.fleet.leaderId = fleet.leaderId;
      else originals.fleet = null;
    }
  }

  /**
   * One field, all or nothing: departure, position, trace and arrival commit
   * together. Alert reactions follow, they fight in their own transactions.
   */
  private async enterField(flight: Flight, step: FlightStep): Promise<void> {
    const { originals, towed } = flight;
    const { field, destination, direction, discover } = step;
    const moving = flight.participants.filter((member) => !isSpacecraftDestroyed(member));
    const carried =
      towed && flight.puller.tractoredShipId && !isSpacecraftDestroyed(flight.puller) && !isSpacecraftDestroyed(towed)
        ? [towed]
        : [];
    const left = resolveSpacecraftField(flight.leader);
    const origins = new Map(moving.map((member) => [member.id, member.location]));
    for (const member of moving) {
      this.setCurrentLocation(member, destination);
      member.status = SpacecraftStatus.IDLE;
    }
    for (const target of carried) this.setCurrentLocation(target, destination);
    // A towed ship may also fly as a fleet member; then its own flight counts.
    const own = new Map(moving.map((member) => [member.id, member]));
    const towedOnly = carried.filter((target) => !own.has(target.id));

    const afterCommit: Array<() => void> = [];
    const rows = await this.dataSource
      .transaction('READ COMMITTED', async (manager) => {
        const transaction = { manager, afterCommit };
        const locked = await this.lockParticipants(manager, flight, moving, carried);
        for (const { member, reason } of flight.leftBehind) {
          await manager.update(Spacecraft, member.id, { fleetId: null });
          afterCommit.push(() =>
            this.gameGateway.emitToUser(member.userId, WsEventType.SPACECRAFT_EVENT, {
              shipId: member.id,
              type: 'FLEET_MEMBER_LEFT_BEHIND',
              detail: `${member.name} hat die Flotte verlassen: ${reason}`,
            }),
          );
        }
        const rowsOf = (ships: Spacecraft[]) =>
          ships.map((member) => {
            const row = locked.get(member.id)!;
            applyMovementState(row, member);
            return row;
          });
        const ownRows = rowsOf([...own.values()]);
        const towedRows = rowsOf(towedOnly);
        for (const row of [...ownRows, ...towedRows]) {
          await this.flightConsequencePipeline.onDeparture(row, transaction);
          await manager.save(row);
        }
        for (const row of ownRows) {
          await this.flightSignatureService.createMovement(
            row,
            origins.get(row.id) ?? null,
            row.location,
            this.flightDirection(direction),
            manager,
          );
          if (discover) {
            await this.layerKnowledgeService.markKnown(row.userId, discover.layerId, new Date(), manager);
          }
        }
        if (discover) {
          await this.spacecraft.discoverGalaxyAroundShip(
            flight.leader,
            discover.layerId,
            discover.x,
            discover.y,
            'FLIGHT',
            manager,
          );
        }
        for (const row of ownRows) await this.arrive(row, field, transaction, false);
        // The beam breaks when its puller is lost.
        if (!isSpacecraftDestroyed(locked.get(flight.puller.id) ?? flight.puller)) {
          for (const row of towedRows) await this.arrive(row, field, transaction, true);
        }
        return locked;
      })
      .catch((error: unknown) => {
        if (error instanceof QueryFailedError && error.driverError.code === '55P03') {
          throw new BadRequestException('Bewegungszustand ist gesperrt; bitte erneut versuchen');
        }
        throw error;
      });

    for (const member of [...moving, ...carried]) {
      applyMovementState(member, rows.get(member.id)!);
      originals.set(member, captureMovementState(member));
      if (originals.fleet?.memberLocations.has(member.id)) {
        originals.fleet.memberLocations.set(member.id, member.locationId);
      }
    }
    if (originals.fleet) {
      const gone = new Set(flight.leftBehind.map(({ member }) => member.id));
      originals.fleet.memberIds = originals.fleet.memberIds.filter((id) => !gone.has(id));
      for (const id of gone) originals.fleet.memberLocations.delete(id);
    }
    flight.leftBehind = [];
    // Losing the towed ship released the beam of its puller.
    if (towedOnly.some(isSpacecraftDestroyed)) {
      await this.refreshMovementParticipants(flight.participants, originals, flight);
    }

    for (const notify of afterCommit) notify();
    // Fleet before ship is the lock order, so this cannot join the step's transaction.
    for (const target of carried) await this.cancelTowedOrbitOrder(target);
    await this.emitOrbitUpdates(left, resolveSpacecraftField(flight.leader));
  }

  private async arrive(
    ship: Spacecraft,
    field: FlightConsequenceField,
    transaction: TransactionalNotifications,
    towed: boolean,
  ): Promise<void> {
    await this.flightConsequencePipeline.onEnterField(ship, field, transaction, { towed });
    // A destroyed ship is already removed; saving would recreate it.
    if (!isSpacecraftDestroyed(ship)) await transaction.manager.save(ship);
  }

  /**
   * Locks every ship of the step and refuses a state that changed since the
   * flight was prepared. Returns the locked rows by ship id.
   */
  private async lockParticipants(
    manager: EntityManager,
    { leader, originals }: Flight,
    participants: Spacecraft[],
    carried: Spacecraft[],
  ): Promise<Map<number, Spacecraft>> {
    const aliases = [...new Set([...participants, ...carried])];
    const {
      ship: currentLeader,
      fleet,
      members,
    } = await lockFleetParticipants(manager, leader.userId, leader.id);
    // This bounded extra set uses NOWAIT too; never wait ship-first or chase another fleet.
    let carriedRows: Spacecraft[] = [];
    if (carried.length) {
      carriedRows = await manager
        .createQueryBuilder(Spacecraft, 'ship')
        .where({ id: In(carried.map((member) => member.id)) })
        .orderBy('ship.id', 'ASC')
        .setLock('pessimistic_write')
        .setOnLocked('nowait')
        .getMany();
    }
    if (
      await manager.findOneBy(Spacecraft, { tractoredShipId: leader.id })
    ) {
      throw new BadRequestException(
        'Bewegungszustand ist veraltet; bitte erneut versuchen',
      );
    }
    // STU flight lock under the fleet lock: exactly one of a flight and
    // an orbit order start of the same fleet wins.
    if (fleet && fleet.leaderId === leader.id) {
      const blocked = await this.orbitOrders?.lifecycle?.flightBlockReason(
        manager,
        fleet.id,
      );
      if (blocked) throw new BadRequestException(blocked);
    }
    const expectedFleet = originals.fleet;
    if (
      fleet
        ? !expectedFleet ||
          fleet.id !== expectedFleet.id ||
          fleet.leaderId !== expectedFleet.leaderId ||
          fleet.isFixed !== expectedFleet.isFixed ||
          members.length !== expectedFleet.memberIds.length ||
          members.some(
            (member, index) =>
              member.id !== expectedFleet.memberIds[index] ||
              member.locationId !==
                expectedFleet.memberLocations.get(member.id),
          )
        : expectedFleet !== null
    ) {
      throw new BadRequestException(
        'Bewegungszustand ist veraltet; bitte erneut versuchen',
      );
    }
    const currentRows = new Map<number, Spacecraft>();
    for (const member of aliases) {
      const current =
        currentRows.get(member.id) ??
        (member.id === leader.id
          ? currentLeader
          : [...members, ...carriedRows].find(
              (row) => row.id === member.id,
            ));
      if (!current || current.status === SpacecraftStatus.DESTROYED) {
        throw new BadRequestException('Das Schiff ist zerstört');
      }
      const original = originals.get(member);
      if (!original) throw new Error('Movement original state missing');
      if (original.modules) {
        current.modules = await manager
          .createQueryBuilder(SpacecraftModule, 'module')
          .where({ spacecraftId: current.id })
          .orderBy('module.id', 'ASC')
          .setLock('pessimistic_write')
          .setOnLocked('nowait')
          .getMany();
      }
      assertMovementState(current, original);
      currentRows.set(member.id, current);
      const assigned = await manager.count(CrewAssignment, {
        where: { spacecraftId: member.id },
      });
      if (
        participants.includes(member) &&
        assigned < Math.max(0, current.crewRequired)
      ) {
        throw new BadRequestException(
          'Bewegungszustand ist veraltet; bitte erneut versuchen',
        );
      }
    }
    return currentRows;
  }

  private activateDriveForFlight(
    ship: Spacecraft,
    systemKey: RouteRules['drive'],
  ): void {
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const drive = systems[systemKey];
    if (!drive) {
      throw new BadRequestException(
        systemKey === 'WARPDRIVE'
          ? 'Kein Hyperantrieb installiert'
          : 'Kein Impulsantrieb installiert',
      );
    }
    if (drive.integrity <= 0) {
      throw new BadRequestException(
        systemKey === 'WARPDRIVE'
          ? 'Hyperantrieb zerstört'
          : 'Impulsantrieb zerstört',
      );
    }
    if (isCoolingDown(drive)) {
      throw new BadRequestException(
        systemKey === 'WARPDRIVE'
          ? 'Hyperantrieb kühlt noch ab'
          : 'Impulsantrieb kühlt noch ab',
      );
    }
    if (drive.active) return;
    systems[systemKey] = { ...drive, active: true };
    ship.runtimeSystems = systems;
  }

  private assertBlindFlightDistance(
    systems: ReturnType<SpacecraftRuntimeStateService['initialize']>,
    distance: number,
  ): void {
    if (systems?.LONG_RANGE_SENSORS?.active === false && distance !== 1) {
      throw new BadRequestException(
        'Ohne Langstreckensensoren ist nur ein benachbartes Feld erreichbar',
      );
    }
  }

  private directionFromMove(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
  ): NonNullable<Spacecraft['lastGalaxyFlightDirection']> {
    if (toY < fromY) return 'TOP';
    if (toY > fromY) return 'BOTTOM';
    return toX > fromX ? 'RIGHT' : 'LEFT';
  }

  private flightDirection(
    direction: NonNullable<Spacecraft['lastGalaxyFlightDirection']>,
  ): FlightDirection {
    return {
      TOP: 'NORTH',
      RIGHT: 'EAST',
      BOTTOM: 'SOUTH',
      LEFT: 'WEST',
    }[direction] as FlightDirection;
  }

  private async findSystemEntryField(
    system: StarSystem,
    direction: Spacecraft['lastGalaxyFlightDirection'],
  ): Promise<SystemField> {
    const entryDirection =
      direction ??
      (['TOP', 'BOTTOM', 'LEFT', 'RIGHT'] as const)[
        Math.floor(Math.random() * 4)
      ];
    const fields = await this.systemFieldRepo.find({
      where: { starSystemId: system.id, isPassable: true },
    });
    const edgeFields = fields.filter((field) => {
      switch (entryDirection) {
        case 'TOP':
          return field.sy === system.maxY;
        case 'BOTTOM':
          return field.sy === 1;
        case 'LEFT':
          return field.sx === system.maxX;
        case 'RIGHT':
          return field.sx === 1;
        default:
          return false;
      }
    });
    const candidates = edgeFields.length > 0 ? edgeFields : fields;
    if (candidates.length === 0)
      throw new BadRequestException(
        'Kein passierbares Eintrittsfeld im System',
      );
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private assertSystemsForFlight(ship: Spacecraft, drive: RouteRules['drive']): void {
    if (this.spacecraftRuntimeStateService.getSystems(ship)[drive]?.active === true) return;
    throw new BadRequestException(drive === 'WARPDRIVE' ? 'Hyperantrieb offline' : 'Sublight drive offline');
  }

  private async emitOrbitUpdates(
    ...fields: Array<ReturnType<typeof resolveSpacecraftField>>
  ): Promise<void> {
    const systemFields = fields.filter(
      (
        field,
      ): field is Extract<NonNullable<typeof field>, { scope: 'SYSTEM' }> =>
        field?.scope === 'SYSTEM',
    );
    const colonies = await Promise.all(
      systemFields.map((field) =>
        this.dataSource.getRepository(Colony).findOne({
          where: {
            starSystemId: field.systemId,
            posX: field.x,
            posY: field.y,
            isAbandoned: false,
          },
        }),
      ),
    );
    for (const colony of colonies) {
      if (!colony?.userId) continue;
      this.gameGateway.emitToUser(colony.userId, WsEventType.COLONY_UPDATED, {
        colonyId: colony.id,
        reason: 'SPACECRAFT_LOCATION_CHANGED',
      });
    }
  }

  /** A docked ship leaves its station when a flight starts; the undocking costs 1 EPS (STU `DockConsequence`). */
  private undockForFlight(ship: Spacecraft): void {
    if (ship.dockedAtId == null) return;
    if (ship.energy < DOCK_EPS_COST) {
      throw new BadRequestException(
        `${ship.name} konnte wegen Energiemangels nicht abgedockt werden`,
      );
    }
    ship.energy -= DOCK_EPS_COST;
    ship.dockedAtId = null;
    ship.dockedAt = null;
  }

  private async assertFleetLeader(
    ship: Spacecraft,
    userId: number,
  ): Promise<Fleet | null> {
    if (!ship.fleetId) return null;
    const fleet = await this.spacecraft.requireFleet(userId, ship.fleetId);
    if (fleet.leaderId !== ship.id) {
      throw new BadRequestException(
        'Nur der Flottenführer kann die Flotte bewegen',
      );
    }
    return fleet;
  }

  private async prepareFleetMembers(
    leader: Spacecraft,
    userId: number,
    validate: (member: Spacecraft) => void,
    originals: MovementOriginals,
  ): Promise<{ movable: Spacecraft[]; blocked: Flight['leftBehind'] }> {
    if (!leader.fleetId) return { movable: [], blocked: [] };
    return this.dataSource.transaction(async (manager) => {
      const {
        fleet,
        ship: currentLeader,
        members,
      } = await lockFleetParticipants(manager, userId, leader.id);
      if (
        currentLeader.fleetId !== leader.fleetId ||
        currentLeader.locationId !== leader.locationId
      ) {
        throw new BadRequestException(
          'Flottenzustand hat sich geändert; bitte erneut versuchen',
        );
      }
      if (currentLeader.status === SpacecraftStatus.DESTROYED) {
        throw new BadRequestException('Das Schiff ist zerstört');
      }
      const original = originals.get(leader);
      if (!original) throw new Error('Movement original state missing');
      if (original.modules) {
        currentLeader.modules = await manager.find(SpacecraftModule, {
          where: { spacecraftId: currentLeader.id },
          order: { id: 'ASC' },
          lock: { mode: 'pessimistic_write', onLocked: 'nowait' },
        });
      }
      assertMovementState(currentLeader, original);
      if (await manager.findOneBy(Spacecraft, { tractoredShipId: leader.id })) {
        throw new BadRequestException(
          'Bewegungszustand ist veraltet; bitte erneut versuchen',
        );
      }
      if (!fleet) return { movable: [], blocked: [] };
      if (fleet.leaderId !== leader.id) {
        throw new BadRequestException(
          'Nur der Flottenführer kann die Flotte bewegen',
        );
      }
      const movable: Spacecraft[] = [];
      const blocked: Array<{ member: Spacecraft; reason: string }> = [];
      const snapshots = new Map<
        Spacecraft,
        Pick<
          Spacecraft,
          'energy' | 'warpdrive' | 'runtimeSystems' | 'dockedAtId'
        >
      >();
      for (const member of members) {
        if (member.id === leader.id || !sameSpacecraftLocation(member, leader))
          continue;
        try {
          if (member.status === SpacecraftStatus.DESTROYED) {
            throw new BadRequestException('Schiff ist zerstört');
          }
          if (member.status !== SpacecraftStatus.IDLE) {
            throw new BadRequestException('Schiff ist nicht flugbereit');
          }
          const assigned = await manager.count(CrewAssignment, {
            where: { spacecraftId: member.id },
          });
          if (assigned < Math.max(0, member.crewRequired)) {
            throw new BadRequestException('Nicht genug Crew');
          }
          snapshots.set(member, {
            energy: member.energy,
            warpdrive: member.warpdrive,
            dockedAtId: member.dockedAtId,
            runtimeSystems: structuredClone(member.runtimeSystems),
          });
          validate(member);
          movable.push(member);
        } catch (error) {
          const snapshot = snapshots.get(member);
          if (snapshot) Object.assign(member, snapshot);
          blocked.push({
            member,
            reason: error instanceof Error ? error.message : 'nicht flugbereit',
          });
        }
      }
      if (fleet.isFixed && blocked.length > 0) {
        for (const member of movable) {
          const snapshot = snapshots.get(member);
          if (snapshot) Object.assign(member, snapshot);
        }
        const first = blocked[0];
        throw new BadRequestException(
          `Fixierte Flotte kann nicht fliegen: ${first.member.name}: ${first.reason}`,
        );
      }
      originals.fleet = {
        id: fleet.id,
        leaderId: fleet.leaderId,
        isFixed: fleet.isFixed,
        memberIds: members
          .filter((member) => member.fleetId === fleet.id)
          .map((member) => member.id)
          .sort((a, b) => a - b),
        memberLocations: new Map(
          members
            .filter((member) => member.fleetId === fleet.id)
            .map((member) => [member.id, member.locationId]),
        ),
      };
      return { movable, blocked };
    });
  }

  /** STU `TractorConsequence`: towing a fleet leader away ends its order. */
  private async cancelTowedOrbitOrder(target: Spacecraft): Promise<void> {
    const lifecycle = this.orbitOrders?.lifecycle;
    if (!lifecycle || target.fleetId == null) return;
    const notify = await this.dataSource.transaction(async (manager) => {
      const fleet = await manager.findOne(Fleet, {
        where: { id: target.fleetId ?? undefined },
        lock: { mode: 'for_no_key_update' },
      });
      if (fleet?.leaderId !== target.id) return null;
      return lifecycle.cancelForFleet(manager, fleet.id, {
        towedShipName: target.name,
      });
    });
    await notify?.();
  }

  private findLocationBySystemField(
    systemFieldId: number,
  ): Promise<SpaceLocation | null> {
    return this.dataSource.getRepository(SpaceLocation).findOne({
      where: { systemFieldId },
      relations: ['systemField', 'systemField.celestialObject', 'systemField.starSystem'],
    });
  }

  private setCurrentLocation(ship: Spacecraft, location: SpaceLocation | null): void {
    if (!location) throw new NotFoundException('Position nicht gefunden');
    ship.locationId = location.id;
    ship.location = location;
  }
}
