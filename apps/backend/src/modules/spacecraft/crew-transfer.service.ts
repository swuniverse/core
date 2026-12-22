import { BadRequestException, Inject, Injectable, NotFoundException, Optional, forwardRef } from '@nestjs/common';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { DataSource, EntityManager, In } from 'typeorm';
import { SPACECRAFT_CREW_POSITION_LABELS } from '@swuniverse/shared';
import type {
  CrewTransferQuoteDto,
  CrewTransferSideDto,
  TransferEntityRefDto,
  TransferRequestDto,
  TransferResultDto,
} from '@swuniverse/shared';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyOrbitAssignment, ColonyOrbitAssignmentMode } from '../colony/entities/colony-orbit-assignment.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { ColonyCrewService } from '../colony/colony-crew.service';
import { getEffectiveCurrentPopulation } from '../colony/colony-stats.service';
import { AnomalyQueryService } from '../anomaly/anomaly-query.service';
import { GameDataService } from '../game-data/game-data.service';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';
import { CREW_POSITION_ORDER, crewPositionTargets, pickDepartingCrew, staffCrewPositions } from './crew-positions';
import { crewManagementMember } from './crew-member-dto';
import { loadCrewRankNames } from './crew-rank-names';
import { CrewSkill } from './entities/crew-skill.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { shutdownSystemsBelowMinimumCrew } from './spacecraft-crew-shutdown';
import { basicSystemsOn } from './spacecraft-crew-systems';
import { sendTractorReleaseNotices, type TractorReleaseNotice } from './tractor-beam-release';
import { matchesColonyOrbit } from './spacecraft-field';
import { StationUplinkService, hasStationUplink } from './station-uplink.service';
import { SpacecraftTakeoverService } from './spacecraft-takeover.service';
import { TransferService } from './transfer.service';

/** A loaded transfer side (STU `StorageEntityWrapper`). */
export type CrewTransferEntity = { type: 'SHIP'; ship: Spacecraft } | { type: 'COLONY'; colony: Colony };

export interface CrewTransferCommand {
  source: CrewTransferEntity;
  target: CrewTransferEntity;
  isUnload: boolean;
  amount: number;
}

interface Side {
  entity: CrewTransferEntity;
  ownCrew: CrewAssignment[];
  aboard: number;
  capacity: number;
  minimum: number;
}

type Systems = Record<string, { active?: boolean } | undefined> | null | undefined;
const active = (ship: Spacecraft, key: string) => (ship.runtimeSystems as Systems)?.[key]?.active === true;
const entityName = (entity: CrewTransferEntity) =>
  entity.type === 'SHIP' ? entity.ship.name : `Kolonie ${entity.colony.name}`;
const ownerOf = (entity: CrewTransferEntity) => (entity.type === 'SHIP' ? entity.ship.userId : entity.colony.userId);
const refOf = (entity: CrewTransferEntity): TransferEntityRefDto =>
  entity.type === 'SHIP' ? { type: 'SHIP', id: entity.ship.id } : { type: 'COLONY', id: entity.colony.id };

export const NO_CREW_TRANSFERRED = 'Es konnten keine Crewman transferiert werden';

/**
 * STU `Transfer` + `TroopTransferStrategy`: the one way crew moves between colonies and ships (both screens,
 * ship to ship, orbit and station management, disassembly). The source is the acting side; a ship as source
 * keeps its minimum crew, a ship on the target side can be emptied (STU `getMaxTransferrableCrew`).
 */
@Injectable()
export class CrewTransferService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(forwardRef(() => ColonyCrewService))
    private readonly colonyCrew: ColonyCrewService,
    private readonly transfers: TransferService,
    private readonly gameData: GameDataService,
    @Optional() private readonly anomalyQuery?: AnomalyQueryService,
    @Optional() private readonly messaging?: MessagingService,
    @Optional() private readonly takeovers?: SpacecraftTakeoverService,
  ) {}

  async transfer(userId: number, request: TransferRequestDto): Promise<TransferResultDto> {
    const { result, notices, afterCommit } = await this.dataSource.transaction(async (manager) => {
      const command = await this.load(manager, userId, request, true);
      const blocked = await this.blockReason(manager, userId, command);
      if (blocked) throw new BadRequestException(blocked);
      return request.crew ? this.moveSelected(manager, userId, command, request.crew) : this.execute(manager, userId, command);
    });
    for (const notify of afterCommit) notify();
    await this.afterCommit(userId, notices, result, request);
    return result;
  }

  async quote(userId: number, request: Omit<TransferRequestDto, 'amount'>): Promise<CrewTransferQuoteDto> {
    const manager = this.dataSource.manager;
    const command = await this.load(manager, userId, { ...request, amount: 0 }, false);
    const reason = await this.blockReason(manager, userId, command);
    const { from, to } = await this.sides(manager, userId, command);
    const limit = reason ? { maximum: 0, reason } : await this.maximum(manager, userId, command, from, to);
    const [source, target] = command.isUnload ? [from, to] : [to, from];
    // A blocked foreign side (cloaked, hostile) reveals nothing beyond what the player sent.
    const hidden = (side: Side) => reason != null && ownerOf(side.entity) !== userId;
    return {
      available: limit.reason == null && limit.maximum > 0,
      reason: limit.reason,
      maximum: limit.maximum,
      source: await this.sideDto(manager, userId, source, hidden(source)),
      target: await this.sideDto(manager, userId, target, hidden(target)),
    };
  }

  /**
   * Orbit/station management and disassembly (STU `ManageCrew`): the caller has checked position and
   * ownership, so no interaction checks; `amount` 0 back means nothing could move. Updates `ship.crew`
   * of the passed entities in place.
   */
  async transferInManager(manager: EntityManager, userId: number, command: CrewTransferCommand): Promise<{ amount: number; message: string | null }> {
    const run = async (inner: EntityManager) => {
      const { from, to } = await this.sides(inner, userId, command);
      const limit = await this.maximum(inner, userId, command, from, to);
      if (limit.maximum < 1) return { result: { amount: 0, message: limit.reason }, notices: [] as TractorReleaseNotice[], afterCommit: [] as Array<() => void> };
      return this.move(inner, userId, command, from, to, Math.min(command.amount, limit.maximum));
    };
    const { result, notices, afterCommit } = manager.queryRunner?.isTransactionActive ? await run(manager) : await manager.transaction(run);
    for (const notify of afterCommit) notify();
    if (this.messaging) await sendTractorReleaseNotices(this.messaging, notices);
    return result;
  }

  private async load(manager: EntityManager, userId: number, request: TransferRequestDto, lock: boolean): Promise<CrewTransferCommand> {
    if (request.transferType !== 'CREW') throw new BadRequestException('Unbekannter Transfertyp');
    if (request.source.type === 'COLONY' && request.target.type === 'COLONY')
      throw new BadRequestException('unallowed transfer source!');
    if (request.source.type === request.target.type && request.source.id === request.target.id)
      throw new BadRequestException('Schiff nicht gefunden');
    // Lock two ships in id order, as concurrent opposite transfers would otherwise deadlock.
    const targetFirst = request.source.type === 'SHIP' && request.target.type === 'SHIP' && request.target.id < request.source.id;
    const target = targetFirst ? await this.loadEntity(manager, request.target, lock) : null;
    const source = await this.loadEntity(manager, request.source, lock, userId);
    return { source, target: target ?? (await this.loadEntity(manager, request.target, lock)), isUnload: request.isUnload, amount: request.amount };
  }

  private async loadEntity(manager: EntityManager, ref: TransferEntityRefDto, lock: boolean, ownerId?: number): Promise<CrewTransferEntity> {
    if (ref.type === 'SHIP') {
      const ship = await manager.findOne(Spacecraft, {
        where: ownerId == null ? { id: ref.id } : { id: ref.id, userId: ownerId },
        relations: { location: { galaxyField: true, systemField: true } },
        ...(lock ? { lock: { mode: 'pessimistic_write' as const, tables: ['spacecraft'] } } : {}),
      });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      return { type: 'SHIP', ship };
    }
    const colony = await manager.findOne(Colony, {
      where: ownerId == null ? { id: ref.id } : { id: ref.id, userId: ownerId },
      relations: ['systemField', 'fields'],
      ...(lock ? { lock: { mode: 'pessimistic_write' as const, tables: ['colonies'] } } : {}),
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    const changeable = await manager.findOne(ColonyChangeable, {
      where: { colonyId: colony.id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (changeable) colony.changeable = changeable;
    return { type: 'COLONY', colony };
  }

  /** STU `Transfer::sanityCheck`, interaction checks and `canTransfer`, with STU's texts. */
  private async blockReason(manager: EntityManager, userId: number, { source, target, isUnload }: CrewTransferCommand): Promise<string | null> {
    if (source.type === 'SHIP' && target.type === 'SHIP') {
      const reason = await this.transfers.shipTransferBlockReason(source.ship, target.ship, isUnload ? 'TO_TARGET' : 'FROM_TARGET', true);
      if (reason) return reason;
    } else {
      const ship = source.type === 'SHIP' ? source.ship : (target as { ship: Spacecraft }).ship;
      const colony = source.type === 'COLONY' ? source.colony : (target as { colony: Colony }).colony;
      const shipIsSource = source.type === 'SHIP';
      // STU `isCrewTransferPossible`: crew only between entities of the same owner.
      if (ship.userId !== userId) return 'Schiff nicht gefunden';
      if (colony.userId !== userId) return 'Kolonie nicht gefunden';
      if (ship.status !== SpacecraftStatus.IDLE) return 'Das Schiff muss untätig sein';
      if (!matchesColonyOrbit(ship, colony)) return 'Das Schiff muss sich im Orbit einer Kolonie befinden';
      if (active(ship, 'SHIELDS')) return shipIsSource ? 'Die Schilde sind aktiviert' : 'Das Ziel hat die Schilde aktiviert';
      if (active(ship, 'CLOAK')) return shipIsSource ? 'Die Tarnung ist aktiviert' : 'Das Ziel ist nicht erreichbar';
      if (ship.dockedAtId == null && (await this.anomalyQuery?.findAtLocation(ship.locationId))?.some((anomaly) => anomaly.type === 'ION_STORM'))
        return 'Transfer nicht möglich während eines Ionensturms';
      if (await this.colonyBlockaded(manager, colony)) return shipIsSource ? 'Das Ziel wird blockiert.' : 'Die Kolonie wird blockiert.';
    }
    // STU `canTransfer` of the acting source.
    if (source.type === 'COLONY' && getEffectiveCurrentPopulation(source.colony) <= 0) return 'Es lebt niemand auf dieser Kolonie';
    if (source.type === 'SHIP') {
      const own = await manager.count(CrewAssignment, { where: { spacecraftId: source.ship.id, userId } });
      if (own < source.ship.crewRequired) return 'Ungenügend Crew vorhanden';
    }
    return null;
  }

  private async colonyBlockaded(manager: EntityManager, colony: Colony): Promise<boolean> {
    return manager
      .createQueryBuilder(ColonyOrbitAssignment, 'o')
      .innerJoin('o.spacecraft', 's')
      .where('o.colonyId = :colonyId AND o.mode = :mode', { colonyId: colony.id, mode: ColonyOrbitAssignmentMode.BLOCKADE })
      .andWhere('s.userId IS DISTINCT FROM :ownerId', { ownerId: colony.userId })
      .getExists();
  }

  /** `from` gives crew, `to` receives it. */
  private async sides(manager: EntityManager, userId: number, command: CrewTransferCommand): Promise<{ from: Side; to: Side }> {
    const [fromEntity, toEntity] = command.isUnload ? [command.source, command.target] : [command.target, command.source];
    const locking = manager.queryRunner?.isTransactionActive === true;
    const side = async (entity: CrewTransferEntity): Promise<Side> => {
      const where = entity.type === 'SHIP' ? { spacecraftId: entity.ship.id } : { colonyId: entity.colony.id };
      const [ownCrew, aboard] = await Promise.all([
        manager.find(CrewAssignment, {
          where: { ...where, userId },
          order: { crewId: 'ASC' },
          ...(locking ? { lock: { mode: 'pessimistic_write' as const } } : {}),
        }),
        manager.count(CrewAssignment, { where }),
      ]);
      if (entity.type === 'SHIP')
        return { entity, ownCrew, aboard, capacity: entity.ship.crewMax, minimum: entity.ship.crewRequired };
      return { entity, ownCrew, aboard, capacity: await this.colonyCrew.getLocalCrewLimit(entity.colony), minimum: 0 };
    };
    return { from: await side(fromEntity), to: await side(toEntity) };
  }

  /** STU `TroopTransferStrategy` MAX: what the giver may hand over, capped by the receiver's free quarters. */
  private async maximum(manager: EntityManager, userId: number, command: CrewTransferCommand, from: Side, to: Side): Promise<{ maximum: number; reason: string | null }> {
    // `getMaxTransferrableCrew`: only an acting ship keeps its minimum crew.
    const givesAsSource = command.isUnload;
    const giveable = from.ownCrew.length - (from.entity.type === 'SHIP' && givesAsSource ? from.minimum : 0);
    let space = Math.max(0, to.capacity - to.aboard);
    let reason: string | null = null;
    if (to.entity.type === 'SHIP') {
      const receiver = to.entity.ship;
      if (receiver.status === 'UNDER_SCRAPPING') return { maximum: 0, reason: 'Station wird demontiert und kann nicht bemannt werden' };
      if (from.entity.type === 'SHIP' && (hasStationUplink(from.entity.ship) || hasStationUplink(receiver))) {
        const limit = await new StationUplinkService(this.dataSource).transferLimit(manager, from.entity.ship, receiver, userId);
        space = Math.min(space, limit.maximum);
        reason = limit.reason;
      } else if (receiver.userId !== userId) space = 0;
    } else if (to.entity.colony.userId !== userId) space = 0;
    const maximum = reason ? 0 : Math.max(0, Math.min(giveable, space));
    if (maximum > 0) return { maximum, reason: null };
    return { maximum: 0, reason: reason ?? NO_CREW_TRANSFERRED };
  }

  private async execute(manager: EntityManager, userId: number, command: CrewTransferCommand) {
    const { from, to } = await this.sides(manager, userId, command);
    const limit = await this.maximum(manager, userId, command, from, to);
    const amount = Math.min(Math.floor(command.amount), limit.maximum);
    if (amount < 1) throw new BadRequestException(limit.reason ?? NO_CREW_TRANSFERRED);
    return this.move(manager, userId, command, from, to, amount);
  }

  private async move(manager: EntityManager, userId: number, command: CrewTransferCommand, from: Side, to: Side, amount: number) {
    const leaving = pickDepartingCrew(from.ownCrew, amount);
    for (const assignment of leaving) {
      if (to.entity.type === 'SHIP') {
        assignment.spacecraftId = to.entity.ship.id;
        assignment.colonyId = null;
        // Own crew is staffed onto positions below; guests aboard a foreign station serve as crewmen.
        assignment.slot = to.entity.ship.userId === userId ? null : CrewType.CREWMAN;
      } else {
        assignment.colonyId = to.entity.colony.id;
        assignment.spacecraftId = null;
        assignment.slot = null;
      }
    }
    await manager.save(leaving);
    if (to.entity.type === 'SHIP') await staffCrewPositions(manager, this.gameData, [to.entity.ship.id]);
    for (const side of [from, to]) await this.refreshCount(manager, side.entity);
    const afterCommit = await this.endTakeoversOfManned(manager, to.entity.type === 'SHIP' ? [to.entity.ship.id] : []);
    const notices = from.entity.type === 'SHIP' ? await shutdownSystemsBelowMinimumCrew(manager, [from.entity.ship.id]) : [];
    const [source, target] = [command.source, command.target];
    const message = `Die ${entityName(source)} hat ${amount} Crewman ${command.isUnload ? 'zu' : 'von'} der ${entityName(target)} transferiert.`;
    return { result: { amount, message }, notices, afterCommit };
  }

  /** STU `TroopTransferUtility`: crew coming aboard ends a takeover of that ship. */
  private async endTakeoversOfManned(manager: EntityManager, shipIds: number[]): Promise<Array<() => void>> {
    const afterCommit: Array<() => void> = [];
    if (this.takeovers && shipIds.length)
      await this.takeovers.cancelForShipsInTransaction(shipIds, { manager, afterCommit }, { cause: ', da das Schiff bemannt wurde', passiveOnly: true, nowait: false });
    return afterCommit;
  }

  private async refreshCount(manager: EntityManager, entity: CrewTransferEntity): Promise<void> {
    if (entity.type === 'SHIP') {
      // Cached `crew` counts everyone aboard, guests included.
      const before = entity.ship.crew;
      entity.ship.crew = await manager.count(CrewAssignment, { where: { spacecraftId: entity.ship.id } });
      // `update` bypasses SpacecraftCrewSystemsSubscriber, so the first crew aboard switches the basic systems on here.
      const systems = before <= 0 && entity.ship.crew > 0 ? basicSystemsOn(entity.ship.runtimeSystems) : null;
      if (systems) entity.ship.runtimeSystems = systems;
      await manager.update(Spacecraft, entity.ship.id, { crew: entity.ship.crew, ...(systems && { runtimeSystems: systems }) } as QueryDeepPartialEntity<Spacecraft>);
      return;
    }
    const trainedCrew = await manager.count(CrewAssignment, { where: { colonyId: entity.colony.id } });
    if (entity.colony.changeable) entity.colony.changeable.trainedCrew = trainedCrew;
    await manager.update(ColonyChangeable, { colonyId: entity.colony.id }, { trainedCrew });
  }

  private async afterCommit(userId: number, notices: TractorReleaseNotice[], result: TransferResultDto, request: TransferRequestDto) {
    if (!this.messaging) return;
    await sendTractorReleaseNotices(this.messaging, notices);
    // STU sends the target owner a trade message.
    const target = request.target.type === 'SHIP' ? await this.dataSource.manager.findOneBy(Spacecraft, { id: request.target.id }) : null;
    if (target && target.userId !== userId) await this.messaging.sendSystem(target.userId, result.message, undefined, MessageFolder.TRADE);
  }

  private async sideDto(manager: EntityManager, userId: number, side: Side, hidden: boolean): Promise<CrewTransferSideDto> {
    const { entity } = side;
    const ship = entity.type === 'SHIP' ? entity.ship : null;
    const colony = entity.type === 'COLONY' ? entity.colony : null;
    const base = {
      ...refOf(entity),
      shipClassId: ship?.shipClassId ?? null,
      shipClassKey: null as string | null,
      planet: null as CrewTransferSideDto['planet'],
      members: [] as CrewTransferSideDto['members'],
      positions: [] as CrewTransferSideDto['positions'],
    };
    if (hidden) return { ...base, shipClassId: null, name: 'Unbekannt', crew: 0, ownCrew: 0, minimum: 0, capacity: 0 };
    if (ship) {
      const shipClass = await manager.findOneBy(ShipClassDef, { id: ship.shipClassId });
      const targets = crewPositionTargets(this.gameData, shipClass);
      base.shipClassKey = shipClass?.key ?? null;
      base.positions = CREW_POSITION_ORDER.map((slot) => ({
        slot,
        target: slot === CrewType.CREWMAN ? null : (targets[slot] ?? 0),
      }));
    }
    if (colony) {
      const object = colony.celestialObjectId == null ? null : await manager.findOneBy(CelestialObject, { id: colony.celestialObjectId });
      base.planet = { classId: object?.classId ?? colony.colonyClassId, name: object?.name ?? null, objectType: object?.objectType ?? null };
    }
    if (side.ownCrew.length) {
      const ids = side.ownCrew.map((assignment) => assignment.crewId);
      const [crew, skills, rankName] = await Promise.all([
        manager.find(Crew, { where: { id: In(ids) }, relations: { species: true } }),
        manager.find(CrewSkill, { where: { crewId: In(ids) } }),
        loadCrewRankNames(manager, [userId]),
      ]);
      base.members = side.ownCrew.flatMap((assignment) => {
        const member = crew.find((entry) => entry.id === assignment.crewId);
        if (!member) return [];
        member.skills = skills.filter((skill) => skill.crewId === member.id);
        return [crewManagementMember({ ...assignment, crew: member } as CrewAssignment, rankName, userId)];
      });
    }
    return {
      ...base,
      name: entityName(entity),
      crew: side.aboard,
      ownCrew: side.ownCrew.length,
      minimum: side.minimum,
      capacity: side.capacity,
    };
  }

  /**
   * STU "Einzelne Crewman transferieren": each listed own crewman switches to the other side, onto the
   * chosen position if it is free. Both directions in one action; only between own ships and colonies.
   */
  private async moveSelected(
    manager: EntityManager,
    userId: number,
    command: CrewTransferCommand,
    selection: NonNullable<TransferRequestDto['crew']>,
  ) {
    if (ownerOf(command.source) !== userId || ownerOf(command.target) !== userId)
      throw new BadRequestException('Einzelne Crewman können nur zwischen eigenen Schiffen und Kolonien transferiert werden');
    const { from: source, to: target } = await this.sides(manager, userId, { ...command, isUnload: true });
    const ids = selection.map((entry) => entry.crewId);
    if (!ids.length) throw new BadRequestException(NO_CREW_TRANSFERRED);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Crewmitglied mehrfach ausgewählt');

    const moves = selection.map((entry) => {
      const fromSource = source.ownCrew.find((assignment) => assignment.crewId === entry.crewId);
      const assignment = fromSource ?? target.ownCrew.find((candidate) => candidate.crewId === entry.crewId);
      if (!assignment) throw new NotFoundException('Crewmitglied nicht gefunden');
      return { assignment, slot: entry.slot, from: fromSource ? source : target, to: fromSource ? target : source };
    });
    const outgoing = (side: Side) => moves.filter((move) => move.from === side).length;
    const incoming = (side: Side) => moves.filter((move) => move.to === side).length;

    for (const side of [source, target]) {
      if (side.aboard - outgoing(side) + incoming(side) > side.capacity)
        throw new BadRequestException(`Kein Platz für die Crew auf der ${entityName(side.entity)}`);
    }
    // STU `getMaxTransferrableCrew`: only the acting ship keeps its minimum crew.
    if (source.entity.type === 'SHIP' && outgoing(source) > 0 && source.ownCrew.length - outgoing(source) + incoming(source) < source.minimum)
      throw new BadRequestException('Ungenügend Crew vorhanden');

    for (const side of [source, target]) {
      if (side.entity.type !== 'SHIP') continue;
      const ship = side.entity.ship;
      const arrivals = moves.filter((move) => move.to === side);
      const targets = crewPositionTargets(this.gameData, await manager.findOneBy(ShipClassDef, { id: ship.shipClassId }));
      // Seats still held by crew that stays aboard, plus arrivals already placed.
      const seated = new Map<CrewType, number>();
      for (const assignment of side.ownCrew) {
        if (assignment.slot != null && !moves.some((move) => move.assignment === assignment))
          seated.set(assignment.slot, (seated.get(assignment.slot) ?? 0) + 1);
      }
      for (const move of arrivals) {
        const slot = move.slot as CrewType | null;
        if (slot != null && slot !== CrewType.CREWMAN) {
          if ((seated.get(slot) ?? 0) >= (targets[slot] ?? 0))
            throw new BadRequestException(`Der Posten ${SPACECRAFT_CREW_POSITION_LABELS[slot as keyof typeof SPACECRAFT_CREW_POSITION_LABELS] ?? slot} ist bereits besetzt`);
          seated.set(slot, (seated.get(slot) ?? 0) + 1);
        }
        move.assignment.spacecraftId = ship.id;
        move.assignment.colonyId = null;
        move.assignment.slot = slot;
      }
    }
    for (const move of moves) {
      if (move.to.entity.type !== 'COLONY') continue;
      move.assignment.colonyId = move.to.entity.colony.id;
      move.assignment.spacecraftId = null;
      move.assignment.slot = null;
    }
    await manager.save(moves.map((move) => move.assignment));
    const ships = [source, target].flatMap((side) => (side.entity.type === 'SHIP' ? [side.entity.ship.id] : []));
    await staffCrewPositions(manager, this.gameData, ships);
    for (const side of [source, target]) await this.refreshCount(manager, side.entity);
    const afterCommit = await this.endTakeoversOfManned(
      manager,
      [source, target].flatMap((side) => (side.entity.type === 'SHIP' && incoming(side) > 0 ? [side.entity.ship.id] : [])),
    );
    const losing = [source, target].flatMap((side) => (side.entity.type === 'SHIP' && outgoing(side) > 0 ? [side.entity.ship.id] : []));
    const notices = losing.length ? await shutdownSystemsBelowMinimumCrew(manager, losing) : [];
    const sentences = [
      outgoing(source) > 0 && `Die ${entityName(source.entity)} hat ${outgoing(source)} Crewman zu der ${entityName(target.entity)} transferiert.`,
      outgoing(target) > 0 && `Die ${entityName(source.entity)} hat ${outgoing(target)} Crewman von der ${entityName(target.entity)} transferiert.`,
    ].filter(Boolean);
    return { result: { amount: moves.length, message: sentences.join(' ') }, notices, afterCommit };
  }
}
