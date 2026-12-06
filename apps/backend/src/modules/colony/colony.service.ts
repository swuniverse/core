import {
  COLONIZER_LIMIT_MESSAGE,
  ownsOperationalColonizer,
} from '../spacecraft/shipbuilding-core.service';
import { ShuttleService } from '../spacecraft/shuttle.service';
import { FlightSignatureService } from '../spacecraft/flight-signature.service';
import { ColonyTimingService } from './colony-timing.service';
import {
  Injectable,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ColonyTickEvent } from '@swuniverse/shared';
import { Repository } from 'typeorm';
import { Research, ResearchStatus } from '../research/entities/research.entity';
import { Colony } from './entities/colony.entity';
import { resolveColonyLocation } from './colony-location';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyShipBuildQueue } from './entities/colony-ship-build-queue.entity';
import { ColonyShipBuildplan } from './entities/colony-ship-buildplan.entity';
import {
  ColonyFabricationQueue,
  ColonyFabricationQueueType,
} from './entities/colony-fabrication-queue.entity';
import {
  ColonyCrewTrainingQueue,
  ColonyCrewTrainingQueueStatus,
} from './entities/colony-crew-training-queue.entity';
import {
  AlertState,
  Spacecraft,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import { SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import { initializeSpacecraftRuntimeSystems } from '../spacecraft/spacecraft-runtime-state.service';
import { matchesColonyOrbit } from '../spacecraft/spacecraft-field';
import { hangarBuildCosts } from './hangar-build-costs';
import { GameDataService, HangarShipDef } from '../game-data/game-data.service';
import { isFighterYardClass, moduleCount } from '../game-data/ship-class-rules';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import {
  ColonyInternalSummary,
  ColonyStatsService,
  adjustColonyPopulationParts,
  deductColonyEnergy,
  getColonyChangeable,
} from './colony-stats.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyStorageService } from './colony-storage.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import { recoverableReactorFuel } from '../spacecraft/reactor-fuel-profile';
import { SpacecraftTorpedoService } from '../spacecraft/spacecraft-torpedo.service';
import { ShipClassDiscoveryService } from '../spacecraft/ship-class-discovery.service';
import { ExplorationService } from '../starmap/exploration.service';
import { SystemTypeDiscoveryService } from '../starmap/system-type-discovery.service';
import { SYSTEM_TYPE_BY_ID } from '../starmap/starmap-system-types';
import { ColonyOwnershipService } from './colony-ownership.service';
import { ColonyAbandonmentService } from './colony-abandonment.service';
import { ColonySettingsService } from './colony-settings.service';
import {
  ColonyFabricationService,
  FabricationQueueResult,
} from './colony-fabrication.service';
import { ColonyOrbitService } from './colony-orbit.service';
import { ColonyProjectionService } from './colony-projection.service';
import { ColonyShipyardService } from './colony-shipyard.service';
import type { ShipModuleSelection } from '@swuniverse/shared';
import { ColonyConstructionService } from './colony-construction.service';
import { ColonyTickProcessorService } from './colony-tick-processor.service';
import { BuildingMassActionMode } from './colony-building-management.types';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import {
  ColonyEventSeverity,
  ColonyEventType,
} from '../messaging/colony-event.types';
import {
  ColonyOrbitAssignment,
  ColonyOrbitAssignmentMode,
} from './entities/colony-orbit-assignment.entity';
import {
  COLONY_BUILDING_ID_SETS,
  COLONY_FUNCTION_ID_SETS,
  COLONY_FUNCTION_IDS,
} from './colony.constants';

export type { ColonyTickEvent };

export interface ColonyTickResult {
  researchPoints: number;
  productionDelta: Map<number, number>;
  events: ColonyTickEvent[];
  pendingMessageEvents: ColonyTickEvent[];
}

@Injectable()
export class ColonyService {
  private readonly legacyShipyardBuildingIds =
    COLONY_BUILDING_ID_SETS.LEGACY_SHIPYARD;
  private readonly shipyardFunctionIds = COLONY_FUNCTION_ID_SETS.SHIPYARD;
  private readonly airfieldFunctionId = COLONY_FUNCTION_IDS.AIRFIELD;
  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyStorage)
    readonly storageRepo: Repository<ColonyStorage>,
    @InjectRepository(ColonyStats)
    _statsRepo: Repository<ColonyStats>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(CargoItem)
    private readonly cargoRepo: Repository<CargoItem>,
    @InjectRepository(Research)
    private readonly researchRepo: Repository<Research>,
    @InjectRepository(SpacecraftModule)
    private readonly spacecraftModuleRepo: Repository<SpacecraftModule>,
    @InjectRepository(ColonyCrewTrainingQueue)
    private readonly crewTrainingQueueRepo: Repository<ColonyCrewTrainingQueue>,
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    @InjectRepository(SpaceLocation)
    private readonly locationRepo: Repository<SpaceLocation>,
    private readonly gameData: GameDataService,
    private readonly unlockResolver: UnlockResolverService,
    private readonly colonyStatsService: ColonyStatsService,
    private readonly colonyEconomyService: ColonyEconomyService,
    private readonly colonyStorageService: ColonyStorageService,
    private readonly spacecraftStatsService: SpacecraftStatsService,
    private readonly colonyCrewService: ColonyCrewService,
    private readonly colonyDefenseService: ColonyDefenseService,
    private readonly colonyEventService: ColonyEventService,
    private readonly spacecraftTorpedoService: SpacecraftTorpedoService,
    private readonly colonyOwnershipService: ColonyOwnershipService,
    private readonly colonyAbandonmentService: ColonyAbandonmentService,
    private readonly colonySettingsService: ColonySettingsService,
    private readonly colonyFabricationService: ColonyFabricationService,
    private readonly colonyOrbitService: ColonyOrbitService,
    private readonly colonyProjectionService: ColonyProjectionService,
    private readonly colonyShipyardService: ColonyShipyardService,
    private readonly colonyConstructionService: ColonyConstructionService,
    private readonly colonyTickProcessorService: ColonyTickProcessorService,
    @Optional() private readonly shuttles?: ShuttleService,
    @Optional() private readonly flightSignatures?: FlightSignatureService,
    @Optional() private readonly timing?: ColonyTimingService,
    @Optional() private readonly exploration?: ExplorationService,
    @Optional()
    private readonly systemTypeDiscovery?: SystemTypeDiscoveryService,
    @Optional() private readonly shipClassDiscovery?: ShipClassDiscoveryService,
  ) {}

  giveUpColony(colonyId: number, userId: number, confirmation: string) {
    return this.colonyAbandonmentService.giveUpColony(
      colonyId,
      userId,
      confirmation,
    );
  }

  async activateBuildings(
    colonyId: number,
    userId: number,
    mode: BuildingMassActionMode,
    options: { fieldIndexes?: number[]; commodityId?: number } = {},
  ) {
    return this.colonyConstructionService.activateBuildings(
      colonyId,
      userId,
      mode,
      options,
    );
  }

  async deactivateBuildings(
    colonyId: number,
    userId: number,
    mode: BuildingMassActionMode,
    options: { fieldIndexes?: number[]; commodityId?: number } = {},
  ) {
    return this.colonyConstructionService.deactivateBuildings(
      colonyId,
      userId,
      mode,
      options,
    );
  }

  async getAvailableBuildings(
    userId: number,
    fieldType?: number,
    colonyId?: number,
  ) {
    return this.colonyConstructionService.getAvailableBuildings(
      userId,
      fieldType,
      colonyId,
    );
  }

  async getAvailableTerraforming(userId: number) {
    const completedTechIds =
      await this.unlockResolver.getCompletedTechIds(userId);
    return this.gameData
      .getAllTerraforming()
      .filter(
        (option) =>
          option.researchId == null || completedTechIds.has(option.researchId),
      );
  }

  async findAllByUser(userId: number) {
    const colonies = await this.colonyRepo.find({
      where: { userId, isAbandoned: false },
      relations: [
        'starSystem',
        'systemField',
        'celestialObject',
        'storage',
        'fields',
        'stats',
        'changeable',
      ],
      order: { id: 'ASC' },
    });
    const colonyIds = colonies.map((c) => c.id);
    const locationIds = colonies.flatMap((c) =>
      c.systemFieldId != null ? [c.systemFieldId] : [],
    );
    const [
      crewCounts,
      trainingQueues,
      signatureCounts,
      defendedIds,
      moduleJobs,
    ] = await Promise.all([
      this.colonyCrewService.getCrewCountsByColonyIds(colonyIds),
      this.crewTrainingQueueRepo.find({
        where: {
          userId,
          status: ColonyCrewTrainingQueueStatus.QUEUED,
        },
      }),
      this.flightSignatures?.countVisibleAt(locationIds, userId) ??
        new Map<number, number>(),
      this.colonyOrbitService.getDefendedColonyIds(colonyIds),
      this.colonyFabricationService.getQueuedModuleJobs(colonyIds),
    ]);
    const trainingByColony = new Map<number, number>();
    for (const q of trainingQueues) {
      trainingByColony.set(
        q.colonyId,
        (trainingByColony.get(q.colonyId) || 0) + q.amount,
      );
    }

    const moduleJobsByColony = new Map<number, typeof moduleJobs>();
    for (const job of moduleJobs) {
      const list = moduleJobsByColony.get(job.colonyId) ?? [];
      list.push(job);
      moduleJobsByColony.set(job.colonyId, list);
    }

    return colonies.map((colony) => {
      const location = resolveColonyLocation(colony);
      const summary = this.colonyStatsService.calculateSummary(colony);
      const crewLimit = this.colonyCrewService.getLocalCrewLimit(colony);
      const crewAssigned = crewCounts.get(colony.id) || 0;
      const crewInTraining = trainingByColony.get(colony.id) || 0;
      const productionDeltas: Array<{ commodityId: number; amount: number }> =
        [];
      for (const [commodityId, amount] of summary.productionDelta) {
        if (amount === 0) continue;
        const commodity = this.gameData.getCommodity(commodityId);
        if (commodity?.isEffect || commodity?.isDeposit) continue;
        productionDeltas.push({ commodityId, amount });
      }
      // STU CommodityConsumption: negative balance only, range = floor(stock / |balance|).
      const stock = new Map(
        (colony.storage ?? []).map((s) => [s.commodityId, s.amount]),
      );
      const consumption: Array<{
        commodityId: number;
        amount: number;
        rounds: number;
      }> = [];
      for (const { commodityId, amount } of productionDeltas) {
        if (amount >= 0) continue;
        if (!this.gameData.getCommodity(commodityId)?.isSaveable) continue;
        consumption.push({
          commodityId,
          amount,
          rounds: Math.floor((stock.get(commodityId) ?? 0) / -amount),
        });
      }
      consumption.sort(
        (a, b) =>
          (this.gameData.getCommodity(a.commodityId)?.sort ??
            Number.MAX_SAFE_INTEGER) -
            (this.gameData.getCommodity(b.commodityId)?.sort ??
              Number.MAX_SAFE_INTEGER) || a.commodityId - b.commodityId,
      );
      const terraformingJobs = (colony.fields ?? []).flatMap((f) => {
        const id = f.terraformingId;
        if (!id) return [];
        const terraforming = this.gameData.getTerraforming(id);
        // No start time is stored; it is the finish time minus the scaled duration.
        const total =
          terraforming && this.timing
            ? this.timing.scaleBuildTimeSeconds(terraforming.duration) * 1000
            : null;
        const remaining = f.terraformingFinishesAt
          ? f.terraformingFinishesAt.getTime() - Date.now()
          : null;
        return [
          {
            fieldIndex: f.fieldIndex,
            name: terraforming?.description ?? id,
            finishesAt: f.terraformingFinishesAt?.toISOString() ?? null,
            progress:
              total && remaining != null
                ? Math.min(100, Math.max(0, Math.round((1 - remaining / total) * 100)))
                : null,
          },
        ];
      });
      const colonyModuleJobs = (moduleJobsByColony.get(colony.id) ?? []).map(
        (job) => ({
          name:
            this.gameData.getFabricationItem(job.itemKey)?.displayName ??
            job.itemKey,
          amount: job.amount,
        }),
      );
      const activeBuildJobs = (colony.fields ?? [])
        .filter((f) => f.isBuilding && f.buildingId)
        .map((f) => ({
          activateAfterBuild: f.activateAfterBuild,
          fieldIndex: f.fieldIndex,
          buildingId: f.buildingId!,
          buildingName:
            this.gameData.getBuilding(f.buildingId!)?.name ||
            `#${f.buildingId}`,
          finishesAt: f.buildFinishesAt?.toISOString() || null,
        }));

      const base = this.colonyProjectionService.toColonySummary(colony);
      delete (base as any).fields;
      (base as any).population = summary.effectiveState.population.current;
      (base as any).populationMax = summary.effectivePopulationMax;
      (base as any).energyMax = summary.effectiveState.energy.max;
      (base as any).storageMax = summary.effectiveStorageMax;
      return Object.assign(base, {
        signatureCount:
          (colony.systemFieldId != null &&
            signatureCounts.get(colony.systemFieldId)) ||
          0,
        overview: {
          location: {
            x: location?.x ?? colony.posX,
            y: location?.y ?? colony.posY,
            systemName: colony.starSystem?.name ?? null,
            systemX: colony.starSystem?.cx ?? null,
            systemY: colony.starSystem?.cy ?? null,
            systemTypeId: colony.starSystem?.systemTypeId ?? null,
          },
          status: {
            blocked: colony.stats?.isBlockaded ?? false,
            defended: defendedIds.has(colony.id),
          },
          population: {
            current: summary.effectiveState.population.current,
            max: summary.effectiveState.population.maxHousing,
            immigration: this.calculatePopulationGrowth(colony, summary),
          },
          energy: {
            current: summary.effectiveState.energy.current,
            max: summary.effectiveState.energy.max,
            production: summary.effectiveState.energy.delta,
          },
          storage: {
            current: summary.effectiveState.storage.current,
            max: summary.effectiveState.storage.max,
            production: summary.effectiveState.storage.delta,
          },
        },
        crewSummary: {
          assigned: crewAssigned,
          limit: crewLimit,
          inTraining: crewInTraining,
        },
        productionDeltas,
        consumption,
        terraformingJobs,
        moduleJobs: colonyModuleJobs,
        activeBuildJobs,
        storage: (colony.storage ?? []).map((item) => ({
          commodityId: item.commodityId,
          amount: item.amount,
        })),
      });
    });
  }

  async findOne(
    colonyId: number,
    userId: number,
    isAdmin = false,
  ): Promise<Colony> {
    const colony = await this.colonyOwnershipService.findOwnedColony(
      colonyId,
      userId,
    );
    return this.colonyProjectionService.toColonyDetail(colony, userId, isAdmin);
  }

  async getCurrentObjective(userId: number) {
    const colonies = await this.colonyRepo.find({
      where: { userId, isAbandoned: false },
      relations: ['fields'],
      order: { id: 'ASC' },
    });
    if (colonies.length === 0) {
      return {
        key: 'CLAIM_HOMEWORLD',
        label: 'Heimatwelt waehlen',
        description: 'Waehle deinen ersten Planeten und gruende deine Kolonie.',
        href: '/claim-colony',
        completed: false,
      };
    }

    const completedResearch = await this.researchRepo.find({
      where: { userId, status: ResearchStatus.COMPLETED },
    });
    const completedTechIds = new Set(completedResearch.map((r) => r.techId));
    const activeResearch = await this.researchRepo.findOne({
      where: { userId, status: ResearchStatus.IN_PROGRESS },
    });
    const primaryColony = colonies[0];
    const hasCompletedShipyard = colonies.some((colony) =>
      colony.fields?.some((field) => this.isShipyardField(field, false)),
    );
    const hasShipyardInProgress = colonies.some((colony) =>
      colony.fields?.some((field) => this.isShipyardField(field, true)),
    );
    const shipCount = await this.shipRepo.count({ where: { userId } });

    const isKlingon = completedTechIds.has(1003);
    const foodTechId = isKlingon ? 220103 : 220101;
    const waterPowerTechId = isKlingon ? 230103 : 230101;
    const chemistryTechId = isKlingon ? 254003 : 254001;

    if (!completedTechIds.has(foodTechId)) {
      const tech = this.gameData.getTech(foodTechId);
      return {
        key: 'RESEARCH_FOOD',
        label: `${tech?.name ?? 'Nahrungsforschung'} erforschen`,
        description:
          activeResearch?.techId === foodTechId
            ? 'Forschung laeuft. Fehlt Baumaterial, pausiert der Fortschritt automatisch.'
            : 'Erweitere deine Nahrungsproduktion auf Wasserfelder. Kostet Baumaterial pro Tick.',
        href: `/research?focus=${foodTechId}`,
        completed: false,
        colonyId: primaryColony.id,
      };
    }

    if (!completedTechIds.has(waterPowerTechId)) {
      const tech = this.gameData.getTech(waterPowerTechId);
      return {
        key: 'RESEARCH_WATER_POWER',
        label: `${tech?.name ?? 'Wasserenergieanlage'} erforschen`,
        description:
          activeResearch?.techId === waterPowerTechId
            ? 'Forschung laeuft. Fehlt Baumaterial, pausiert der Fortschritt automatisch.'
            : 'Schalte eine fruehe Energieoption fuer Wasserfelder frei.',
        href: `/research?focus=${waterPowerTechId}`,
        completed: false,
        colonyId: primaryColony.id,
      };
    }

    if (!completedTechIds.has(chemistryTechId)) {
      const tech = this.gameData.getTech(chemistryTechId);
      return {
        key: 'RESEARCH_BASIC_CHEMISTRY',
        label: `${tech?.name ?? 'Grundstoffchemie'} erforschen`,
        description:
          activeResearch?.techId === chemistryTechId
            ? 'Forschung laeuft. Fehlt Baumaterial, pausiert der Fortschritt automatisch.'
            : 'Schalte chemische Komponenten als naechsten Industriezweig frei.',
        href: `/research?focus=${chemistryTechId}`,
        completed: false,
        colonyId: primaryColony.id,
      };
    }

    const shipyardUnlocked = await this.unlockResolver.isBuildingUnlocked(
      userId,
      11,
    );
    if (!shipyardUnlocked) {
      const nextResearch = this.getNextAvailableResearch(completedTechIds);
      if (nextResearch) {
        return {
          key: `RESEARCH_${nextResearch.id}`,
          label: `${nextResearch.name} erforschen`,
          description: nextResearch.mappedCommodityId
            ? `Kostet ${this.gameData.getCommodity(nextResearch.mappedCommodityId)?.name ?? 'Ressourcen'} pro Tick.`
            : 'Schaltet den naechsten Entwicklungsschritt frei.',
          href: `/research?focus=${nextResearch.id}`,
          completed: false,
          colonyId: primaryColony.id,
        };
      }
    }

    if (shipyardUnlocked && !hasCompletedShipyard) {
      return {
        key: hasShipyardInProgress ? 'SHIPYARD_BUILDING' : 'BUILD_SHIPYARD_HUB',
        label: hasShipyardInProgress
          ? 'Werfthub fertigstellen'
          : 'Werfthub bauen',
        description: hasShipyardInProgress
          ? 'Der Werfthub ist im Bau. Nach Fertigstellung beginnt der Schiffbaupfad.'
          : 'Baue einen Werfthub auf einem passenden Koloniefeld.',
        href: `/colonies?selected=${primaryColony.id}`,
        completed: false,
        colonyId: primaryColony.id,
      };
    }

    if (shipCount === 0) {
      return {
        key: 'BUILD_FIRST_SHIP',
        label: 'Erstes Schiff bauen',
        description:
          'Deine Werft ist bereit. Plane jetzt dein erstes Schiff mit Kosten und Bauzeit.',
        href: `/colonies?selected=${primaryColony.id}`,
        completed: false,
        colonyId: primaryColony.id,
      };
    }

    return {
      key: 'OPEN_SPACECRAFT',
      label: 'Erstes Schiff einsetzen',
      description:
        'Dein erstes Schiff ist bereit. Jetzt werden Bewegung, Erkundung und Transfer relevant.',
      href: '/spacecraft',
      completed: true,
      colonyId: primaryColony.id,
    };
  }

  private getNextAvailableResearch(completedTechIds: Set<number>) {
    return this.gameData
      .getTechTree()
      .filter((tech) => !tech.hidden && !tech.excludeFromNormalProgression)
      .filter((tech) => {
        if (tech.id === 1001 || tech.id === 1003) return false;
        return true;
      })
      .filter((tech) => !completedTechIds.has(tech.id))
      .filter((tech) =>
        tech.dependencies.every((dependency) => {
          if (dependency.type === 'EXCLUDE') {
            return !dependency.techIds.some((id) => completedTechIds.has(id));
          }
          if (dependency.type === 'REQUIRE_SOME') {
            return dependency.techIds.some((id) => completedTechIds.has(id));
          }
          return dependency.techIds.every((id) => completedTechIds.has(id));
        }),
      )
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id)[0];
  }

  async rename(
    colonyId: number,
    userId: number,
    name: string,
  ): Promise<Colony> {
    return this.colonySettingsService.rename(colonyId, userId, name);
  }

  async setPopulationLimit(
    colonyId: number,
    userId: number,
    limit: number,
  ): Promise<{ populationLimit: number }> {
    return this.colonySettingsService.setPopulationLimit(
      colonyId,
      userId,
      limit,
    );
  }

  async setImmigration(
    colonyId: number,
    userId: number,
    enabled: boolean,
  ): Promise<{ immigrationEnabled: boolean }> {
    return this.colonySettingsService.setImmigration(colonyId, userId, enabled);
  }

  async setColonyMessage(
    colonyId: number,
    userId: number,
    message: string | null,
  ): Promise<{ colonyMessage: string | null }> {
    return this.colonySettingsService.setColonyMessage(
      colonyId,
      userId,
      message,
    );
  }

  async discardStorage(
    colonyId: number,
    userId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ): Promise<{
    discarded: Array<{ commodityId: number; amount: number; name: string }>;
  }> {
    return this.colonySettingsService.discardStorage(colonyId, userId, items);
  }

  async build(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    buildingId: number,
    activateAfterBuild = true,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.build(
      colonyId,
      userId,
      fieldIndex,
      buildingId,
      activateAfterBuild,
    );
  }

  private async deductBuildCosts(
    colony: Colony,
    resourceCosts: Array<{ commodityId: number; amount: number }>,
  ): Promise<void> {
    const costMap: [number, number][] = resourceCosts.map((cost) => [
      cost.commodityId,
      cost.amount,
    ]);

    for (const [commodityId, required] of costMap) {
      if (required <= 0) continue;
      const storage = await this.storageRepo.findOne({
        where: { colonyId: colony.id, commodityId },
      });
      const available = storage?.amount || 0;
      if (available < required) {
        const commodity = this.gameData.getCommodity(commodityId);
        throw new BadRequestException(
          `Not enough ${commodity?.name || `resource #${commodityId}`}: need ${required}, have ${available}`,
        );
      }
    }

    await Promise.all(
      costMap
        .filter(([, required]) => required > 0)
        .map(([commodityId, required]) =>
          this.colonyStorageService.lowerStorage(colony, commodityId, required),
        ),
    );
  }

  async demolish(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.demolish(
      colonyId,
      userId,
      fieldIndex,
    );
  }

  async repairBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.repairBuilding(
      colonyId,
      userId,
      fieldIndex,
    );
  }

  async getBuildingRepairPreview(
    colonyId: number,
    userId: number,
    fieldIndexes?: number[],
  ) {
    return this.colonyConstructionService.getBuildingRepairPreview(
      colonyId,
      userId,
      fieldIndexes,
    );
  }

  async repairDamagedBuildings(
    colonyId: number,
    userId: number,
    fieldIndexes?: number[],
  ) {
    return this.colonyConstructionService.repairDamagedBuildings(
      colonyId,
      userId,
      fieldIndexes,
    );
  }

  async terraformField(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    terraformingId: string,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.terraformField(
      colonyId,
      userId,
      fieldIndex,
      terraformingId,
    );
  }

  async buildDome(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.buildDome(
      colonyId,
      userId,
      fieldIndex,
    );
  }

  async repairWreck(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.repairWreck(
      colonyId,
      userId,
      fieldIndex,
    );
  }

  async upgradeBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    upgradeId: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.upgradeBuilding(
      colonyId,
      userId,
      fieldIndex,
      upgradeId,
    );
  }

  async setActivateAfterBuild(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    activateAfterBuild: boolean,
  ): Promise<void> {
    return this.colonyConstructionService.setActivateAfterBuild(
      colonyId,
      userId,
      fieldIndex,
      activateAfterBuild,
    );
  }

  async toggleBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    return this.colonyConstructionService.toggleBuilding(
      colonyId,
      userId,
      fieldIndex,
    );
  }

  async setShieldFrequency(
    colonyId: number,
    userId: number,
    frequency: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const changeable = getColonyChangeable(colony);
    const maxShields = this.getMaxShields(colony);
    if (maxShields <= 0 || !this.hasActiveBuildingFunction(colony, 24)) {
      throw new BadRequestException('Active shield generator required');
    }
    this.colonyDefenseService.syncShieldCapacity(colony, maxShields);
    changeable.shieldFrequency = frequency;
    await this.colonyRepo.save(colony);
    return colony;
  }

  async setDefenseTorpedoType(
    colonyId: number,
    userId: number,
    torpedoTypeId: number | null,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    if (!this.hasActiveBuildingFunction(colony, 27)) {
      throw new BadRequestException('Active particle phalanx required');
    }
    if (torpedoTypeId != null) {
      const torpedoType = this.gameData.getTorpedoType(torpedoTypeId);
      const allowed =
        torpedoType != null &&
        (torpedoType.researchId == null ||
          (await this.unlockResolver.hasTech(userId, torpedoType.researchId)));
      if (!allowed) {
        throw new BadRequestException('Unerlaubter Torpedo-Typ');
      }
    }
    this.colonyDefenseService.setTorpedoType(colony, torpedoTypeId);
    await this.colonyRepo.save(colony);
    return colony;
  }

  async loadShields(
    colonyId: number,
    userId: number,
    amount: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const changeable = getColonyChangeable(colony);
    const maxShields = this.getMaxShields(colony);
    if (maxShields <= 0 || !this.hasActiveBuildingFunction(colony, 24)) {
      throw new BadRequestException('Active shield generator required');
    }
    const loaded = this.colonyDefenseService.loadShields(
      colony,
      amount,
      maxShields,
    );
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId,
      type: ColonyEventType.SHIELDS_LOADED,
      severity: ColonyEventSeverity.INFO,
      message: `Kolonieschilde wurden um ${loaded} Punkte geladen.`,
      payload: {
        amount: loaded,
        current: changeable.shields,
        max: maxShields,
      },
    });
    await this.colonyRepo.save(colony);
    return colony;
  }

  private getActiveBuildingFunctionIds(colony: Colony): number[] {
    return this.colonyEconomyService.getActiveFunctionIds(colony);
  }

  private getMaxShields(colony: Colony): number {
    return this.colonyDefenseService.calculateMaxShieldsByFunctions(
      this.getActiveBuildingFunctionIds(colony),
    );
  }

  private hasActiveBuildingFunction(
    colony: Colony,
    functionId: number,
  ): boolean {
    return this.colonyEconomyService.hasActiveFunction(colony, functionId);
  }

  private hasActiveAirfield(colony: Colony): boolean {
    return this.hasActiveBuildingFunction(colony, this.airfieldFunctionId);
  }

  /** Jägerwerft: standalone, or part of Raumbahnhof and up. Builds fighters and shuttles; the Landefeld never does. */
  private hasActiveFighterShipyard(colony: Colony): boolean {
    return this.hasActiveBuildingFunction(
      colony,
      COLONY_FUNCTION_IDS.FIGHTER_SHIPYARD,
    );
  }

  /** Fighters and shuttles are hangar hulls of the Jägerwerft; everything else belongs to the Landefeld. */
  private isFighterYardHull(shipClass: ShipClassDef): boolean {
    return isFighterYardClass(shipClass);
  }

  private hasActiveHangarRumpFacility(colony: Colony): boolean {
    return this.hasActiveAirfield(colony) || this.hasActiveFighterShipyard(colony);
  }

  private getHangarDefForShipClass(
    shipClass: ShipClassDef,
  ): HangarShipDef | undefined {
    return this.gameData.getHangarShipDef(shipClass.key);
  }

  async queueCrewTraining(
    colonyId: number,
    userId: number,
    amount: number,
  ): Promise<ColonyCrewTrainingQueue> {
    const colony = await this.findOne(colonyId, userId);
    const trainingFacility =
      this.colonyEconomyService.getCrewTrainingFacility(colony);
    if (!trainingFacility.present) {
      throw new BadRequestException('Crew training facility required');
    }
    if (!trainingFacility.active) {
      throw new BadRequestException('Crew training facility must be active');
    }
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException('Amount must be positive');
    }
    const changeable = getColonyChangeable(colony);

    const [remainingGlobal, trainableGlobal, inTraining, freeLocal] =
      await Promise.all([
        this.colonyCrewService.getRemainingCount(userId),
        this.colonyCrewService.getTrainableCount(userId),
        this.colonyCrewService.getInTrainingCount(userId),
        this.colonyCrewService.getFreeAssignmentCount(colony),
      ]);
    const trainableNow = this.getColonyTrainableCrewNow(
      colony,
      trainableGlobal,
      inTraining,
    );
    const finalAmount = Math.min(
      amount,
      remainingGlobal,
      trainableNow,
      freeLocal,
      changeable.workless,
    );
    if (finalAmount <= 0) {
      throw new BadRequestException('No crew can currently be trained');
    }

    adjustColonyPopulationParts(colony, 0, -finalAmount);
    await this.colonyRepo.save(colony);

    const queue = this.crewTrainingQueueRepo.create({
      colonyId: colony.id,
      userId,
      amount: finalAmount,
      status: ColonyCrewTrainingQueueStatus.QUEUED,
    });
    return this.crewTrainingQueueRepo.save(queue);
  }

  async queueFabrication(
    colonyId: number,
    userId: number,
    queueType: ColonyFabricationQueueType,
    itemKey: string,
    amount: number,
    buildingFunctionId: number,
  ): Promise<FabricationQueueResult> {
    return this.colonyFabricationService.queueFabrication(
      colonyId,
      userId,
      queueType,
      itemKey,
      amount,
      buildingFunctionId,
    );
  }

  queueFabricationBatch(
    colonyId: number,
    userId: number,
    buildingFunctionId: number,
    items: Array<{ itemKey: string; amount: number }>,
  ) {
    return this.colonyFabricationService.queueFabricationBatch(
      colonyId,
      userId,
      buildingFunctionId,
      items,
    );
  }

  async cancelFabricationQueue(
    colonyId: number,
    userId: number,
    queueId: number,
    amount?: number,
  ): Promise<ColonyFabricationQueue> {
    return this.colonyFabricationService.cancelFabricationQueue(
      colonyId,
      userId,
      queueId,
      amount,
    );
  }

  async landShip(
    colonyId: number,
    userId: number,
    shipId: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    if (!this.hasActiveAirfield(colony)) {
      throw new BadRequestException('Active airfield required');
    }
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: ['location', 'location.systemField'],
    });
    if (!ship) throw new NotFoundException('Spacecraft not found');
    if (!this.canManageOrbitShip(colony, ship)) {
      throw new BadRequestException('Ship is not in colony orbit');
    }
    const shipClass = await this.shipClassRepo.findOneBy({
      id: ship.shipClassId,
    });
    if (!shipClass) throw new BadRequestException('Unknown ship class');
    const hangarDef = this.getHangarDefForShipClass(shipClass);
    if (!hangarDef) throw new BadRequestException('Ship cannot land in hangar');
    if (this.shuttles && ['SHUTTLE', 'WORKBEE'].includes(shipClass.role)) {
      await this.shuttles.land(shipId, userId, colonyId);
      return this.findOne(colonyId, userId);
    }

    const [freeAssignmentCount, assignedCrew] = await Promise.all([
      this.colonyCrewService.getFreeAssignmentCount(colony),
      this.colonyCrewService.getAssignedToShipCount(ship.id),
    ]);
    if (assignedCrew > freeAssignmentCount) {
      throw new BadRequestException('Not enough colony crew capacity');
    }
    const maxStorage =
      this.colonyStatsService.calculateSummary(colony).effectiveStorageMax;
    const cargo = await this.cargoRepo.find({
      where: { spacecraftId: ship.id },
    });
    const cargoAmount = cargo.reduce((sum, item) => sum + item.amount, 0);
    const freeStorage = await this.colonyStorageService.getFreeStorage(
      colony,
      maxStorage,
    );
    if (freeStorage < cargoAmount + 1) {
      throw new BadRequestException('Not enough colony storage capacity');
    }

    await Promise.all(
      cargo.map(async (item) => {
        await this.colonyStorageService.upperStorage(
          colony,
          item.commodityId,
          item.amount,
          maxStorage,
        );
        item.amount = 0;
        return this.cargoRepo.save(item);
      }),
    );
    await this.colonyStorageService.upperStorage(
      colony,
      hangarDef.hangarCommodityId,
      1,
      maxStorage,
    );
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId,
      type: ColonyEventType.SHIP_LANDED,
      severity: ColonyEventSeverity.INFO,
      message: `${ship.name} ist auf der Kolonie gelandet.`,
      payload: {
        shipId: ship.id,
        shipClassId: ship.shipClassId,
        hangarCommodityId: hangarDef.hangarCommodityId,
      },
    });
    await this.colonyCrewService.landCrewWithShip(colony, ship);
    await this.shipRepo.remove(ship);
    return this.findOne(colonyId, userId);
  }

  private getHangarBuildCosts(
    hangarDef: HangarShipDef,
    amount: number,
  ): Array<{ commodityId: number; amount: number }> {
    return hangarBuildCosts(hangarDef, amount, (id) =>
      this.gameData.getFabricationItemByOutputCommodity?.(id),
    );
  }

  async buildAirfieldRump(
    colonyId: number,
    userId: number,
    shipClassId: number,
    amount = 1,
  ): Promise<Colony & { message: string }> {
    const colony = await this.findOne(colonyId, userId);
    if (!this.hasActiveHangarRumpFacility(colony)) {
      throw new BadRequestException('Active airfield required');
    }
    if (!Number.isInteger(amount) || amount <= 0 || amount > 50) {
      throw new BadRequestException('Amount must be between 1 and 50');
    }
    const shipClass = await this.shipClassRepo.findOneBy({ id: shipClassId });
    if (!shipClass || shipClass.isNpc) {
      throw new BadRequestException('Unknown ship class');
    }
    const hangarDef = this.getHangarDefForShipClass(shipClass);
    if (!hangarDef)
      throw new BadRequestException('Ship class is not hangar-buildable');
    if (hangarDef.salvageOnly) {
      throw new BadRequestException('Ship class can only be salvaged');
    }
    if (this.isFighterYardHull(shipClass)) {
      if (!this.hasActiveFighterShipyard(colony))
        throw new BadRequestException(
          'Jäger, Shuttles und Arbeitsdroiden werden in der Jägerwerft gebaut, nicht am Landefeld',
        );
    } else if (!this.hasActiveHangarRumpFacility(colony)) {
      throw new BadRequestException('Active airfield required');
    }
    const unlocked = await this.unlockResolver.isShipClassBuildable(
      userId,
      shipClass.id,
    );
    if (!unlocked) throw new BadRequestException('Ship class is not unlocked');

    // STU BuildAirfieldRump: build piece by piece while EPS and goods last.
    const changeable = getColonyChangeable(colony);
    const unitCosts = this.getHangarBuildCosts(hangarDef, 1);
    let built = amount;
    let shortage = '';
    const limit = (possible: number, reason: () => string) => {
      if (possible < built) {
        built = possible;
        shortage = reason();
      }
    };
    if (hangarDef.buildEnergyCost > 0) {
      limit(
        Math.floor(changeable.energy / hangarDef.buildEnergyCost),
        () =>
          `Nicht genug Energie: benötigt ${hangarDef.buildEnergyCost}, vorhanden ${changeable.energy}`,
      );
    }
    for (const cost of unitCosts) {
      if (cost.amount <= 0) continue;
      const storage = await this.storageRepo.findOne({
        where: { colonyId: colony.id, commodityId: cost.commodityId },
      });
      const available = storage?.amount ?? 0;
      limit(
        Math.floor(available / cost.amount),
        () =>
          `Nicht genug ${this.gameData.getCommodity(cost.commodityId)?.name ?? `Ware #${cost.commodityId}`}: benötigt ${cost.amount}, vorhanden ${available}`,
      );
    }
    if (built <= 0) throw new BadRequestException(shortage);
    await this.deductBuildCosts(
      colony,
      this.getHangarBuildCosts(hangarDef, built),
    );
    deductColonyEnergy(colony, hangarDef.buildEnergyCost * built);
    await this.colonyRepo.save(colony);

    const maxStorage =
      this.colonyStatsService.calculateSummary(colony).effectiveStorageMax;
    const stored = await this.colonyStorageService.upperStorage(
      colony,
      hangarDef.hangarCommodityId,
      built,
      maxStorage,
    );
    if (stored < built) {
      throw new BadRequestException('Not enough colony storage capacity');
    }
    const message =
      built < amount
        ? `${hangarDef.displayName}: Es wurden daher nur ${built} Stück gebaut`
        : `${built} × ${hangarDef.displayName} gebaut`;
    return Object.assign(await this.findOne(colonyId, userId), { message });
  }

  async startHangarShip(
    colonyId: number,
    userId: number,
    shipClassId: number,
    name?: string,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const shipClass = await this.shipClassRepo.findOneBy({ id: shipClassId });
    if (!shipClass || shipClass.isNpc) {
      throw new BadRequestException('Unknown ship class');
    }
    if (
      !this.hasActiveAirfield(colony) &&
      !(this.isFighterYardHull(shipClass) && this.hasActiveFighterShipyard(colony))
    ) {
      throw new BadRequestException('Active airfield required');
    }
    const hangarDef = this.getHangarDefForShipClass(shipClass);
    if (!hangarDef)
      throw new BadRequestException('Ship class is not startable from hangar');
    if (
      shipClass.isColonizer &&
      (await ownsOperationalColonizer(
        (options) => this.shipRepo.count(options),
        userId,
      ))
    ) {
      throw new BadRequestException(COLONIZER_LIMIT_MESSAGE);
    }
    const changeable = getColonyChangeable(colony);
    if (changeable.energy < hangarDef.startEnergyCost) {
      throw new BadRequestException(
        `Nicht genug Energie: benötigt ${hangarDef.startEnergyCost}, vorhanden ${changeable.energy}`,
      );
    }
    const crewRequired = hangarDef.crewRequired;
    const availableCrew = await this.colonyCrewService.getAvailableColonyCrew(
      colony.id,
    );
    if (availableCrew.length < crewRequired) {
      throw new BadRequestException(
        `Nicht genug ausgebildete Crew: benötigt ${crewRequired}, vorhanden ${availableCrew.length}`,
      );
    }

    for (const cost of hangarDef.startCosts ?? []) {
      const have =
        colony.storage?.find((row) => row.commodityId === cost.commodityId)
          ?.amount ?? 0;
      if (have < cost.amount) {
        const name =
          this.gameData.getCommodity(cost.commodityId)?.name ??
          `Ware #${cost.commodityId}`;
        throw new BadRequestException(
          `Nicht genug ${name}: benötigt ${cost.amount}, vorhanden ${have}`,
        );
      }
    }
    await this.colonyStorageService.lowerStorage(
      colony,
      hangarDef.hangarCommodityId,
      1,
    );
    for (const cost of hangarDef.startCosts ?? []) {
      await this.colonyStorageService.lowerStorage(
        colony,
        cost.commodityId,
        cost.amount,
      );
    }
    deductColonyEnergy(colony, hangarDef.startEnergyCost);
    await this.colonyRepo.save(colony);
    const ship = await this.createShipFromClass(
      colony,
      userId,
      shipClass,
      name?.trim() || shipClass.name,
    );
    ship.crew = 0;
    ship.crewRequired = crewRequired;
    const savedShip = await this.shipRepo.save(ship);
    const installedModules = await this.createDefaultModulesForHangarShip(
      savedShip.id,
      hangarDef,
    );
    if (crewRequired > 0) {
      await this.colonyCrewService.transferCrewFromColonyToShip(
        colony,
        savedShip,
        crewRequired,
      );
    }
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId,
      type: ColonyEventType.HANGAR_SHIP_STARTED,
      severity: ColonyEventSeverity.INFO,
      message: `${savedShip.name} wurde aus dem Hangar gestartet.`,
      payload: {
        shipId: savedShip.id,
        shipClassId: shipClass.id,
        hangarCommodityId: hangarDef.hangarCommodityId,
      },
    });
    if (
      hangarDef.defaultTorpedoCommodityId &&
      hangarDef.defaultTorpedoAmount > 0
    ) {
      const torpedoType = this.gameData.getTorpedoTypeByCommodity(
        hangarDef.defaultTorpedoCommodityId,
      );
      if (torpedoType) {
        try {
          await this.spacecraftTorpedoService.loadFromColony(
            colony,
            savedShip,
            torpedoType.id,
            hangarDef.defaultTorpedoAmount,
          );
        } catch {
          // STU starts even if default torpedo loading cannot be fully satisfied.
        }
      }
    }
    this.spacecraftStatsService.applyStats(
      savedShip,
      shipClass,
      installedModules,
      await this.spacecraftStatsService.warpdriveFactor(savedShip.userId),
    );
    savedShip.crewRequired = hangarDef.crewRequired;
    savedShip.crewMax = Math.max(savedShip.crewMax, savedShip.crewRequired);
    // Every ship leaves the planet fully loaded and undamaged, module hull and shield points included.
    this.spacecraftStatsService.fillResources(savedShip);
    savedShip.hull = savedShip.hullMax;
    savedShip.shields = savedShip.shieldsMax;
    savedShip.modules = installedModules;
    savedShip.shipClass = shipClass;
    if (['SHUTTLE', 'WORKBEE'].includes(shipClass.role)) {
      savedShip.shuttleCommodityId = hangarDef.hangarCommodityId;
    }
    initializeSpacecraftRuntimeSystems(savedShip);
    await this.shipRepo.save(savedShip);
    await this.recordAirfieldStartEntries(
      userId,
      colony,
      shipClass.id,
      savedShip.id,
    );
    return this.findOne(colonyId, userId);
  }

  /** STU `StartAirfieldShip`: database entries for system, system type and hull. */
  private async recordAirfieldStartEntries(
    userId: number,
    colony: Colony,
    shipClassId: number,
    spacecraftId: number,
  ): Promise<void> {
    const field = colony.systemFieldId
      ? await this.systemFieldRepo.findOne({
          where: { id: colony.systemFieldId },
          relations: ['starSystem'],
        })
      : null;
    const system = field?.starSystem;
    if (system) {
      await this.exploration?.discoverCatalogSystem(
        userId,
        system,
        'AIRFIELD_START',
      );
      // Unknown legacy system types have no database entry.
      if (SYSTEM_TYPE_BY_ID[system.systemTypeId])
        await this.systemTypeDiscovery?.discover({
          userId,
          systemTypeId: system.systemTypeId,
          source: 'AIRFIELD_START',
          spacecraftId,
        });
    }
    await this.shipClassDiscovery?.discover({
      userId,
      shipClassId,
      sourceSpacecraftId: spacecraftId,
      targetSpacecraftId: spacecraftId,
      source: 'AIRFIELD_START',
    });
  }

  private async createDefaultModulesForHangarShip(
    spacecraftId: number,
    hangarDef: HangarShipDef,
  ): Promise<SpacecraftModule[]> {
    const modules: SpacecraftModule[] = [];
    for (const commodityId of hangarDef.defaultModuleCommodityIds ?? []) {
      const item =
        this.gameData.getFabricationItemByOutputCommodity(commodityId);
      if (!item?.moduleType) continue;
      modules.push(
        await this.spacecraftModuleRepo.save(
          this.spacecraftModuleRepo.create({
            spacecraftId,
            moduleType: item.moduleType,
            category: item.shipyardType ?? item.moduleCategory ?? 'UNKNOWN',
            level: item.moduleLevel ?? 1,
            integrity: 100,
            cooldown: 0,
            isActive: true,
          }),
        ),
      );
    }
    return modules;
  }

  async disassembleShip(
    colonyId: number,
    userId: number,
    shipId: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: ['location', 'location.systemField'],
    });
    if (!ship) throw new NotFoundException('Spacecraft not found');
    if (!this.canManageOrbitShip(colony, ship)) {
      throw new BadRequestException('Ship is not in colony orbit');
    }
    const changeable = getColonyChangeable(colony);
    if (changeable.energy < 20) {
      throw new BadRequestException('20 energy required to disassemble ship');
    }
    const freeAssignmentCount =
      await this.colonyCrewService.getFreeAssignmentCount(colony);
    if (ship.crew > freeAssignmentCount) {
      throw new BadRequestException('Not enough colony crew capacity');
    }

    const shipClass = await this.shipClassRepo.findOneBy({
      id: ship.shipClassId,
    });
    if (!shipClass || shipClass.isNpc) {
      throw new BadRequestException('Unknown ship class');
    }
    // STU `ShipDisassemblyProvider`: a matching shipyard building, active or not.
    this.assertShipyardCompatibility(
      shipClass,
      this.getShipyardFunctionIds(colony),
    );

    const [modules, torpedoes] = await Promise.all([
      this.spacecraftModuleRepo.find({
        where: { spacecraftId: ship.id },
        order: { id: 'ASC' },
      }),
      this.spacecraftTorpedoService.getStorage(ship.id),
    ]);
    // STU `SpacecraftRemover` drops the cargo; it is deleted with the ship.
    await this.colonyCrewService.transferCrewFromShipToColony(
      colony,
      ship,
      ship.crew,
    );

    const maxStorage =
      this.colonyStatsService.calculateSummary(colony).effectiveStorageMax;
    const fabricationItems = this.gameData.getAllFabricationItems();
    for (const module of modules) {
      const item = fabricationItems.find(
        (candidate) =>
          candidate.queueType === ColonyFabricationQueueType.MODULE &&
          candidate.moduleType === module.moduleType &&
          (candidate.shipyardType ?? module.category) === module.category &&
          (candidate.moduleLevel ?? module.level) === module.level,
      );
      // STU uses a 1..100 roll against ceil(50 * system health / 100).
      const chance = Math.ceil(
        (50 * Math.max(0, Math.min(100, module.integrity))) / 100,
      );
      // A base module slot held several identical modules (moduleCount); each one rolls for its return.
      for (let held = 0; held < moduleCount(shipClass.sizeClass, module.category); held++) {
        if (item && Math.floor(Math.random() * 100) + 1 <= chance) {
          await this.colonyStorageService.upperStorage(
            colony,
            item.outputCommodityId,
            1,
            maxStorage,
          );
        }
      }
    }
    for (const item of [
      ...recoverableReactorFuel(ship.reactorFuel, modules),
      ...torpedoes,
    ]) {
      await this.colonyStorageService.upperStorage(
        colony,
        item.commodityId,
        item.amount,
        maxStorage,
      );
    }

    deductColonyEnergy(colony, 20);
    await this.colonyRepo.save(colony);
    await this.shipRepo.remove(ship);
    return this.findOne(colonyId, userId);
  }

  async assignCrewToShip(
    colonyId: number,
    userId: number,
    shipId: number,
    amount: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: ['location', 'location.systemField'],
    });
    if (!ship) throw new NotFoundException('Spacecraft not found');
    await this.colonyCrewService.transferCrewFromColonyToShip(
      colony,
      ship,
      amount,
    );
    return this.findOne(colonyId, userId);
  }

  async unassignCrewFromShip(
    colonyId: number,
    userId: number,
    shipId: number,
    amount: number,
  ): Promise<Colony> {
    const colony = await this.findOne(colonyId, userId);
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: ['location', 'location.systemField'],
    });
    if (!ship) throw new NotFoundException('Spacecraft not found');
    await this.colonyCrewService.transferCrewFromShipToColony(
      colony,
      ship,
      amount,
    );
    return this.findOne(colonyId, userId);
  }

  private canManageOrbitShip(colony: Colony, ship: Spacecraft): boolean {
    return (
      ship.userId === colony.userId && this.isShipInColonyOrbit(colony, ship)
    );
  }

  private isShipInColonyOrbit(colony: Colony, ship: Spacecraft): boolean {
    return matchesColonyOrbit(ship, colony);
  }

  async getOrbitalManagement(colonyId: number, userId: number) {
    return this.colonyOrbitService.getManagement(colonyId, userId);
  }

  async executeOrbitalManagement(
    colonyId: number,
    userId: number,
    ships: Array<{
      shipId: number;
      crewToShip?: number;
      crewToColony?: number;
      batteryCharge?: number;
      reactorLoad?: number;
      torpedoTypeId?: number;
      torpedoLoad?: number;
    }>,
  ) {
    return this.colonyOrbitService.executeManagement(colonyId, userId, ships);
  }

  async setOrbitAssignment(
    colonyId: number,
    userId: number,
    shipId: number,
    mode: ColonyOrbitAssignmentMode,
  ): Promise<ColonyOrbitAssignment> {
    return this.colonyOrbitService.setOrbitAssignment(
      colonyId,
      userId,
      shipId,
      mode,
    );
  }

  async clearOrbitAssignment(
    colonyId: number,
    userId: number,
    shipId: number,
  ): Promise<{ cleared: boolean }> {
    return this.colonyOrbitService.clearOrbitAssignment(
      colonyId,
      userId,
      shipId,
    );
  }

  async transferShuttles(
    colonyId: number,
    userId: number,
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ): Promise<Colony & { message: string }> {
    const result = await this.colonyOrbitService.transferShuttles(
      colonyId,
      userId,
      shipId,
      items,
    );
    return Object.assign(await this.findOne(colonyId, userId), {
      message: result.message,
    });
  }

  async queueShipRepair(
    colonyId: number,
    userId: number,
    shipId: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.queueShipRepair(colonyId, userId, shipId);
  }

  async queueShipRetrofit(
    colonyId: number,
    userId: number,
    shipId: number,
    moduleSelections: ShipModuleSelection[] = [],
    buildPlanName?: string,
    buildingFunctionId?: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.queueShipRetrofit(
      colonyId,
      userId,
      shipId,
      moduleSelections,
      buildPlanName,
      buildingFunctionId,
    );
  }

  async cancelShipBuildQueue(
    colonyId: number,
    userId: number,
    queueId: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.cancelShipBuildQueue(
      colonyId,
      userId,
      queueId,
    );
  }

  async cancelShipyardQueue(
    colonyId: number,
    userId: number,
    queueId: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.cancelShipyardQueue(
      colonyId,
      userId,
      queueId,
    );
  }

  async reactivateShipyardQueue(
    colonyId: number,
    userId: number,
    queueId: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.reactivateShipyardQueue(
      colonyId,
      userId,
      queueId,
    );
  }

  async buildShip(
    colonyId: number,
    userId: number,
    shipClassId: number,
    name: string,
    moduleSelections: ShipModuleSelection[] = [],
    buildPlanName?: string,
    sourceBuildplan?: ColonyShipBuildplan,
    buildingFunctionId?: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.buildShip(
      colonyId,
      userId,
      shipClassId,
      name,
      moduleSelections,
      buildPlanName,
      sourceBuildplan,
      buildingFunctionId,
    );
  }

  listUserBuildplans(userId: number) {
    return this.colonyShipyardService.listUserBuildplans(userId);
  }

  createAdminBuildplan(
    userId: number,
    shipClassId: number,
    name: string,
    moduleSelections: ShipModuleSelection[] = [],
  ) {
    return this.colonyShipyardService.createAdminBuildplan(
      userId,
      shipClassId,
      name,
      moduleSelections,
    );
  }

  async createShipBuildplan(
    colonyId: number,
    userId: number,
    shipClassId: number,
    name: string,
    moduleSelections: ShipModuleSelection[] = [],
  ) {
    return this.colonyShipyardService.createShipBuildplan(
      colonyId,
      userId,
      shipClassId,
      name,
      moduleSelections,
    );
  }

  async renameShipBuildplan(
    colonyId: number,
    userId: number,
    planId: number,
    name: string,
  ) {
    return this.colonyShipyardService.renameShipBuildplan(
      colonyId,
      userId,
      planId,
      name,
    );
  }

  async deleteShipBuildplan(colonyId: number, userId: number, planId: number) {
    return this.colonyShipyardService.deleteShipBuildplan(
      colonyId,
      userId,
      planId,
    );
  }

  async buildShipFromBuildplan(
    colonyId: number,
    userId: number,
    planId: number,
    name: string,
    buildingFunctionId?: number,
  ): Promise<ColonyShipBuildQueue> {
    return this.colonyShipyardService.buildShipFromBuildplan(
      colonyId,
      userId,
      planId,
      name,
      buildingFunctionId,
    );
  }

  private async createShipFromClass(
    colony: Colony,
    userId: number,
    shipClass: ShipClassDef,
    name: string,
  ): Promise<Spacecraft> {
    const colonyLocation = resolveColonyLocation(colony);
    const starSystemId = colonyLocation?.systemId ?? colony.starSystemId;
    if (starSystemId == null) {
      throw new NotFoundException('Colony star system not found');
    }
    const systemField = colony.systemFieldId
      ? (colony.systemField ??
        (await this.systemFieldRepo.findOneByOrFail({
          id: colony.systemFieldId,
        })))
      : await this.systemFieldRepo.findOneByOrFail({
          starSystemId,
          sx: colonyLocation?.x ?? colony.posX,
          sy: colonyLocation?.y ?? colony.posY,
        });
    const location = await this.locationRepo.findOneByOrFail({
      systemFieldId: systemField.id,
    });
    // The orbit check resolves the ship position through the system field; without it a fresh ship is "not in orbit".
    location.systemField = systemField;
    return this.shipRepo.create({
      name: name?.trim() || shipClass.name,
      shipClassId: shipClass.id,
      userId,
      locationId: location.id,
      location,
      status: SpacecraftStatus.IDLE,
      alertState: AlertState.GREEN,
      hull: shipClass.hullBase,
      hullMax: shipClass.hullBase,
      shields: shipClass.shieldBase,
      shieldsMax: shipClass.shieldBase,
      energy: shipClass.epsBase,
      energyMax: shipClass.epsBase,
      warpSpeed: shipClass.warpdriveBase,
      crew: shipClass.crewMin,
      crewMax: shipClass.crewMax,
      cargoUsed: 0,
      cargoMax: shipClass.cargoCapacity,
      battery: shipClass.batteryBase,
      batteryMax: shipClass.batteryBase,
      epsMax: shipClass.epsBase,
      reactorOutput: 0,
      warpdriveMax: shipClass.warpdriveBase,
      evadeChance: 0,
    });
  }

  private getColonyTrainableCrewNow(
    colony: Colony,
    trainableGlobal: number,
    inTraining: number,
  ): number {
    const trainingFacility =
      this.colonyEconomyService.getCrewTrainingFacility(colony);
    const globalTrainableNow = Math.max(0, trainableGlobal - inTraining);
    if (trainingFacility.mode !== 'CENTRAL') {
      return trainingFacility.active ? globalTrainableNow : 0;
    }
    if (!trainingFacility.active) return 0;
    return Math.min(globalTrainableNow, Math.max(0, 2 - inTraining));
  }

  calculatePopulationGrowth(
    colony: Colony,
    summary: ColonyInternalSummary,
  ): number {
    return this.colonyTickProcessorService.calculatePopulationGrowth(
      colony,
      summary,
    );
  }

  async growPopulation(colony: Colony): Promise<void> {
    return this.colonyTickProcessorService.growPopulation(colony);
  }

  async balanceAndProduce(
    colony: Colony,
    events: ColonyTickEvent[] = [],
  ): Promise<void> {
    return this.colonyTickProcessorService.balanceAndProduce(colony, events);
  }

  async processCrewTrainingQueue(colony: Colony): Promise<void> {
    return this.colonyTickProcessorService.processCrewTrainingQueue(colony);
  }

  async processFabricationQueue(colony: Colony): Promise<void> {
    return this.colonyFabricationService.processFabricationQueue(colony);
  }

  async processShipBuildQueue(colony: Colony): Promise<void> {
    return this.colonyShipyardService.processShipBuildQueue(colony);
  }

  async processTick(colony: Colony, tickId?: number): Promise<ColonyTickResult> {
    return this.colonyTickProcessorService.processTick(colony, tickId);
  }

  async checkBuildingCompletions(
    colony: Colony,
    events: ColonyTickEvent[] = [],
    tickId?: number,
  ): Promise<void> {
    return this.colonyTickProcessorService.checkBuildingCompletions(
      colony,
      events,
      tickId,
    );
  }

  /** Functions of finished shipyard buildings, active or deactivated. */
  private getShipyardFunctionIds(colony: Colony): number[] {
    return [
      ...new Set(
        (colony.fields ?? [])
          .filter((field) => this.isShipyardField(field, false))
          .flatMap((field) =>
            this.gameData.getBuildingFunctions(field.buildingId!),
          )
          .filter((functionId) => this.shipyardFunctionIds.has(functionId)),
      ),
    ];
  }

  private assertShipyardCompatibility(
    shipClass: ShipClassDef,
    activeShipyardFunctionIds: number[],
  ): void {
    const classOverride = this.gameData.getShipClassDefByKey(shipClass.key);
    const rule = this.gameData.getShipClassSlotRule(shipClass.category);
    const allowedIds =
      classOverride?.allowedBuildingFunctionIds ??
      rule?.allowedBuildingFunctionIds;
    if (!allowedIds) return;
    const hasCompatibleShipyard = allowedIds.some((functionId) =>
      activeShipyardFunctionIds.includes(functionId),
    );
    if (!hasCompatibleShipyard) {
      throw new BadRequestException(
        `${shipClass.category} cannot be handled by the active shipyard`,
      );
    }
  }

  private isShipyardField(field: ColonyField, inProgress?: boolean): boolean {
    if (!field.buildingId) return false;
    const hasShipyardFunction = this.gameData
      .getBuildingFunctions(field.buildingId)
      .some((functionId) => this.shipyardFunctionIds.has(functionId));
    if (
      !hasShipyardFunction &&
      !this.legacyShipyardBuildingIds.has(field.buildingId)
    ) {
      return false;
    }
    return inProgress == null ? true : field.isBuilding === inProgress;
  }
}
