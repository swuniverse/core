import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  clearDomeOffDomeTerrain,
  pickWreckShip,
  TILE_TYPE_NAMES,
  WRECK_SALVAGED_TILE_ID,
  type ColonyTickEvent,
} from '@swuniverse/shared';
import { EntityManager, Repository } from 'typeorm';
import { User } from '../auth/user.entity';
import { GameDataService } from '../game-data/game-data.service';
import { rollDepositAmount } from './colony-seed.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import {
  ColonyEventSeverity,
  ColonyEventType,
} from '../messaging/colony-event.types';
import { BuildingLifecycleService } from './building-lifecycle.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyFabricationService } from './colony-fabrication.service';
import {
  ColonyStatsService,
  adjustColonyPopulationParts,
  getColonyChangeable,
  getEffectiveCurrentPopulation,
  setColonyEnergy,
  syncLegacyColonySnapshot,
} from './colony-stats.service';
import { ColonyStorageService } from './colony-storage.service';
import { ColonyTickLockService } from './colony-tick-lock.service';
import {
  ColonyCrewTrainingQueue,
  ColonyCrewTrainingQueueStatus,
} from './entities/colony-crew-training-queue.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { AsteroidResourceDeposit } from './entities/asteroid-resource-deposit.entity';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { Colony, COLONY_EXPLORATION_TICKS } from './entities/colony.entity';
import { isDroidClass } from '../game-data/ship-class-rules';
import { createDroidCrew } from '../spacecraft/droid-crew';
import { ExplorationService } from '../starmap/exploration.service';
import { assertOwnedColony } from './colony-owner.util';
import type { ColonyTickResult } from './colony.service';


import {
  calculateColonyBalance,
  simulateColonyTick,
  NO_BALANCE_MODIFIERS,
  type AccountLifeStandard,
  type ColonyBalanceModifiers,
} from './colony-balance';
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';

@Injectable()
export class ColonyTickProcessorService {
  private randomInt = (min: number, max: number) =>
    Math.floor(Math.random() * (max - min + 1)) + min;

  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyStats)
    _statsRepo: Repository<ColonyStats>,
    @InjectRepository(ColonyStorage)
    private readonly storageRepo: Repository<ColonyStorage>,
    @InjectRepository(ColonyDepositMining)
    private readonly depositMiningRepo: Repository<ColonyDepositMining>,
    @InjectRepository(ColonyCrewTrainingQueue)
    private readonly crewTrainingQueueRepo: Repository<ColonyCrewTrainingQueue>,
    @InjectRepository(User)
    _userRepo: Repository<User>,
    private readonly gameData: GameDataService,
    private readonly colonyStatsService: ColonyStatsService,
    private readonly colonyStorageService: ColonyStorageService,
    private readonly buildingLifecycleService: BuildingLifecycleService,
    private readonly colonyCrewService: ColonyCrewService,
    private readonly colonyEconomyService: ColonyEconomyService,
    private readonly colonyEventService: ColonyEventService,
    private readonly colonyDefenseService: ColonyDefenseService,
    private readonly colonyFabricationService: ColonyFabricationService,
    private readonly tickLock: ColonyTickLockService,
    @Optional() private readonly exploration?: ExplorationService,
    @Optional() private readonly modifiersLoader?: ColonyBalanceModifiersLoader,
  ) {}

  async processCrewTrainingQueue(colony: Colony): Promise<void> {
    const jobs = await this.crewTrainingQueueRepo.find({
      where: {
        colonyId: colony.id,
        status: ColonyCrewTrainingQueueStatus.QUEUED,
      },
    });
    if (
      jobs.length === 0 ||
      !this.colonyEconomyService.getCrewTrainingFacility(colony).active
    ) {
      return;
    }

    const [freeLocal, globalLimit, assigned, trainable] = await Promise.all([
      this.colonyCrewService.getFreeAssignmentCount(colony),
      this.colonyCrewService.getGlobalCrewLimit(colony.userId!),
      this.colonyCrewService.getAssignedCount(colony.userId!),
      this.colonyCrewService.getTrainableCount(colony.userId!),
    ]);
    let remainingLocal = freeLocal;
    let remainingGlobal = Math.max(0, globalLimit - assigned);
    let remainingTrainable = trainable;

    for (const job of jobs) {
      const reason =
        remainingLocal <= 0
          ? 'LOCAL_CREW_LIMIT'
          : remainingGlobal <= 0
            ? 'GLOBAL_CREW_LIMIT'
            : null;
      if (reason) {
        job.status = ColonyCrewTrainingQueueStatus.CANCELLED;
        await this.crewTrainingQueueRepo.save(job);
        await this.colonyEventService.createActionEvent({
          colonyId: colony.id,
          userId: job.userId,
          type: ColonyEventType.CREW_TRAINING_CANCELLED,
          severity: ColonyEventSeverity.WARNING,
          message:
            reason === 'LOCAL_CREW_LIMIT'
              ? 'Die Crewausbildung wurde wegen des lokalen Crewlimits abgebrochen.'
              : 'Die Crewausbildung wurde wegen des globalen Crewlimits abgebrochen.',
          payload: { amount: job.amount, reason },
        });
        continue;
      }
      if (remainingTrainable <= 0) break;

      const amount = Math.min(
        job.amount,
        remainingLocal,
        remainingGlobal,
        remainingTrainable,
      );
      await this.colonyCrewService.createCrewOnColony(colony, amount);
      job.amount = amount;
      job.status = ColonyCrewTrainingQueueStatus.COMPLETED;
      await this.crewTrainingQueueRepo.save(job);
      remainingLocal -= amount;
      remainingGlobal -= amount;
      remainingTrainable -= amount;
    }
  }

  private async enforceLocalCrewLimit(
    colony: Colony,
    lifeStandard: AccountLifeStandard,
    events: ColonyTickEvent[],
  ): Promise<void> {
    const removed = await this.colonyCrewService.removeExcessColonyCrew(colony, lifeStandard);
    if (removed > 0) {
      events.push({
        type: 'CREW_LIMIT_EXCEEDED',
        amount: removed,
        reason: 'LOCAL_CREW_LIMIT',
      });
    }
  }

  private async processFabricationQueue(colony: Colony): Promise<void> {
    return this.colonyFabricationService.processFabricationQueue(colony);
  }

  private getMaxShields(colony: Colony): number {
    return this.colonyDefenseService.calculateMaxShieldsByFunctions(
      this.getActiveBuildingFunctionIds(colony),
    );
  }

  private getActiveBuildingFunctionIds(colony: Colony): number[] {
    return (colony.fields ?? [])
      .filter(
        (field) => field.buildingId && !field.isBuilding && field.isActive,
      )
      .flatMap((field) =>
        this.gameData.getBuildingFunctions(field.buildingId!),
      );
  }

  /** `modifiers`: vom Haupttick gebündelt geladen; ohne lädt der Processor sie für den Besitzer. */
  async processTick(
    colony: Colony,
    tickId?: number,
    modifiers?: ColonyBalanceModifiers,
  ): Promise<ColonyTickResult> {
    const balanceModifiers =
      modifiers ?? (await this.modifiersLoader?.forUser(colony.userId)) ?? NO_BALANCE_MODIFIERS;
    return this.tickLock.run(colony.id, async () => {
      const events: ColonyTickEvent[] = [];
      const pendingMessageEvents: ColonyTickEvent[] = [];
      await this.completeBuildingCompletions(colony, events, tickId);
      await this.countActiveTick(colony);
      this.syncDefenseStats(colony);
      const bookedProduction = await this.balanceAndProduce(colony, balanceModifiers, pendingMessageEvents);
      await this.growPopulation(colony, balanceModifiers);
      await this.processFabricationQueue(colony);
      await this.processCrewTrainingQueue(colony);
      await this.enforceLocalCrewLimit(colony, balanceModifiers.lifeStandard, pendingMessageEvents);
      const summary = this.colonyStatsService.calculateSummary(colony);
      return {
        researchPoints: summary.researchPoints,
        productionDelta: bookedProduction,
        events: [...events, ...pendingMessageEvents],
        pendingMessageEvents,
      };
    });
  }

  /** A system counts as explored once an own colony has been active there for 35 ticks. */
  private async countActiveTick(colony: Colony): Promise<void> {
    const ticks = colony.activeTicks ?? 0;
    if (ticks >= COLONY_EXPLORATION_TICKS) return;
    colony.activeTicks = ticks + 1;
    await this.colonyRepo.increment({ id: colony.id }, 'activeTicks', 1);
    if (
      colony.activeTicks === COLONY_EXPLORATION_TICKS &&
      colony.userId != null &&
      colony.starSystemId != null
    ) {
      await this.exploration?.discoverSystem({
        userId: colony.userId,
        starSystemId: colony.starSystemId,
        source: 'COLONY_ACTIVE',
      });
    }
  }

  private syncDefenseStats(colony: Colony): void {
    this.colonyDefenseService.syncShieldCapacity(
      colony,
      this.getMaxShields(colony),
    );
  }

  async checkBuildingCompletions(
    colony: Colony,
    events: ColonyTickEvent[] = [],
    tickId?: number,
  ): Promise<void> {
    await this.tickLock.run(colony.id, () =>
      this.completeBuildingCompletions(colony, events, tickId),
    );
  }

  private async completeBuildingCompletions(
    colony: Colony,
    events: ColonyTickEvent[],
    tickId?: number,
  ): Promise<void> {
    const completed = await this.colonyRepo.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Colony);
      const locked = await repository.findOne({
        where: { id: colony.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked || locked.userId == null || locked.isAbandoned) return;
      const current = await repository.findOneOrFail({
        where: { id: colony.id },
        relations: ['fields', 'stats', 'changeable', 'storage', 'celestialObject'],
        order: { fields: { fieldIndex: 'ASC' } },
      });
      const completedEvents: ColonyTickEvent[] = [];
      await this.completeFields(current, completedEvents, manager);
      await this.colonyEventService.createTickEvents(
        current.id,
        locked.userId,
        completedEvents,
        tickId,
        manager,
      );
      return { colony: current, events: completedEvents };
    });
    if (!completed) return;
    Object.assign(colony, completed.colony);
    events.push(...completed.events);
  }

  private async completeFields(
    colony: Colony,
    events: ColonyTickEvent[],
    manager: EntityManager,
  ): Promise<void> {
    const fieldRepo = manager.getRepository(ColonyField);
    const now = new Date();
    for (const field of colony.fields) {
      if (
        field.terraformingId &&
        field.terraformingFinishesAt &&
        field.terraformingFinishesAt <= now
      ) {
        const selectedTerraforming = this.gameData.getTerraforming(
          field.terraformingId,
        );
        const terraforming = selectedTerraforming
          ? (this.gameData
              .getTerraformingForFieldType(
                field.terrainTileId ?? field.fieldType,
              )
              .find(
                (option) =>
                  this.normalizeTerraformingTarget(option.toFieldType) ===
                  this.normalizeTerraformingTarget(
                    selectedTerraforming.toFieldType,
                  ),
              ) ?? selectedTerraforming)
          : undefined;
        const fromTerrain = this.terrainName(field);
        if (terraforming) {
          // fieldType bleibt eine reine Gameplay-Zahl - bei SWU-Zielen (z.B.
          // "E433") gibt es noch keine numerische Entsprechung, also nur bei
          // rein numerischen (alten STU-)Zielen mitziehen.
          if (/^\d+$/.test(String(terraforming.toFieldType))) {
            field.fieldType = this.normalizeFieldType(
              Number(terraforming.toFieldType),
            );
          }
          field.terrainTileId = String(terraforming.toFieldType);
          clearDomeOffDomeTerrain(field);
        }
        field.terraformingId = null;
        field.terraformingFinishesAt = null;
        await fieldRepo.save(field);
        events.push({
          type: 'TERRAFORMING_FINISHED',
          fieldIndex: field.fieldIndex,
          ...(terraforming
            ? {
                fromTerrain,
                toTerrain: this.terrainName(field),
                measure: terraforming.description,
              }
            : {}),
        });
      }

      if (field.wreckRepairFinishesAt && field.wreckRepairFinishesAt <= now) {
        const wreckKey = pickWreckShip(Math.random());
        const hangarDef = this.gameData.getHangarShipDef(wreckKey);
        if (hangarDef) {
          const maxStorage =
            this.colonyStatsService.calculateSummary(
              colony,
            ).effectiveStorageMax;
          const stored = await this.colonyStorageService.upperStorage(
            colony,
            hangarDef.hangarCommodityId,
            1,
            maxStorage,
            manager,
          );
          if (stored > 0) {
            field.wreckRepaired = true;
            field.wreckRepairFinishesAt = null;
            field.terrainTileId = WRECK_SALVAGED_TILE_ID;
            await fieldRepo.save(field);
            // A droid ship comes with its crew, even beyond the crew limit.
            const hull = this.gameData.getShipClassDefByKey(wreckKey);
            const droids = isDroidClass(hull?.buildMode) && colony.userId != null ? (hull?.crewMin ?? 0) : 0;
            if (droids > 0) {
              await createDroidCrew(manager, this.gameData, colony.userId!, droids, { colonyId: colony.id });
              getColonyChangeable(colony).trainedCrew += droids;
            }
            events.push({
              type: 'WRECK_REPAIRED',
              fieldIndex: field.fieldIndex,
              ...(droids > 0 ? { amount: droids } : {}),
              reason: hangarDef.displayName.replace(/ Rumpf$/, ''),
            });
          }
          // Lager voll: Reparatur bleibt faellig und wird im naechsten Tick erneut versucht.
        }
      }

      if (field.domeFinishesAt && field.domeFinishesAt <= now) {
        field.hasDome = true;
        field.domeFinishesAt = null;
        await fieldRepo.save(field);
        events.push({
          type: 'DOME_FINISHED',
          fieldIndex: field.fieldIndex,
        });
      }

      if (
        field.isBuilding &&
        field.buildFinishesAt &&
        field.buildFinishesAt <= now
      ) {
        const definition = this.gameData.getBuilding(field.buildingId!);
        if (!definition) continue;
        const completion =
          await this.buildingLifecycleService.finishBuildingWithReactivation(
            colony,
            field,
            definition,
            field.activateAfterBuild,
            manager,
          );
        events.push({
          type: 'BUILDING_FINISHED',
          fieldIndex: field.fieldIndex,
          buildingId: field.buildingId,
          buildingName: definition.name,
          activated: field.isActive,
          reason: completion.activationReason,
          ...(completion.reactivatedCount > 0
            ? { reactivatedCount: completion.reactivatedCount }
            : {}),
        });
      }
    }
  }

  /** Same lookup as the colony page; variants of a tile use the name of their field type. */
  private terrainName(field: ColonyField): string | undefined {
    return (
      TILE_TYPE_NAMES[field.terrainTileId ?? field.fieldType] ??
      TILE_TYPE_NAMES[field.fieldType]
    );
  }

  private normalizeTerraformingTarget(toFieldType: string): string {
    return /^\d+$/.test(toFieldType)
      ? String(this.normalizeFieldType(Number(toFieldType)))
      : toFieldType;
  }

  private normalizeFieldType(fieldType: number): number {
    return fieldType === 0 ? 0 : this.gameData.getSurfaceCatalog().normalize(fieldType);
  }

  /** Gibt die gebuchte Koloniebilanz zurück (Produktion je Ware nach allen Boosts). */
  async balanceAndProduce(
    colony: Colony,
    modifiers: ColonyBalanceModifiers,
    events: ColonyTickEvent[] = [],
  ): Promise<Map<number, number>> {
    const storageRows = await this.storageRepo.find({ where: { colonyId: colony.id } });
    const storage = new Map(storageRows.map((row) => [row.commodityId, row.amount]));
    const depositRows = new Map<number, ColonyDepositMining | AsteroidResourceDeposit>();
    // Fehlende Vorkommenszeilen legt der Tick an (die Ansicht nimmt die Katalog-Mindestmenge an).
    for (const commodityId of this.depositCommodityIds(colony, modifiers)) {
      const mining = await this.ensureDepositMining(colony, commodityId);
      if (mining) depositRows.set(commodityId, mining);
    }
    const depositsLeft = new Map([...depositRows].map(([id, row]) => [id, row.amountLeft]));

    const result = simulateColonyTick(this.gameData, colony, modifiers, { storage, depositsLeft, roll: Math.random });

    for (const entry of result.deactivations) {
      const field = colony.fields.find((candidate) => candidate.id === entry.fieldId)!;
      await this.buildingLifecycleService.deactivateBuilding(colony, field, this.gameData.getBuilding(entry.buildingId)!);
      const { fieldId: _fieldId, ...event } = entry;
      events.push({ type: 'BUILDING_DEACTIVATED', ...event, fieldIndex: field.fieldIndex });
    }

    for (const [commodityId, left] of result.depositsLeft) {
      const row = depositRows.get(commodityId);
      if (!row || row.amountLeft === left) continue;
      row.amountLeft = left;
      if ('celestialObjectId' in row) {
        await this.depositMiningRepo.manager.getRepository(AsteroidResourceDeposit).save(row);
      } else {
        await this.depositMiningRepo.save(row);
      }
    }

    const energyChanged = result.energy !== getColonyChangeable(colony).energy;
    if (energyChanged) setColonyEnergy(colony, result.energy);

    for (const [commodityId, amount] of result.booked) {
      if (amount < 0) {
        await this.colonyStorageService.lowerStorage(colony, commodityId, -amount);
      } else {
        await this.colonyStorageService.upperStorage(colony, commodityId, amount, result.balance.effectiveStorageMax);
      }
    }
    if (result.storageFull !== undefined) events.push({ type: 'STORAGE_FULL', commodityId: result.storageFull });
    const finalProduction = result.balance.productionDelta;
    if (finalProduction.size > 0) colony.storageUsed = result.storageUsed;

    if (energyChanged || finalProduction.size > 0 || result.deactivations.length > 0) {
      await this.colonyRepo.save(colony);
    }
    return finalProduction;
  }

  /** Wie die frühere Mangelprüfung: nur Waren mit Netto-Abbau in der Ausgangsbilanz. */
  private depositCommodityIds(colony: Colony, modifiers: ColonyBalanceModifiers): number[] {
    const balance = calculateColonyBalance(this.gameData, colony, modifiers);
    return [...balance.depositConsumption.keys()]
      .filter((id) => (balance.depositDelta.get(id) ?? 0) < 0)
      .sort((a, b) => a - b);
  }

  private async ensureDepositMining(
    colony: Colony,
    commodityId: number,
  ): Promise<ColonyDepositMining | AsteroidResourceDeposit | null> {
    assertOwnedColony(colony);
    if (colony.celestialObject?.objectType === 3) {
      const asteroidDepositRepo = this.depositMiningRepo.manager.getRepository(
        AsteroidResourceDeposit,
      );
      const existing = await asteroidDepositRepo.findOne({
        where: {
          userId: colony.userId,
          celestialObjectId: colony.celestialObject.id,
          commodityId,
        },
      });
      if (existing) return existing;
      return null;
    }
    const existing = await this.depositMiningRepo.findOne({
      where: { colonyId: colony.id, userId: colony.userId, commodityId },
    });
    if (existing) return existing;
    const def = this.gameData
      .getColonyClassDeposits(colony.colonyClassId)
      .find((deposit) => deposit.commodityId === commodityId);
    if (!def) return null;
    const mining = this.depositMiningRepo.create({
      userId: colony.userId,
      colonyId: colony.id,
      commodityId,
      amountLeft: rollDepositAmount(def),
    });
    await this.depositMiningRepo.save(mining);
    return mining;
  }

  /** Einwanderung aus der Koloniebilanz; `modifiers.lifeStandard` ist der Account-Pool vor dem Tick. */
  async growPopulation(colony: Colony, modifiers: ColonyBalanceModifiers): Promise<void> {
    const summary = this.colonyStatsService.calculateSummary(colony);
    const changeable = getColonyChangeable(colony);
    const currentPopulation = getEffectiveCurrentPopulation(colony);

    // STU `ProceedMigration`: compare with real housing; summary.maxHousing masks overcrowding.
    if (currentPopulation > (changeable.maxPopulation ?? 0)) {
      if (changeable.workless > 0) {
        const amount = this.randomInt(1, changeable.workless);
        adjustColonyPopulationParts(colony, 0, -amount);
        await this.createEmigrationEvent(
          colony,
          amount,
          'HOUSING',
          `${amount} Einwohner sind ausgewandert`,
        );
        await this.colonyRepo.save(colony);
      } else if (colony.population !== currentPopulation) {
        syncLegacyColonySnapshot(colony);
        await this.colonyRepo.save(colony);
      }
      return;
    }

    const populationLimit = changeable.populationLimit ?? 0;
    if (
      populationLimit > 0 &&
      currentPopulation > populationLimit &&
      changeable.workless > 0
    ) {
      const nextWorkless = Math.max(0, populationLimit - changeable.workers);
      const amount = changeable.workless - nextWorkless;
      adjustColonyPopulationParts(colony, 0, -amount);
      await this.createEmigrationEvent(
        colony,
        amount,
        'POPULATION_LIMIT',
        nextWorkless > 0
          ? `Es sind ${amount} Arbeitslose ausgewandert`
          : 'Es sind alle Arbeitslosen ausgewandert',
      );
    }

    const populationAfterMigration = getEffectiveCurrentPopulation(colony);
    const growth = calculateColonyBalance(this.gameData, colony, modifiers).growth;
    if (growth <= 0) {
      if (colony.population !== populationAfterMigration) {
        syncLegacyColonySnapshot(colony);
      }
      if (populationAfterMigration !== currentPopulation) {
        await this.colonyRepo.save(colony);
      }
      return;
    }

    const nextPopulation = Math.min(
      populationAfterMigration + growth,
      summary.effectivePopulationMax,
    );
    const actualGrowth = nextPopulation - populationAfterMigration;

    if (actualGrowth > 0) {
      adjustColonyPopulationParts(colony, 0, actualGrowth);
    } else {
      syncLegacyColonySnapshot(colony);
    }
    await this.colonyRepo.save(colony);
  }

  private async createEmigrationEvent(
    colony: Colony,
    amount: number,
    reason: 'HOUSING' | 'POPULATION_LIMIT',
    message: string,
  ): Promise<void> {
    if (colony.userId == null) return;
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId: colony.userId,
      type: ColonyEventType.EMIGRATION,
      severity: ColonyEventSeverity.INFO,
      message,
      payload: { amount, reason },
    });
  }
}
