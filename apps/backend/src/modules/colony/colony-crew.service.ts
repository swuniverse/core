import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import {
  AccountLifeStandard,
  ColonySocialService,
} from './colony-social.service';
import {
  ColonyInternalSummary,
  ColonyStatsService,
  getColonyChangeable,
  getEffectiveCurrentPopulation,
} from './colony-stats.service';
import {
  ColonyCrewTrainingQueue,
  ColonyCrewTrainingQueueStatus,
} from './entities/colony-crew-training-queue.entity';
import { Colony } from './entities/colony.entity';
import { Crew, CrewType } from './entities/crew.entity';
import { CrewAssignment } from './entities/crew-assignment.entity';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { assertOwnedColony } from './colony-owner.util';
import { matchesColonyOrbit } from '../spacecraft/spacecraft-field';
import { loadCrewSpeciesRoller } from '../spacecraft/crew-species';
import { NO_DROIDS } from '../spacecraft/droid-crew';
import { DROID_CREW_SPECIES_ID } from '../../database/crew-species-catalog';
import { shutdownSystemsBelowMinimumCrew } from '../spacecraft/spacecraft-crew-shutdown';
import { sendTractorReleaseNotices } from '../spacecraft/tractor-beam-release';
import { isEscapePod } from '../spacecraft/escape-pod-category';
import { MessagingService } from '../messaging/messaging.service';
import { GameDataService } from '../game-data/game-data.service';
import { pickDepartingCrew, staffCrewPositions } from '../spacecraft/crew-positions';

@Injectable()
export class ColonyCrewService {
  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyChangeable)
    private readonly changeableRepo: Repository<ColonyChangeable>,
    @InjectRepository(ColonyCrewTrainingQueue)
    private readonly crewTrainingQueueRepo: Repository<ColonyCrewTrainingQueue>,
    @InjectRepository(Crew)
    private readonly crewRepo: Repository<Crew>,
    @InjectRepository(CrewAssignment)
    private readonly crewAssignmentRepo: Repository<CrewAssignment>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    private readonly colonyStatsService: ColonyStatsService,
    private readonly colonySocialService: ColonySocialService,
    private readonly dataSource?: DataSource,
    private readonly messaging?: MessagingService,
    private readonly gameData?: GameDataService,
  ) {
    void this.shipRepo;
  }

  /**
   * Account-wide life standard of the given colonies (all colonies of one
   * owner); abandoned colonies do not count. `summaries` avoids recalculating
   * summaries the caller already has.
   */
  getAccountLifeStandard(
    colonies: Colony[],
    summaries?: Map<number, ColonyInternalSummary>,
  ): AccountLifeStandard {
    return this.colonySocialService.poolLifeStandard(
      colonies
        .filter((colony) => !colony.isAbandoned)
        .map((colony) => {
          const summary =
            summaries?.get(colony.id) ??
            this.colonyStatsService.calculateSummary(colony);
          return {
            absolute: this.colonySocialService.getLifeStandardProduction(summary),
            population: getEffectiveCurrentPopulation(colony),
            workers: getColonyChangeable(colony).workers ?? 0,
          };
        }),
    );
  }

  /**
   * Loads all active colonies of the owner and pools their life standard.
   * `current` replaces its stored copy, so in-memory changes (tick) count.
   */
  async loadAccountLifeStandard(
    current: Colony,
    currentSummary?: ColonyInternalSummary,
  ): Promise<AccountLifeStandard> {
    const summaries = new Map<number, ColonyInternalSummary>();
    if (currentSummary) summaries.set(current.id, currentSummary);
    if (current.userId == null) {
      return this.getAccountLifeStandard([current], summaries);
    }
    const stored = await this.colonyRepo.find({
      where: { userId: current.userId, isAbandoned: false },
      relations: ['fields', 'changeable'],
    });
    const colonies = [
      ...stored.filter((colony) => colony.id !== current.id),
      current,
    ];
    return this.getAccountLifeStandard(colonies, summaries);
  }

  /** Local crew limit against an already pooled account life standard. */
  calculateLocalCrewLimit(
    colony: Colony,
    account: AccountLifeStandard,
    summary?: ColonyInternalSummary,
  ): number {
    return this.colonySocialService.calculateLocalCrewLimit(
      colony,
      summary ?? this.colonyStatsService.calculateSummary(colony),
      colony.ownerFaction ?? colony.user?.faction ?? undefined,
      account.percent,
    );
  }

  async getLocalCrewLimit(colony: Colony): Promise<number> {
    const summary = this.colonyStatsService.calculateSummary(colony);
    const account = await this.loadAccountLifeStandard(colony, summary);
    return this.calculateLocalCrewLimit(colony, account, summary);
  }

  async getGlobalCrewLimit(userId: number): Promise<number> {
    const colonies = await this.colonyRepo.find({
      where: { userId },
      relations: ['fields', 'changeable'],
    });
    return this.sumLocalCrewLimits(colonies);
  }

  /**
   * Global crew limit of already loaded colonies of one owner. Shares the
   * formula of getGlobalCrewLimit so callers can bundle the colony loading.
   * The life standard is pooled over exactly these colonies.
   */
  sumLocalCrewLimits(colonies: Colony[]): number {
    const summaries = new Map(
      colonies.map((colony) => [
        colony.id,
        this.colonyStatsService.calculateSummary(colony),
      ]),
    );
    const account = this.getAccountLifeStandard(colonies, summaries);
    return colonies.reduce(
      (sum, colony) =>
        sum +
        this.calculateLocalCrewLimit(colony, account, summaries.get(colony.id)),
      0,
    );
  }

  async getAssignedCount(userId: number): Promise<number> {
    return this.crewAssignmentRepo.count({ where: { userId } });
  }

  async getInTrainingCount(userId: number): Promise<number> {
    const queues = await this.crewTrainingQueueRepo.find({
      where: { userId, status: ColonyCrewTrainingQueueStatus.QUEUED },
    });
    return queues.reduce((sum, queue) => sum + queue.amount, 0);
  }

  async getRemainingCount(userId: number): Promise<number> {
    const [globalLimit, assigned, inTraining] = await Promise.all([
      this.getGlobalCrewLimit(userId),
      this.getAssignedCount(userId),
      this.getInTrainingCount(userId),
    ]);
    return Math.max(0, globalLimit - assigned - inTraining);
  }

  async getTrainableCount(userId: number): Promise<number> {
    const globalLimit = await this.getGlobalCrewLimit(userId);
    return Math.ceil(globalLimit / 10);
  }

  async getFreeAssignmentCount(colony: Colony): Promise<number> {
    const assigned = await this.getAssignedToColonyCount(colony.id);
    return Math.max(0, (await this.getLocalCrewLimit(colony)) - assigned);
  }

  async getAssignedToColonyCount(colonyId: number): Promise<number> {
    return this.crewAssignmentRepo.count({ where: { colonyId } });
  }

  async getAssignedToShipCount(spacecraftId: number): Promise<number> {
    return this.crewAssignmentRepo.count({ where: { spacecraftId } });
  }

  async getCrewCountsByColonyIds(
    colonyIds: number[],
  ): Promise<Map<number, number>> {
    if (!colonyIds.length) return new Map();
    const rows: Array<{ colonyId: number; cnt: string }> =
      await this.crewAssignmentRepo
        .createQueryBuilder('ca')
        .select('ca.colonyId', 'colonyId')
        .addSelect('COUNT(*)', 'cnt')
        .where('ca.colonyId IN (:...ids)', { ids: colonyIds })
        .groupBy('ca.colonyId')
        .getRawMany();
    return new Map(rows.map((row) => [row.colonyId, Number(row.cnt)]));
  }

  async getAvailableColonyCrew(colonyId: number): Promise<CrewAssignment[]> {
    return this.crewAssignmentRepo.find({
      where: { colonyId },
      relations: ['crew'],
      order: { crewId: 'ASC' },
    });
  }

  async createCrewOnColony(
    colony: Colony,
    amount: number,
  ): Promise<CrewAssignment[]> {
    assertOwnedColony(colony);
    const created: CrewAssignment[] = [];
    const rollSpecies = await loadCrewSpeciesRoller(this.crewRepo.manager, colony.userId);
    for (let index = 0; index < amount; index += 1) {
      const crew = await this.crewRepo.save(
        this.crewRepo.create({
          userId: colony.userId,
          type: CrewType.CREWMAN,
          ...rollSpecies(),
          name: `Crew ${Date.now()}-${index + 1}`,
        }),
      );
      const assignment = await this.crewAssignmentRepo.save(
        this.crewAssignmentRepo.create({
          crewId: crew.id,
          userId: colony.userId,
          colonyId: colony.id,
          spacecraftId: null,
          slot: null,
        }),
      );
      created.push(assignment);
    }
    await this.refreshColonyCrewCache(colony);
    return created;
  }

  async transferCrewFromColonyToShip(
    colony: Colony,
    ship: Spacecraft,
    amount: number,
  ): Promise<void> {
    if (ship.status === 'UNDER_SCRAPPING')
      throw new BadRequestException('Station wird demontiert und kann nicht bemannt werden');
    this.assertSameOwnerAndLocation(colony, ship);
    this.assertTransferAmount(amount);
    if (!this.dataSource) {
      return this.transferCrewFromColonyToShipLegacy(colony, ship, amount);
    }
    await this.dataSource.transaction(async (manager) => {
      const currentShip = await manager.findOneOrFail(Spacecraft, {
        where: { id: ship.id }, lock: { mode: 'pessimistic_write' },
      });
      if (currentShip.status === 'UNDER_SCRAPPING')
        throw new BadRequestException('Station wird demontiert und kann nicht bemannt werden');
      Object.assign(ship, currentShip);
      this.assertSameOwnerAndLocation(colony, ship);
      const assignments = await manager.find(CrewAssignment, {
        where: { colonyId: colony.id },
        order: { crewId: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const shipCrew = await manager.count(CrewAssignment, {
        where: { spacecraftId: ship.id },
      });
      if (assignments.length < amount)
        throw new BadRequestException('Not enough crew on colony');
      if (shipCrew + amount > ship.crewMax)
        throw new BadRequestException('Not enough crew capacity on ship');
      for (const assignment of assignments.slice(0, amount)) {
        assignment.colonyId = null;
        assignment.spacecraftId = ship.id;
        assignment.slot = null;
      }
      await manager.save(assignments.slice(0, amount));
      await staffCrewPositions(manager, this.gameData, [ship.id]);
      ship.crew = shipCrew + amount;
      await manager.save(ship);
      const changeable = getColonyChangeable(colony);
      changeable.trainedCrew = assignments.length - amount;
      await manager.save(changeable);
    });
  }

  private async transferCrewFromColonyToShipLegacy(
    colony: Colony,
    ship: Spacecraft,
    amount: number,
  ) {
    const available = await this.getAvailableColonyCrew(colony.id);
    const shipCrew = await this.crewAssignmentRepo.count({
      where: { spacecraftId: ship.id },
    });
    if (available.length < amount)
      throw new BadRequestException('Not enough crew on colony');
    if (shipCrew + amount > ship.crewMax)
      throw new BadRequestException('Not enough crew capacity on ship');
    for (const assignment of available.slice(0, amount)) {
      assignment.colonyId = null;
      assignment.spacecraftId = ship.id;
      assignment.slot = null;
      await this.crewAssignmentRepo.save(assignment);
    }
    await staffCrewPositions(this.crewAssignmentRepo.manager, this.gameData, [ship.id]);
    await this.refreshColonyCrewCache(colony);
    ship.crew = shipCrew + amount;
    await this.shipRepo.save(ship);
  }

  /** `minimumRemaining`: crew that must stay aboard (beaming keeps the ship's minimum crew, as in STU). */
  async transferCrewFromShipToColony(
    colony: Colony,
    ship: Spacecraft,
    amount: number,
    minimumRemaining = 1,
  ): Promise<void> {
    assertOwnedColony(colony);
    this.assertSameOwnerAndLocation(colony, ship);
    this.assertTransferAmount(amount);
    if (!this.dataSource) {
      return this.transferCrewFromShipToColonyLegacy(colony, ship, amount, minimumRemaining);
    }
    const localLimit = await this.getLocalCrewLimit(colony);
    const releaseNotices = await this.dataSource.transaction(async (manager) => {
      const assignments = await manager.find(CrewAssignment, {
        where: { userId: colony.userId!, spacecraftId: ship.id },
        order: { crewId: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (assignments.length < amount)
        throw new BadRequestException('Not enough crew on ship');
      this.assertCrewRemains(ship, assignments.length - amount, minimumRemaining);
      const colonyAssigned = await manager.count(CrewAssignment, {
        where: { colonyId: colony.id },
      });
      if (colonyAssigned + amount > localLimit) {
        throw new BadRequestException('Not enough crew capacity on colony');
      }
      const leaving = pickDepartingCrew(assignments, amount);
      for (const assignment of leaving) {
        assignment.spacecraftId = null;
        assignment.colonyId = colony.id;
        assignment.slot = null;
      }
      await manager.save(leaving);
      ship.crew = assignments.length - amount;
      await manager.save(ship);
      const notices = await shutdownSystemsBelowMinimumCrew(manager, [ship.id]);
      const changeable = getColonyChangeable(colony);
      changeable.trainedCrew = colonyAssigned + amount;
      await manager.save(changeable);
      return notices;
    });
    if (this.messaging) await sendTractorReleaseNotices(this.messaging, releaseNotices);
  }

  async landCrewWithShip(colony: Colony, ship: Spacecraft): Promise<void> {
    assertOwnedColony(colony);
    this.assertSameOwnerAndLocation(colony, ship);
    const assignments = await this.crewAssignmentRepo.find({
      where: { userId: colony.userId!, spacecraftId: ship.id },
      order: { crewId: 'ASC' },
    });
    const colonyAssigned = await this.getAssignedToColonyCount(colony.id);
    if (colonyAssigned + assignments.length > (await this.getLocalCrewLimit(colony))) {
      throw new BadRequestException('Not enough crew capacity on colony');
    }
    for (const assignment of assignments) {
      assignment.spacecraftId = null;
      assignment.colonyId = colony.id;
      assignment.slot = null;
    }
    if (assignments.length > 0) {
      await this.crewAssignmentRepo.save(assignments);
    }
    ship.crew = 0;
    await this.refreshColonyCrewCache(colony);
  }

  private async transferCrewFromShipToColonyLegacy(
    colony: Colony,
    ship: Spacecraft,
    amount: number,
    minimumRemaining: number,
  ) {
    const assignments = await this.crewAssignmentRepo.find({
      where: { userId: colony.userId!, spacecraftId: ship.id },
      order: { crewId: 'ASC' },
    });
    if (assignments.length < amount)
      throw new BadRequestException('Not enough crew on ship');
    this.assertCrewRemains(ship, assignments.length - amount, minimumRemaining);
    for (const assignment of pickDepartingCrew(assignments, amount)) {
      assignment.spacecraftId = null;
      assignment.colonyId = colony.id;
      assignment.slot = null;
      await this.crewAssignmentRepo.save(assignment);
    }
    await this.refreshColonyCrewCache(colony);
    ship.crew = assignments.length - amount;
    await this.shipRepo.save(ship);
  }

  private assertCrewRemains(ship: Spacecraft, remaining: number, minimum: number): void {
    if (remaining >= Math.max(1, minimum)) return;
    throw new BadRequestException(
      minimum > 1
        ? `Die ${ship.name} kann keine Crew unter die Minimalcrew abgeben`
        : 'At least one crew member must remain on ship',
    );
  }

  private assertTransferAmount(amount: number): void {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }
  }

  private assertSameOwnerAndLocation(colony: Colony, ship: Spacecraft): void {
    if (colony.userId !== ship.userId) {
      throw new BadRequestException('Ship does not belong to colony owner');
    }
    if (!matchesColonyOrbit(ship, colony)) {
      throw new BadRequestException('Ship is not in colony orbit');
    }
  }

  /**
   * Crew beyond the limit quits. Droids block training like everyone, but a find larger than the limit
   * costs neither them nor the crew the player already had.
   */
  async enforceGlobalCrewLimit(userId: number): Promise<number> {
    const [globalLimit, assigned] = await Promise.all([
      this.getGlobalCrewLimit(userId),
      this.crewAssignmentRepo.count({ where: { userId, ...NO_DROIDS } }),
    ]);
    let excess = Math.max(0, assigned - globalLimit);
    if (excess === 0) return 0;

    const colonyAssignments = await this.crewAssignmentRepo.find({
      where: { userId, ...NO_DROIDS },
      order: { crewId: 'ASC' },
    });
    const removedCrewIds: number[] = [];
    for (const assignment of colonyAssignments.filter(
      (entry) => entry.colonyId,
    )) {
      if (excess === 0) break;
      removedCrewIds.push(assignment.crewId);
      await this.crewAssignmentRepo.delete({ crewId: assignment.crewId });
      await this.crewRepo.delete({ id: assignment.crewId });
      excess -= 1;
    }
    if (excess > 0) {
      const shipAssignments = await this.crewAssignmentRepo.find({
        where: { userId, ...NO_DROIDS },
        order: { crewId: 'ASC' },
      });
      const assignmentsByShip = new Map<number, CrewAssignment[]>();
      for (const assignment of shipAssignments) {
        if (assignment.spacecraftId == null) continue;
        const assignments = assignmentsByShip.get(assignment.spacecraftId) ?? [];
        assignments.push(assignment);
        assignmentsByShip.set(assignment.spacecraftId, assignments);
      }
      for (const [spacecraftId, assignments] of assignmentsByShip) {
        if (excess === 0) break;
        const ship = await this.shipRepo.findOne({
          where: { id: spacecraftId },
          relations: ['shipClass'],
        });
        // Pod crew is stranded, not serving; it waits for salvage or landing.
        if (ship && isEscapePod(ship)) continue;
        for (const assignment of assignments) {
          removedCrewIds.push(assignment.crewId);
          await this.crewAssignmentRepo.delete({ crewId: assignment.crewId });
          await this.crewRepo.delete({ id: assignment.crewId });
        }
        if (ship) {
          ship.crew = await this.getAssignedToShipCount(spacecraftId);
          await this.shipRepo.save(ship);
        }
        excess = Math.max(0, excess - assignments.length);
      }
    }
    return removedCrewIds.length;
  }

  async removeExcessColonyCrew(colony: Colony): Promise<number> {
    const localLimit = await this.getLocalCrewLimit(colony);
    const assignments = (await this.getAvailableColonyCrew(colony.id)).filter(
      (assignment) => assignment.crew?.speciesId !== DROID_CREW_SPECIES_ID,
    );
    const excess = Math.max(0, assignments.length - localLimit);
    if (excess === 0) return 0;
    const toRemove = assignments.slice(-excess);
    for (const assignment of toRemove) {
      await this.crewAssignmentRepo.delete({ crewId: assignment.crewId });
      await this.crewRepo.delete({ id: assignment.crewId });
    }
    await this.refreshColonyCrewCache(colony);
    return toRemove.length;
  }

  async refreshColonyCrewCache(colony: Colony): Promise<void> {
    const changeable = getColonyChangeable(colony);
    changeable.trainedCrew = await this.getAssignedToColonyCount(colony.id);
    await this.changeableRepo.save(changeable);
  }
}
