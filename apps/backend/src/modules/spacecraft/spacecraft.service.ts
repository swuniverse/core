import { SYSTEM_NAMES } from './spacecraft-damage';
import { buildNebulaTextureContext, nebulaTextureForField } from '../starmap/nebula-texture';
import { isRpgHidden } from './rpg-visibility';
import { ResourceConversionService } from './resource-conversion.service';
import { ResourceCollectionService } from './resource-collection.service';
import {
  canDetectCloakedTarget,
  tachyonScanExpiresAt,
  TACHYON_ACTIVATION_EPS,
} from './spacecraft-tachyon-scan';
import { isDeepStrictEqual } from 'node:util';
import { stationBatteryReload } from './station-battery-reload';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  ILike,
  In,
  MoreThan,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { lockFleetParticipants } from './fleet-lock';
import {
  applyMovementState,
  assertMovementState,
  captureMovementState,
  captureMovementOriginals,
  consequenceChanges,
  refreshMovementFields,
  type MovementOriginals,
} from './movement-state';
import { User } from '../auth/user.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import {
  AdminSpawnShipDto,
  type AdminShipSpawnPreset,
} from './admin-spawn-ship.dto';
import {
  AlertState,
  Spacecraft,
  SpacecraftKind,
  SpacecraftOperatingMode,
  SpacecraftLssMode,
  SpacecraftStatus,
} from './entities/spacecraft.entity';
import { isSpacecraftDestroyed, spacecraftMessageTarget } from './spacecraft-status.util';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { SpacecraftWreck } from './entities/spacecraft-wreck.entity';
import { ShipLogEntry } from './entities/ship-log-entry.entity';
import { scanLogbook } from './ship-logbook';
import {
  ColonyOrbitAssignment,
  ColonyOrbitAssignmentMode,
} from '../colony/entities/colony-orbit-assignment.entity';
import { SpacecraftTakeover } from './entities/spacecraft-takeover.entity';
import { Buoy, toBuoyDto } from './entities/buoy.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { SpacecraftTakeoverService } from './spacecraft-takeover.service';
import { SpacecraftTrackerService } from './spacecraft-tracker.service';
import { Fleet } from './entities/fleet.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { LayerKnowledgeService } from '../starmap/layer-knowledge.service';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { adminRegionName } from '../starmap/admin-region';
import { WormholeService } from '../starmap/wormhole.service';
import { AnomalyQueryService } from '../anomaly/anomaly-query.service';
import { GalaxyFieldDetailsQuery } from '../starmap/galaxy-field-details.query';
import { SystemField } from '../starmap/entities/system-field.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import {
  CLOAK_ACTIVATION_EPS,
  CLOAK_EXCLUSIVE_SYSTEMS,
  isCloaked,
  isHiddenFromViewer,
  mayUseCloak,
} from './spacecraft-cloak';
import { GameDataService } from '../game-data/game-data.service';
import { COLONY_SPHERE_MODULE_NAME, MULTI_ROLE, fleetPoints, validateFit } from '../game-data/ship-class-rules';
import { calculateShipCrewRequired } from './shipbuilding-core.service';
import { allSystemsOff, isCrewlessShip } from './spacecraft-crew-systems';
import { ShipClassService } from './ship-class.service';
import { ExplorationService } from '../starmap/exploration.service';
import { ExplorationLevel } from '../starmap/entities/exploration-state.entity';
import { PlanetGeneratorService } from '../starmap/generator/planet-generator.service';
import { supportsStuSurface } from '../starmap/generator/stu-planet-surface.generator';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import { SpacecraftStatsService } from './spacecraft-stats.service';
import { SpacecraftCrewService } from './spacecraft-crew.service';
import { SpacecraftTorpedoService } from './spacecraft-torpedo.service';
import { SpacecraftResourceFlowService } from './spacecraft-resource-flow.service';
import {
  getRuntimeSystemsForModule,
  isCoolingDown,
  SpacecraftRuntimeStateService,
  SpacecraftRuntimeSystemKey,
} from './spacecraft-runtime-state.service';
import { GameGateway } from '../websocket/game.gateway';
import {
  type AnomalyViewDto,
  type SpacecraftAlertMutationResultDto,
  type SpacecraftDetailDto,
  type SpacecraftEnergyFlowDto,
  type SpacecraftOperatingModeResultDto,
  type ShipCentredMapDto,
  type CartographyPlanDto,
  type SpacecraftOwnBuoyDto,
  type SpacecraftColonyHangarDto,
  type SpacecraftLssMode as SpacecraftLssModeDto,
  type MovementResultDto,
  WsEventType,
  FieldEffect,
  getStuCelestialClass,
  SWU_PLANET_CLASS_NAME,
  isVacationEffective,
  CREW_PER_FLEET,
  FLEET_SWITCHABLE_SYSTEM_KEYS,
  type FleetSwitchableSystemKey,
  type FleetSystemToggleResultDto,
  validateShipName,
  Faction,
  MessageTargetKind,
  type CombatReportDto,
} from '@swuniverse/shared';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import {
  CartographyPlan,
  CartographyPlanStatus,
  CartographyTargetType,
} from './entities/cartography-plan.entity';
import { MessagingService } from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { PrestigeService } from '../prestige/prestige.service';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { assertSpacecraftNotInStandby } from './spacecraft-mode.util';
import { ShipColonyContextService } from './ship-colony-context.service';
import { findShieldedColonyObjectIds } from './shielded-colonies.util';
import { AdminShipBuildplan } from './entities/admin-ship-buildplan.entity';
import { SpacecraftDestructionService } from './spacecraft-destruction.service';
import { ShipClassDiscoveryService } from './ship-class-discovery.service';
import { RpgShipDatabaseService } from './rpg-ship-database.service';
import { RpgShipDatabaseEntry } from './entities/rpg-ship-database-entry.entity';
import { StationClassDiscoveryService } from './station-class-discovery.service';
import {
  buildNearbyInteractionContext,
  decideNearbyInteraction,
  type NearbyInteraction,
} from './nearby-interaction';
import { HyperdriveDisruptionService } from './hyperdrive-disruption.service';
import { SpacecraftAlertService } from './spacecraft-alert.service';
import { spacecraftShieldRegenerationRate } from './spacecraft-shield-regeneration';
import {
  CartographyPlanService,
  regionTarget,
  systemTarget,
  type CartographyTarget,
} from './cartography-plan.service';
import { RegionDiscovery } from '../starmap/entities/region-discovery.entity';
import { MapRegion } from '../starmap/entities/map-region.entity';
import {
  projectSpacecraftLocationToGalaxy,
  resolveContextualCelestialObject,
  resolveContextualCelestialObjectId,
  resolveSpacecraftField,
  resolveSpacecraftLocation,
  sameSpacecraftLocation,
  spacecraftSectorString,
} from './spacecraft-field';
import { releaseTractorBeam, sendTractorReleaseNotices, tractorReleaseNotice, type TractorReleaseNotice } from './tractor-beam-release';
import { FLOWN_FIELDS_EVENT } from '../statistics/statistic-events';

import { StatisticsService } from '../statistics/statistics.service';
import { FlightSignatureService } from './flight-signature.service';
import { StationConstructionService, canShipBuildConstruction } from './station-construction.service';
import { StationScrappingService } from './station-scrapping.service';
import { LastCombatReportService } from './last-combat-report.service';
import { StationRepairService } from './station-repair.service';
import { StationShipyardService } from './station-shipyard.service';
import { REPAIR_THRESHOLD, SpacecraftRepairService } from './spacecraft-repair.service';
import type { FlightDirection } from './entities/flight-signature.entity';
import { COLONY_FUNCTION_IDS } from '../colony/colony.constants';
import { CrewEnhancementService } from './crew-enhancement.service';
import { ForeignCrewExperience } from './foreign-crew-experience';
import {
  FlightConsequencePipeline,
  type FlightConsequenceField,
} from './flight-consequence-pipeline';
import { StationUplinkService, hasStationUplink } from './station-uplink.service';
import { CrewEnhancementEvent } from './crew-expertise';
import { FieldEffectQuery } from '../starmap/field-effect-query';
import { EscapePodService, isEscapePod } from './escape-pod.service';
import { DockingPrivilegeService } from './docking-privilege.service';
import { DOCK_EPS_COST } from './docking.constants';
import { FieldTransitionExecutor } from './field-transition-executor';
import { ORBIT_ORDER_VIEW, type OrbitOrderViewPort } from './orbit-order-view.port';
import { ORBIT_ORDER_LIFECYCLE, type OrbitOrderLifecyclePort } from './orbit-order-lifecycle.port';
import {
  DATABASE_DISCOVERY,
  type DatabaseDiscoveryPort,
} from '../database/database-discovery.port';
import {
  applyLssSensorEffects,
  type LssSignatureFaction,
  type LssSignatureGroup,
} from './lss-sensor-effects';
import { loadCrewSpeciesRoller } from './crew-species';
import { staffCrewPositions } from './crew-positions';

/** STU `PlanAstroMapping::REGION_MAP_PERCENTAGE`. */
const REGION_MEASUREMENT_PERCENTAGE = 25;

/**
 * STU `Fleet::getCrewSum`: buildplan crew, not the crew currently aboard. Droid ships count the crew they would
 * need as a crewed ship of their size (fleet points); the ships must carry their class (see withShipClasses).
 */
const fleetCrewSum = (ships: Spacecraft[]) =>
  ships.reduce(
    (sum, ship) => sum + fleetPoints({ buildMode: ship.shipClass?.buildMode, crewRequired: ship.crewRequired ?? 0 }, ship.shipClass?.sizeClass ?? 1),
    0,
  );

/** Ship after a field-by-field flight and how the flight ended. */
export interface SpacecraftMovement {
  ship: Spacecraft;
  movement: MovementResultDto;
}

const tractorPeer = (peer: Spacecraft) => ({
  id: peer.id,
  name: peer.name,
  shipClassId: peer.shipClassId,
  shipClassKey: peer.shipClass?.key ?? null,
});

@Injectable()
export class SpacecraftService {
  private readonly logger = new Logger(SpacecraftService.name);

  constructor(
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(SpacecraftModule)
    private readonly moduleRepo: Repository<SpacecraftModule>,
    @InjectRepository(Fleet)
    private readonly fleetRepo: Repository<Fleet>,
    @InjectRepository(StarSystem)
    private readonly systemRepo: Repository<StarSystem>,
    @InjectRepository(Layer)
    private readonly layerRepo: Repository<Layer>,
    @InjectRepository(CelestialObject)
    private readonly objectRepo: Repository<CelestialObject>,
    @InjectRepository(GalaxyField)
    private readonly galaxyFieldRepo: Repository<GalaxyField>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly shipClassService: ShipClassService,
    private readonly explorationService: ExplorationService,
    private readonly planetGenerator: PlanetGeneratorService,
    private readonly unlockResolver: UnlockResolverService,
    private readonly spacecraftStatsService: SpacecraftStatsService,
    private readonly spacecraftCrewService: SpacecraftCrewService,
    private readonly spacecraftTorpedoService: SpacecraftTorpedoService,
    private readonly spacecraftResourceFlowService: SpacecraftResourceFlowService,
    private readonly spacecraftRuntimeStateService: SpacecraftRuntimeStateService,
    private readonly gameGateway: GameGateway,
    private readonly shipColonyContextService: ShipColonyContextService,
    private readonly destructionService: SpacecraftDestructionService,
    private readonly shipClassDiscoveryService: ShipClassDiscoveryService,
    private readonly hyperdriveDisruptionService: HyperdriveDisruptionService,
    private readonly spacecraftAlertService: SpacecraftAlertService,
    private readonly cartographyPlanService: CartographyPlanService,
    private readonly messagingService: MessagingService,
    private readonly prestigeService: PrestigeService,
    private readonly statisticsService: StatisticsService,
    private readonly crewEnhancementService: CrewEnhancementService = {
      enhanceSpacecraft: async () => undefined,
    } as unknown as CrewEnhancementService,
    private readonly repairService: SpacecraftRepairService = {
      cancelForFlight: async () => undefined,
      processTick: async () => undefined,
    } as unknown as SpacecraftRepairService,
    private readonly flightSignatureService: FlightSignatureService = {
      createMovement: async () => undefined,
    } as unknown as FlightSignatureService,
    private readonly stationConstructionService: StationConstructionService = {
      processTick: async () => ({
        paused: false,
        completed: false,
        station: null,
      }),
    } as unknown as StationConstructionService,
    private readonly flightConsequencePipeline: FlightConsequencePipeline = new FlightConsequencePipeline(),
    private readonly stationClassDiscoveryService: StationClassDiscoveryService = {} as StationClassDiscoveryService,
    private readonly fieldEffectQuery: FieldEffectQuery = new FieldEffectQuery(),
    private readonly escapePodService: EscapePodService = {
      evacuateLifeSupportFailure: async () => 0,
    } as unknown as EscapePodService,
    private readonly dockingPrivilegeService: DockingPrivilegeService = {
      allowedStationIds: async (
        ship: { userId: number },
        stations: Array<{ id: number; userId: number }>,
      ) =>
        new Set(
          stations.filter((s) => s.userId === ship.userId).map((s) => s.id),
        ),
    } as unknown as DockingPrivilegeService,
    private readonly stationRepairService: StationRepairService = {
      processTick: async () => undefined,
    } as unknown as StationRepairService,
    // Unused since station builds finish in the minute runner (sh-AUD-07a); kept for the DI position.
    _stationShipyardService: StationShipyardService = {
      processTick: async () => undefined,
    } as unknown as StationShipyardService,
    private readonly fieldTransitionExecutor: FieldTransitionExecutor = new FieldTransitionExecutor(),
    private readonly layerKnowledgeService: LayerKnowledgeService = {
      markKnown: async () => undefined,
      get: async () => null,
    } as unknown as LayerKnowledgeService,
    private readonly takeoverService: SpacecraftTakeoverService = {
      cancelForShip: async () => false,
      processTick: async () => null,
    } as unknown as SpacecraftTakeoverService,
    @InjectRepository(Buoy)
    private readonly buoyRepo: Repository<Buoy> = {
      find: async () => [],
      countBy: async () => 0,
      create: (value: Partial<Buoy>) => value as Buoy,
      findOneBy: async () => null,
    } as unknown as Repository<Buoy>,
    @InjectRepository(CargoItem)
    private readonly cargoRepo: Repository<CargoItem> = {
      findOneBy: async () => null,
      findBy: async () => [],
    } as unknown as Repository<CargoItem>,
    private readonly trackerService: SpacecraftTrackerService = {
      processTick: async () => undefined,
    } as unknown as SpacecraftTrackerService,
    @Optional() private readonly wormholeService?: WormholeService,
    @Optional() private readonly anomalyQuery?: AnomalyQueryService,
    @Optional()
    @Inject(ORBIT_ORDER_VIEW)
    private readonly orbitOrderView?: OrbitOrderViewPort,
    @Optional()
    @Inject(ORBIT_ORDER_LIFECYCLE)
    private readonly orbitOrders?: OrbitOrderLifecyclePort,
    @Optional()
    @Inject(DATABASE_DISCOVERY)
    private readonly databaseDiscovery?: DatabaseDiscoveryPort,
    @Optional() private readonly resourceCollection?: ResourceCollectionService,
    @Optional() private readonly resourceConversion?: ResourceConversionService,
    @Optional() private readonly stationScrapping?: StationScrappingService,
    @Optional() private readonly lastReports?: LastCombatReportService,
    @Optional() private readonly fieldDetails?: GalaxyFieldDetailsQuery,
    @Optional() private readonly rpgShipDatabase?: RpgShipDatabaseService,
    @Optional() private readonly foreignCrewExperience?: ForeignCrewExperience,
  ) {}

  /**
   * STU flight lock: the leader of a fleet holding a colony orbit order stays
   * in orbit. Early check before a flight changes anything; the binding check
   * runs again under the fleet lock in `saveMovementParticipants`.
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

  async getTorpedoStorage(shipId: number, userId: number) {
    const ship = await this.findOne(shipId, userId);
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Torpedolager des Wracks ist nicht zugänglich');
    }
    const [storages, compatible] = await Promise.all([
      this.spacecraftTorpedoService.getStorage(shipId),
      this.spacecraftTorpedoService.getCompatibleTorpedoTypes(ship),
    ]);
    const compatibleIds = new Set(compatible.map((type) => type.id));
    const toDto = (storage: (typeof storages)[number]) => ({
      ...storage,
      name:
        this.gameData.getTorpedoType(storage.torpedoTypeId)?.name ??
        `Torpedo Typ ${storage.torpedoTypeId}`,
    });
    return {
      capacity: await this.spacecraftTorpedoService.getCapacity(ship),
      fireable: storages
        .filter((storage) => compatibleIds.has(storage.torpedoTypeId))
        .map(toDto),
      transport: storages
        .filter((storage) => !compatibleIds.has(storage.torpedoTypeId))
        .map(toDto),
      compatible: compatible.map((type) => ({
        id: type.id,
        commodityId: type.commodityId,
        name: type.name,
      })),
    };
  }

  async loadTorpedoes(
    shipId: number,
    userId: number,
    colonyId: number,
    torpedoTypeId: number,
    amount: number,
  ) {
    const { ship, colony } = await this.getShipAndColonyForTransfer(
      shipId,
      userId,
      colonyId,
    );
    return this.spacecraftTorpedoService.loadFromColony(
      colony,
      ship,
      torpedoTypeId,
      amount,
    );
  }

  async unloadTorpedoes(
    shipId: number,
    userId: number,
    colonyId: number,
    amount?: number,
    torpedoTypeId?: number,
  ) {
    const { ship, colony } = await this.getShipAndColonyForTransfer(
      shipId,
      userId,
      colonyId,
    );
    return this.spacecraftTorpedoService.unloadToColony(
      colony,
      ship,
      torpedoTypeId,
      amount,
      colony.storageMax,
    );
  }

  async setActiveTorpedo(
    shipId: number,
    userId: number,
    torpedoTypeId: number,
  ) {
    const ship = await this.findOne(shipId, userId);
    await this.spacecraftTorpedoService.setActive(ship, torpedoTypeId);
    return this.getTorpedoStorage(shipId, userId);
  }

  private async getShipAndColonyForTransfer(
    shipId: number,
    userId: number,
    colonyId: number,
  ): Promise<{ ship: Spacecraft; colony: Colony }> {
    return this.shipColonyContextService.requireContext(
      shipId,
      userId,
      colonyId,
    );
  }

  async findAllByUser(userId: number) {
    const ships = await this.shipRepo.find({
      where: { userId },
      relations: [
        'modules',
        'dockedAt',
        'fleet',
        'fleet.members',
        'location',
        'location.galaxyField',
        'location.galaxyField.fieldType',
        'location.galaxyField.layer',
        'location.galaxyField.starSystem',
        'location.systemField',
        'location.systemField.fieldType',
        'location.systemField.celestialObject',
        'location.systemField.starSystem',
      ],
      order: { id: 'ASC' },
    });
    const visible = ships.filter((ship) => !isRpgHidden(ship));
    const orbitOrders = await this.fleetOrbitOrders(visible);
    const byId = new Map(ships.map((ship) => [ship.id, ship]));
    return Promise.all(
      visible.map(async (ship) => {
        // A ship in a hangar is where its (outermost) carrier is.
        const carrier = ship.carriedById != null ? byId.get(ship.carriedById) : undefined;
        let top = carrier;
        while (top?.carriedById != null && byId.has(top.carriedById)) top = byId.get(top.carriedById);
        if (top) {
          ship.location = top.location;
          ship.locationId = top.locationId;
        }
        return {
        ...(await this.toShipListDto(ship)),
        carriedById: ship.carriedById ?? null,
        carriedByName: carrier?.name ?? null,
        fleetOrbitOrder:
          ship.fleetId != null ? (orbitOrders.get(ship.fleetId) ?? null) : null,
        };
      }),
    );
  }

  /** STU `Fleet::getDefendedColony`/`getBlockedColony` for the shiplist fleet head. */
  private async fleetOrbitOrders(ships: Spacecraft[]) {
    const fleetIds = [
      ...new Set(ships.flatMap((ship) => (ship.fleetId != null ? [ship.fleetId] : []))),
    ];
    const orders = new Map<number, { mode: ColonyOrbitAssignmentMode; colonyName: string }>();
    if (fleetIds.length === 0) return orders;
    const assignments = await this.dataSource
      .getRepository(ColonyOrbitAssignment)
      .find({ where: { fleetId: In(fleetIds) }, relations: ['colony'] });
    for (const assignment of assignments) {
      orders.set(assignment.fleetId, {
        mode: assignment.mode,
        colonyName: assignment.colony.name,
      });
    }
    return orders;
  }

  async findOne(shipId: number, userId: number): Promise<Spacecraft> {
    return this.loadShip({ id: shipId, userId });
  }

  /** Detail load without an owner filter, e.g. for a towed foreign ship. */
  private async loadShip(where: { id: number; userId?: number }): Promise<Spacecraft> {
    const ship = await this.shipRepo.findOne({
      where,
      relations: [
        'modules',
        'fleet',
        'fleet.members',
        'location',
        'location.galaxyField',
        'location.galaxyField.fieldType',
        'location.galaxyField.layer',
        'location.galaxyField.starSystem',
        'location.systemField',
        'location.systemField.fieldType',
        'location.systemField.celestialObject',
        'location.systemField.starSystem',
      ],
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    return this.toShipDetail(ship);
  }

  async getDetails(
    shipId: number,
    userId: number,
  ): Promise<SpacecraftDetailDto> {
    const ship = await this.findOne(shipId, userId);
    const [crewRoster, shipClass, sensorRange, crewRequired, dockedShips] =
      await Promise.all([
        this.spacecraftCrewService.getAssignedCrew(ship.id),
        this.shipClassService.findById(ship.shipClassId),
        this.getSensorRange(ship),
        this.spacecraftCrewService.getRequiredCrew(ship),
        ship.kind === 'STATION'
          ? this.shipRepo.find({
              where: { dockedAtId: ship.id },
              relations: ['shipClass'],
              order: { name: 'ASC' },
            })
          : Promise.resolve([]),
      ]);
    const effective = shipClass
      ? this.spacecraftStatsService.calculateStats(
          shipClass,
          ship.modules ?? [],
        )
      : null;
    const location = resolveSpacecraftLocation(ship);
    const galaxyField =
      location?.scope === 'GALAXY'
        ? await this.galaxyFieldRepo.findOne({
            where: {
              layerId: location.layerId,
              cx: location.x,
              cy: location.y,
            },
            relations: ['region'],
          })
        : null;
    const fieldExplored = galaxyField
      ? (
          await this.explorationService.getExploredFields(
            userId,
            galaxyField.layerId,
          )
        ).some(
          (field) => field.cx === galaxyField.cx && field.cy === galaxyField.cy,
        )
      : false;
    const normal =
      (ship.operatingMode ?? SpacecraftOperatingMode.NORMAL) !==
      SpacecraftOperatingMode.STANDBY;
    const dockedAt = ship.dockedAtId
      ? await this.shipRepo.findOneBy({ id: ship.dockedAtId })
      : null;
    const mapLayerId =
      ship.location?.galaxyField?.layerId ?? ship.location?.systemField?.starSystem?.layerId;
    const [tractoringShip, holdingShip, storedBuoy, knownLayer] = await Promise.all([
      this.shipRepo.findOne({ where: { tractoredShipId: ship.id }, relations: ['shipClass'] }),
      ship.tractoredShipId
        ? this.shipRepo.findOne({ where: { id: ship.tractoredShipId }, relations: ['shipClass'] })
        : null,
      this.cargoRepo.findOneBy({ spacecraftId: ship.id, commodityId: 88 }),
      mapLayerId ? this.layerKnowledgeService.get(userId, mapLayerId) : null,
    ]);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    // STU SpacecraftWrapper::canBeRepaired; damage uses the SWU self-repair threshold.
    const canBeRepaired =
      (ship.alertState === AlertState.GREEN || !systems.COMPUTER) &&
      systems.SHIELDS?.active !== true &&
      systems.CLOAK?.active !== true &&
      (Math.floor((ship.hull / ship.hullMax) * 100) <= REPAIR_THRESHOLD ||
        (ship.modules ?? []).some((module) => module.integrity <= REPAIR_THRESHOLD));
    const visible = (available: boolean) => ({ available, reason: null });
    return {
      ...ship,
      dockedAtId: ship.dockedAtId ?? null,
      dockedAtName: dockedAt?.name ?? null,
      dockedAtOwned: dockedAt?.userId === userId,
      crew: crewRoster.length,
      shieldRegeneration: await this.shieldRegenerationFor(ship, crewRoster.length, crewRequired),
      crewMax: effective?.crewMax ?? ship.crewMax,
      operatingMode: ship.operatingMode ?? SpacecraftOperatingMode.NORMAL,
      alertState: ship.alertState,
      location: location!,
      region:
        fieldExplored && galaxyField?.region
          ? {
              id: galaxyField.region.id,
              name: galaxyField.region.name,
              description: galaxyField.region.description,
            }
          : null,
      adminRegion:
        fieldExplored && galaxyField?.adminRegionKey
          ? {
              key: galaxyField.adminRegionKey,
              name: adminRegionName(galaxyField.adminRegionKey),
            }
          : null,
      runtimeSystems: this.spacecraftRuntimeStateService.initialize(ship),
      tractor: {
        heldBy: tractoringShip ? tractorPeer(tractoringShip) : null,
        holding: holdingShip ? tractorPeer(holdingShip) : null,
        canEscape:
          tractoringShip != null &&
          ship.energy >= 20 &&
          (this.spacecraftRuntimeStateService.initialize(ship).SHIELDS
            ?.integrity ?? 0) > 0,
      },
      crewRoster,
      crewRequired,
      dockedShips: dockedShips.map((docked) => ({
        id: docked.id,
        name: docked.name,
        shipClassId: docked.shipClassId,
        shipClassName: docked.shipClass?.name,
        hull: docked.hull,
        hullMax: docked.hullMax,
      })),
      effectiveStats: effective
        ? {
            hullMax: effective.hullMax,
            shieldsMax: effective.shieldsMax,
            energyMax: effective.energyMax,
            warpdriveMax: effective.warpdriveMax,
            batteryMax: effective.batteryMax,
            reactorOutput: effective.reactorOutput,
            sensorRange,
            cargoMax: effective.cargoMax,
            crewMin: shipClass?.crewMin ?? 0,
            crewMax: effective.crewMax,
            evadeChance: effective.evadeChance,
          }
        : undefined,
      actions: {
        navigate: {
          available: normal,
          reason: normal ? null : 'Standby muss vor dem Flug beendet werden',
        },
        scan: {
          available: normal,
          reason: normal ? null : 'Standby muss vor einem Scan beendet werden',
        },
        combat: {
          available: normal,
          reason: normal
            ? null
            : 'Standby muss vor einem Angriff beendet werden',
        },
        repair: visible(canBeRepaired),
        // STU IS_MAP_BUTTON_VISIBLE: the ship's layer is known to the user.
        starMap: visible(knownLayer !== null),
        // STU hasStoredBuoy
        dropBuoy: visible((storedBuoy?.amount ?? 0) > 0),
      },
    };
  }

  async getEnergyFlow(
    shipId: number,
    userId: number,
  ): Promise<SpacecraftEnergyFlowDto> {
    const ship = await this.findOne(shipId, userId);
    const shipClass = await this.shipClassService.findById(ship.shipClassId);
    return this.spacecraftResourceFlowService.calculate(
      ship,
      shipClass?.flightEnergyCost ?? 1,
    );
  }

  async getLssMode(shipId: number, userId: number) {
    const ship = await this.findOne(shipId, userId);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    return {
      mode: ship.lssMode ?? SpacecraftLssMode.DISABLED,
      tachyonAvailable: systems.TACHYON_SCANNER?.active === true && systems.TACHYON_SCANNER.integrity > 0,
      tachyonScanExpiresAt: tachyonScanExpiresAt(ship),
      available: systems.LONG_RANGE_SENSORS?.active === true,
      reason:
        systems.LONG_RANGE_SENSORS?.active === true
          ? null
          : 'Langstreckensensoren sind nicht aktiv',
    };
  }

  async setLssMode(shipId: number, userId: number, mode: SpacecraftLssModeDto) {
    const ship = await this.findOne(shipId, userId);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    if (
      mode !== SpacecraftLssMode.DISABLED &&
      systems.LONG_RANGE_SENSORS?.active !== true
    ) {
      throw new BadRequestException('Langstreckensensoren sind nicht aktiv');
    }
    ship.lssMode = mode as SpacecraftLssMode;
    await this.shipRepo.save(ship);
    return { mode: ship.lssMode, available: true, reason: null };
  }

  async getShipCentredMap(
    shipId: number,
    userId: number,
    sectionX = 0,
    sectionY = 0,
  ): Promise<ShipCentredMapDto> {
    const ship = await this.findOne(shipId, userId);
    const location = projectSpacecraftLocationToGalaxy(ship);
    if (!location)
      throw new BadRequestException('Schiff ist keiner Karte zugeordnet');
    const layer = await this.layerRepo.findOneBy({ id: location.layerId });
    if (!layer) throw new NotFoundException('Kartenebene nicht gefunden');
    const origin = { x: location.x, y: location.y };
    const size = 20;
    const center = {
      x: Math.max(1, Math.min(layer.width, origin.x + sectionX * size)),
      y: Math.max(1, Math.min(layer.height, origin.y + sectionY * size)),
    };
    const half = size / 2;
    const fields = await this.galaxyFieldRepo
      .createQueryBuilder('field')
      .leftJoinAndSelect('field.fieldType', 'fieldType')
      .leftJoinAndSelect('field.starSystem', 'starSystem')
      .where('field.layerId = :layerId', { layerId: location.layerId })
      .andWhere('field.cx BETWEEN :minX AND :maxX', {
        minX: Math.max(1, center.x - half),
        maxX: Math.min(layer.width, center.x + half - 1),
      })
      .andWhere('field.cy BETWEEN :minY AND :maxY', {
        minY: Math.max(1, center.y - half),
        maxY: Math.min(layer.height, center.y + half - 1),
      })
      .getMany();
    return {
      layerId: location.layerId,
      origin,
      center,
      section: { x: sectionX, y: sectionY, size },
      navigation: {
        north: center.y - half > 1,
        east: center.x + half - 1 < layer.width,
        south: center.y + half - 1 < layer.height,
        west: center.x - half > 1,
        returnToShip: origin,
      },
      overlays: { territory: true, impassability: true, effects: true },
      fields: fields.map((field) => ({
        id: field.id,
        x: field.cx,
        y: field.cy,
        name: field.starSystem?.name ?? field.fieldType.name,
        fieldTypeKey: field.fieldType.key,
        fieldTypeId: field.fieldType.id,
        systemTypeId: field.systemTypeId,
        factionZone: field.factionZone,
        passable: field.passableOverride ?? field.isPassable,
        effects: [...(field.effectFlags ?? []), ...(field.effects ?? [])],
        systemName: field.starSystem?.name ?? null,
        tooltip: `[${field.cx},${field.cy}] ${field.starSystem?.name ?? field.fieldType.name}`,
      })),
    };
  }

  async getCartography(
    shipId: number,
    userId: number,
  ): Promise<CartographyPlanDto> {
    const ship = await this.findOne(shipId, userId);
    const target = this.cartographyTargetAt(ship);
    if (!target) return this.toCartographyStateDto('NONE');

    const [discovered, plan] = await Promise.all([
      this.isCartographyTargetDiscovered(userId, target),
      this.cartographyPlanService.getPlan(userId, target),
    ]);
    if (discovered && !plan) {
      return this.toCartographyStateDto('DONE', target);
    }
    if (!plan) {
      return this.toCartographyStateDto(
        'PLANNABLE',
        target,
        await this.getCartographyPlanAction(ship),
      );
    }
    return this.toCartographyPlanDto(
      plan,
      await this.getCartographyPlanActions(ship, plan.status),
      await this.getRemainingCartographyCoordinates(plan),
    );
  }

  async startCartographyFinalization(
    shipId: number,
    userId: number,
  ): Promise<CartographyPlanDto> {
    const ship = await this.findOne(shipId, userId);
    const target = this.cartographyTargetAt(ship);
    if (!target) {
      throw new BadRequestException(
        'Kartographie-Finalisierung erfordert ein Sternensystem oder eine Region',
      );
    }
    if (ship.operatingMode === SpacecraftOperatingMode.STANDBY) {
      throw new BadRequestException(
        'Kartographie-Finalisierung ist in Bereitschaft nicht möglich',
      );
    }
    if (ship.status !== SpacecraftStatus.IDLE) {
      throw new BadRequestException(
        'Kartographie-Finalisierung erfordert ein untätiges Schiff',
      );
    }
    const actions = await this.getCartographyPlanActions(
      ship,
      CartographyPlanStatus.MEASURED,
    );
    if (!actions.finalize.available)
      throw new BadRequestException(actions.finalize.reason!);
    if (ship.energy < 15) throw new BadRequestException('Nicht genug EPS');

    const plan = await this.cartographyPlanService.startFinalization(
      userId,
      target,
      ship.id,
    );
    ship.energy -= 15;
    await this.shipRepo.save(ship);
    const isSystem = target.type === CartographyTargetType.SYSTEM;
    await this.messagingService.sendSystem(
      userId,
      isSystem
        ? 'Die Finalisierung der Systemkartographie hat begonnen.'
        : 'Die Finalisierung der Regionskartographie hat begonnen.',
      isSystem
        ? `cartography-finalization-started:${userId}:${target.starSystemId}`
        : `cartography-region-finalization-started:${userId}:${target.mapRegionId}`,
    );
    return this.toCartographyPlanDto(
      plan,
      actions,
      await this.getRemainingCartographyCoordinates(plan),
    );
  }

  async createCartographyPlan(
    shipId: number,
    userId: number,
  ): Promise<CartographyPlanDto> {
    const ship = await this.findOne(shipId, userId);
    const location = resolveSpacecraftLocation(ship);
    const target = this.cartographyTargetAt(ship);
    if (!location || !target) {
      throw new BadRequestException(
        'Kartographieplanung erfordert ein Sternensystem oder eine Region',
      );
    }

    const existing = await this.cartographyPlanService.getPlan(userId, target);
    if (existing) {
      return this.toCartographyPlanDto(
        existing,
        await this.getCartographyPlanActions(ship, existing.status),
        await this.getRemainingCartographyCoordinates(existing),
      );
    }

    if (await this.isCartographyTargetDiscovered(userId, target)) {
      throw new BadRequestException(
        target.type === CartographyTargetType.SYSTEM
          ? 'Das Sternensystem wurde bereits persönlich entdeckt'
          : 'Die Region wurde bereits persönlich entdeckt',
      );
    }

    const actions = await this.getCartographyPlanActions(
      ship,
      CartographyPlanStatus.PLANNED,
    );
    if (!actions.plan.available)
      throw new BadRequestException(actions.plan.reason!);

    let remainingFieldIds: number[];
    if (target.type === CartographyTargetType.SYSTEM) {
      const fields = await this.systemFieldRepo.find({
        where: { starSystemId: target.starSystemId },
        relations: ['celestialObject', 'fieldType'],
        order: { id: 'ASC' },
      });
      const colonies = await this.dataSource.getRepository(Colony).find({
        where: { starSystemId: target.starSystemId },
      });
      remainingFieldIds = this.selectCartographyFields(
        fields,
        colonies,
        location.x,
        location.y,
      );
    } else {
      remainingFieldIds = await this.selectRegionCartographyFields(
        target.mapRegionId,
        ship.location.galaxyFieldId,
      );
    }
    const plan = await this.cartographyPlanService.createPlan(
      userId,
      target,
      remainingFieldIds,
    );
    ship.lssMode = SpacecraftLssMode.CARTOGRAPHY;
    await this.shipRepo.save(ship);
    return this.toCartographyPlanDto(
      plan,
      actions,
      await this.getRemainingCartographyCoordinates(plan),
    );
  }

  /**
   * STU `PlanAstroMapping`: inside a system the system is charted, on a
   * galaxy field with a map region the region.
   */
  private cartographyTargetAt(ship: Spacecraft): CartographyTarget | null {
    const location = resolveSpacecraftLocation(ship);
    if (location?.scope === 'SYSTEM') return systemTarget(location.systemId);
    const regionId = ship.location?.galaxyField?.regionId;
    return location?.scope === 'GALAXY' && regionId != null
      ? regionTarget(regionId)
      : null;
  }

  private async isCartographyTargetDiscovered(
    userId: number,
    target: CartographyTarget,
  ): Promise<boolean> {
    return target.type === CartographyTargetType.SYSTEM
      ? this.explorationService.isSystemExplored(userId, target.starSystemId)
      : this.dataSource
          .getRepository(RegionDiscovery)
          .existsBy({ userId, mapRegionId: target.mapRegionId });
  }

  /**
   * STU `MapRepository::getRandomMapIdsForAstroMeasurement`: a random 25 %
   * (rounded up) of the passable region fields without `NO_MEASUREPOINT`,
   * except the current field.
   */
  private async selectRegionCartographyFields(
    mapRegionId: number,
    currentFieldId: number | null,
  ): Promise<number[]> {
    const fields = await this.galaxyFieldRepo.find({
      where: { regionId: mapRegionId },
      relations: ['fieldType'],
      order: { id: 'ASC' },
    });
    const eligible = fields.filter(
      (field) =>
        field.id !== currentFieldId &&
        field.isPassable &&
        field.fieldType?.passable !== false &&
        !this.fieldEffectQuery.has(field, FieldEffect.NO_MEASUREPOINT),
    );
    const amount = Math.ceil((eligible.length * REGION_MEASUREMENT_PERCENTAGE) / 100);
    return this.shuffle(eligible)
      .slice(0, amount)
      .map((field) => field.id);
  }

  private async getCartographyPlanAction(
    ship: Spacecraft,
  ): Promise<{ available: boolean; reason: string | null }> {
    if (!this.cartographyTargetAt(ship)) {
      return {
        available: false,
        reason: 'Kartographieplanung erfordert ein Sternensystem oder eine Region',
      };
    }
    if (ship.status === SpacecraftStatus.DESTROYED) {
      return { available: false, reason: 'Schiff ist zerstört' };
    }
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    for (const systemKey of [
      'ASTROMETRY_LAB',
      'SHORT_RANGE_SENSORS',
      'LONG_RANGE_SENSORS',
    ] as const) {
      const system = systems[systemKey];
      if (!system?.active || system.integrity <= 0) {
        return {
          available: false,
          reason:
            'Kartographie benötigt ein aktives intaktes Astrometrie-Labor sowie Kurz- und Langstreckensensoren',
        };
      }
    }
    const [required, assigned] = await Promise.all([
      this.spacecraftCrewService.getRequiredCrew(ship),
      this.spacecraftCrewService.getAssignedCrewCount(ship.id),
    ]);
    if (assigned < required) {
      return {
        available: false,
        reason: 'Nicht genug Crew für die Kartographie',
      };
    }
    return { available: true, reason: null };
  }

  private selectCartographyFields(
    fields: SystemField[],
    colonies: Colony[],
    startX: number,
    startY: number,
  ): number[] {
    const isStart = (field: SystemField) =>
      field.sx === startX && field.sy === startY;
    const available = fields.filter(
      (field) =>
        !isStart(field) &&
        !this.fieldEffectQuery.has(field, FieldEffect.NO_MEASUREPOINT),
    );
    const settledObjectIds = new Set(
      colonies
        .map((colony) => colony.celestialObjectId)
        .filter((id): id is number => id != null),
    );
    const settledFieldIds = new Set(
      colonies
        .map((colony) => colony.systemFieldId)
        .filter((id): id is number => id != null),
    );
    const settled = available.filter(
      (field) =>
        settledFieldIds.has(field.id) ||
        (field.celestialObjectId != null &&
          settledObjectIds.has(field.celestialObjectId)),
    );
    const colonizable = available.filter(
      (field) =>
        !settled.includes(field) &&
        field.celestialObject?.isColonizable === true,
    );
    const safe = available.filter(
      (field) =>
        !settled.includes(field) &&
        !colonizable.includes(field) &&
        field.isPassable &&
        field.damage <= 0,
    );
    const selected = settled.slice(0, 2);
    for (const field of colonizable) {
      if (selected.length >= 5) break;
      selected.push(field);
    }
    for (const field of this.shuffle(safe)) {
      if (selected.length >= 5) break;
      selected.push(field);
    }
    return selected.map((field) => field.id);
  }

  private shuffle<T>(values: T[]): T[] {
    const shuffled = [...values];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const target = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
    }
    return shuffled;
  }

  private async getCartographyPlanActions(
    ship: Spacecraft,
    status: CartographyPlanStatus,
  ): Promise<{
    plan: { available: boolean; reason: string | null };
    finalize: { available: boolean; reason: string | null };
  }> {
    const action = await this.getCartographyPlanAction(ship);
    return {
      plan:
        status === CartographyPlanStatus.PLANNED
          ? action
          : { available: false, reason: 'Kartographieplan besteht bereits' },
      finalize:
        status === CartographyPlanStatus.MEASURED
          ? action
          : {
              available: false,
              reason:
                status === CartographyPlanStatus.FINISHING
                  ? 'Die Kartographie wird bereits finalisiert'
                  : 'Die Kartographie kann noch nicht finalisiert werden',
            },
    };
  }

  private async getRemainingCartographyCoordinates(
    plan: Pick<CartographyPlan, 'targetType' | 'remainingFieldIds'>,
  ): Promise<Array<{ x: number; y: number }>> {
    const fieldIds = plan.remainingFieldIds;
    if (fieldIds.length === 0) return [];
    const coordinates = new Map(
      plan.targetType === CartographyTargetType.REGION
        ? (await this.galaxyFieldRepo.findByIds(fieldIds)).map((field) => [field.id, { x: field.cx, y: field.cy }] as const)
        : (await this.systemFieldRepo.findByIds(fieldIds)).map((field) => [field.id, { x: field.sx, y: field.sy }] as const),
    );
    return fieldIds.flatMap((fieldId) => {
      const coordinate = coordinates.get(fieldId);
      return coordinate ? [coordinate] : [];
    });
  }

  private toCartographyStateDto(
    status: 'NONE' | 'PLANNABLE' | 'DONE',
    target: CartographyTarget | null = null,
    planAction: { available: boolean; reason: string | null } = {
      available: false,
      reason: 'Die Kartographie kann nicht geplant werden',
    },
  ): CartographyPlanDto {
    return {
      id: null,
      targetType: target?.type ?? null,
      starSystemId: target?.type === CartographyTargetType.SYSTEM ? target.starSystemId : null,
      mapRegionId: target?.type === CartographyTargetType.REGION ? target.mapRegionId : null,
      status,
      remainingFieldIds: [],
      remainingCoordinates: [],
      finalizationStartedAt: null,
      finalizationTick: null,
      finalizingSpacecraftId: null,
      completedAt: null,
      completionOutcome: status === 'DONE' ? 'SUCCESS' : null,
      actions: {
        plan:
          status === 'PLANNABLE'
            ? planAction
            : { available: false, reason: null },
        finalize: {
          available: false,
          reason: 'Die Kartographie kann noch nicht finalisiert werden',
        },
      },
    };
  }

  private toCartographyPlanDto(
    plan: {
      id: number;
      targetType: CartographyTargetType;
      starSystemId: number | null;
      mapRegionId: number | null;
      status: CartographyPlanStatus;
      remainingFieldIds: number[];
      finalizationStartedAt: Date | null;
      finalizationTick: number | null;
      finalizingSpacecraftId: number | null;
      completedAt: Date | null;
      completionOutcome: 'SUCCESS' | 'INVALIDATED' | null;
    },
    actions: {
      plan: { available: boolean; reason: string | null };
      finalize: { available: boolean; reason: string | null };
    },
    remainingCoordinates: Array<{ x: number; y: number }>,
  ): CartographyPlanDto {
    return {
      id: plan.id,
      targetType: plan.targetType,
      starSystemId: plan.starSystemId,
      mapRegionId: plan.mapRegionId,
      status: plan.status,
      remainingFieldIds: plan.remainingFieldIds,
      remainingCoordinates,
      finalizationStartedAt: plan.finalizationStartedAt?.toISOString() ?? null,
      finalizationTick: plan.finalizationTick,
      finalizingSpacecraftId: plan.finalizingSpacecraftId,
      completedAt: plan.completedAt?.toISOString() ?? null,
      completionOutcome:
        plan.status === CartographyPlanStatus.DONE
          ? (plan.completionOutcome ?? 'SUCCESS')
          : null,
      actions,
    };
  }

  async setOperatingMode(
    shipId: number,
    userId: number,
    operatingMode: SpacecraftOperatingMode,
  ): Promise<SpacecraftOperatingModeResultDto> {
    const ship = await this.findOne(shipId, userId);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    // STU `StandBy`: leaving hyperspace or cloak triggers the alert check.
    const exposed =
      operatingMode === SpacecraftOperatingMode.STANDBY &&
      (systems.WARPDRIVE?.active === true || systems.CLOAK?.active === true);
    if (operatingMode === SpacecraftOperatingMode.STANDBY) {
      for (const [key, state] of Object.entries(systems)) {
        if (state && key !== 'LIFE_SUPPORT' && key !== 'BEAM_BLOCKER') state.active = false;
      }
      systems.LIFE_SUPPORT = {
        ...(systems.LIFE_SUPPORT ?? { cooldown: 0, integrity: 100 }),
        active: true,
      };
    }
    ship.operatingMode = operatingMode;
    ship.runtimeSystems = systems;
    if (operatingMode === SpacecraftOperatingMode.STANDBY) {
      await this.cartographyPlanService.resetFinishingForSpacecraft(ship.id);
    }
    await this.shipRepo.save(ship);
    if (!exposed) return { operatingMode, systems };
    const current = await this.reactInPlace(ship);
    return { operatingMode, systems: current.runtimeSystems, combatReports: current.combatReports };
  }

  async setAlertState(
    shipId: number,
    userId: number,
    alertState: AlertState,
  ): Promise<SpacecraftAlertMutationResultDto> {
    const ship = await this.findOne(shipId, userId);
    const options = alertState === AlertState.GREEN
      ? {}
      : {
          hasEnoughCrew: await this.spacecraftCrewService.hasEnoughCrew(ship),
          hasColony: (await this.dataSource.getRepository(Colony).count({
            where: { userId },
          })) > 0,
          shieldBlocked: (await this.shipRepo.findOneBy({ tractoredShipId: ship.id }))
            ? 'Das Schiff wird von einem Traktorstrahl gehalten'
            : (await this.anomalyQuery?.findAtLocation(ship.locationId))?.some(
                (entry) => ['ION_STORM', 'SUBSPACE_ELLIPSE'].includes(entry.type),
              )
              ? 'Ionensturm oder Subraumellipse am Ort'
              : undefined,
        };
    const previousAlertState = ship.alertState;
    const result = this.spacecraftAlertService.apply(ship, alertState, options);
    await this.shipRepo.save(ship);
    // STU AlertStateManager: only an actual change to yellow or red.
    if (alertState !== AlertState.GREEN && alertState !== previousAlertState) {
      await this.crewEnhancementService
        .enhanceSpacecraft(ship.id, CrewEnhancementEvent.SET_ALERT_YELLOW_OR_RED)
        .catch((error: unknown) => this.logger.error('Crew experience for alert change failed', error));
    }
    this.gameGateway.emitToUser(ship.userId, WsEventType.SPACECRAFT_EVENT, {
      shipId: ship.id,
      type: 'ALERT_STATE_CHANGED',
      detail: result.messages.join('\n'),
    });
    return {
      applied: true,
      alertState,
      operatingMode: ship.operatingMode,
      systems: result.systems,
      rejections: result.rejections,
    };
  }

  async rename(
    shipId: number,
    userId: number,
    name: string,
  ): Promise<Spacecraft> {
    const nameError = validateShipName(name);
    if (nameError) throw new BadRequestException(nameError);
    const ship = await this.findOne(shipId, userId);
    ship.name = name.trim();
    return this.shipRepo.save(ship);
  }

  async toggleSystem(
    shipId: number,
    userId: number,
    systemKey: SpacecraftRuntimeSystemKey,
    active: boolean,
    /** The fleet switch runs the alert check once for the whole fleet. */
    alertCheck = true,
  ): Promise<{ systems: unknown; combatReports?: CombatReportDto[] }> {
    if (systemKey === 'COLONY_SPHERE') throw new BadRequestException('Die Kolonisierungssphäre ist ein passives System');
    if (systemKey === 'SHUTTLE_RAMP') throw new BadRequestException('Der Schiffshangar ist ein passives System');
    if (systemKey === 'UPLINK') {
      const result = await new StationUplinkService(this.dataSource).toggle(shipId, userId, active);
      this.gameGateway.emitToUser(userId, WsEventType.SPACECRAFT_EVENT, { shipId, type: 'SYSTEM_TOGGLED', detail: `Kooperationsuplink ${active ? 'aktiviert' : 'deaktiviert'}` });
      return result;
    }
    if (systemKey === 'RESOURCE_CONVERTER') throw new BadRequestException('Bitte das Raffinerie-Fenster verwenden');
    if (systemKey === 'RESOURCE_COLLECTOR') throw new BadRequestException('Bitte das Ressourcensammel-Fenster verwenden');
    const ship = await this.findOne(shipId, userId);
    if (active && systemKey !== 'LIFE_SUPPORT') {
      ship.operatingMode = SpacecraftOperatingMode.NORMAL;
    }
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const system = systems[systemKey];
    if (!system) throw new BadRequestException(`Unbekanntes System: ${systemKey}`);
    if (systemKey === 'BEAM_BLOCKER' && !active)
      throw new BadRequestException('Der Beamblocker ist ein dauerhaft aktives Stationssystem');
    if (systemKey === 'BEAM_BLOCKER' && active) {
      this.spacecraftRuntimeStateService.requireActivation(systems, systemKey);
      if (!systems.EPS) throw new BadRequestException('Beamblocker benötigt ein EPS-System');
    }
    const cloakState = systems.CLOAK;
    const labWasActive = systems.ASTROMETRY_LAB?.active === true;
    if (cloakState) {
      const owner = await this.userRepo.findOneBy({ id: ship.userId });
      if (!mayUseCloak(owner?.faction)) {
        // Foreign installations stay stored but can never run.
        if (cloakState.active) systems.CLOAK = { ...cloakState, active: false };
        if (active && systemKey === 'CLOAK') {
          throw new BadRequestException(
            'Der Tarnfeld-Generator ist dem Galaktischen Imperium vorbehalten',
          );
        }
      }
    }
    if (active && systemKey !== 'CLOAK' && systems.CLOAK?.active) {
      if (CLOAK_EXCLUSIVE_SYSTEMS.includes(systemKey as never)) {
        throw new BadRequestException(
          `${systemKey} kann nicht aktiviert werden, solange die Tarnung aktiviert ist`,
        );
      }
    }
    // STU Energy/ProjectileWeaponShipSystem: weapons stay off while unalerted
    // (green alert or no computer), after the cloak check like STU.
    if (
      active &&
      (systemKey === 'WEAPONS' || systemKey === 'TORPEDO_BANK') &&
      (ship.alertState === AlertState.GREEN || !systems.COMPUTER)
    ) {
      throw new BadRequestException(
        `${ship.name}: System ${systemKey === 'WEAPONS' ? 'Strahlenwaffe' : 'Projektilwaffe'} konnte nicht aktiviert werden, weil die Alarmstufe Grün ist`,
      );
    }
    if (active && systemKey === 'CLOAK') {
      const cloakBlock = this.cloakActivationBlock(ship);
      if (cloakBlock) {
        throw new BadRequestException(
          `Die Tarnung kann nicht aktiviert werden, ${cloakBlock}`,
        );
      }
      if (!system.active && ship.energy < CLOAK_ACTIVATION_EPS) {
        throw new BadRequestException('Nicht genug EPS');
      }
    }
    if (active && systemKey === 'SUBSPACE_SCANNER' && !system.active) {
      if (ship.energy < 30) throw new BadRequestException('Nicht genug EPS');
    }
    if (active && systemKey === 'TACHYON_SCANNER' && !system.active) {
      if (ship.energy < TACHYON_ACTIVATION_EPS) {
        throw new BadRequestException('Nicht genug EPS');
      }
    }
    if (active && systemKey === 'MATRIX_SCANNER') {
      throw new BadRequestException('Matrixsensoren sind ein passives System');
    }
    if (active && systemKey === 'ASTROMETRY_LAB') {
      const shortRangeSensors = systems.SHORT_RANGE_SENSORS;
      const longRangeSensors = systems.LONG_RANGE_SENSORS;
      if (
        !shortRangeSensors ||
        !shortRangeSensors.active ||
        shortRangeSensors.integrity <= 0 ||
        !longRangeSensors ||
        !longRangeSensors.active ||
        longRangeSensors.integrity <= 0
      ) {
        throw new BadRequestException(
          'Astrometrie-Labor benötigt aktive intakte Kurz- und Langstreckensensoren',
        );
      }
      if (ship.energy < 1) throw new BadRequestException('Nicht genug EPS');
    }
    if (
      active &&
      systemKey === 'WARPDRIVE' &&
      resolveSpacecraftLocation(ship)?.scope === 'SYSTEM'
    ) {
      throw new BadRequestException(
        'Der Hyperantrieb kann nur außerhalb eines Sternensystems aktiviert werden',
      );
    }
    if (active) {
      if (system.integrity <= 0)
        throw new BadRequestException('System zerstört');
      await this.assertCrewForActivation(ship, systemKey);
      if (systemKey === 'ASTROMETRY_LAB' && !system.active) {
        ship.energy--;
      }
      if (systemKey === 'SUBSPACE_SCANNER' && !system.active) {
        ship.energy -= 30;
      }
      if (systemKey === 'TACHYON_SCANNER' && !system.active) {
        ship.energy -= TACHYON_ACTIVATION_EPS;
      }
      if (systemKey === 'CLOAK' && !system.active) {
        ship.energy -= CLOAK_ACTIVATION_EPS;
        for (const key of CLOAK_EXCLUSIVE_SYSTEMS) {
          const other = systems[key];
          if (other?.active) systems[key] = { ...other, active: false };
        }
        ship.dockedAtId = null;
      }
      if (['SHORT_RANGE_SENSORS', 'LONG_RANGE_SENSORS'].includes(systemKey)) {
        if (systemKey === 'SHORT_RANGE_SENSORS') {
          const colonies = await this.dataSource
            .getRepository(Colony)
            .count({ where: { userId } });
          if (colonies === 0)
            throw new BadRequestException(
              'Zur Aktivierung der Nahbereichssensoren wird eine Kolonie benötigt',
            );
        }
        if (!system.active) {
          if (ship.energy < 1) throw new BadRequestException('Nicht genug EPS');
          ship.energy--;
        }
      }
    } else if (
      systemKey === 'SHORT_RANGE_SENSORS' &&
      ship.alertState === AlertState.RED
    ) {
      throw new BadRequestException(
        'Nahbereichssensoren können bei Alarmstufe Rot nicht deaktiviert werden',
      );
    }
    // STU `DeactivateSystem`: dropping out of hyperspace or cloak exposes the ship.
    const exposed = !active && system.active && (systemKey === 'WARPDRIVE' || systemKey === 'CLOAK');
    systems[systemKey] = { ...system, active };
    ship.runtimeSystems = systems;
    if (
      (active && systemKey === 'CLOAK' && labWasActive) ||
      (!active &&
        [
          'ASTROMETRY_LAB',
          'SHORT_RANGE_SENSORS',
          'LONG_RANGE_SENSORS',
        ].includes(systemKey))
    ) {
      await this.abortCartographyFinalization(
        ship,
        'Die Kartographie-Finalisierung wurde wegen der Deaktivierung eines erforderlichen Systems abgebrochen.',
      );
    }
    await this.shipRepo.save(ship);
    this.gameGateway.emitToUser(ship.userId, WsEventType.SPACECRAFT_EVENT, {
      shipId: ship.id,
      type: 'SYSTEM_TOGGLED',
      detail: `${SYSTEM_NAMES[systemKey]} ${active ? 'aktiviert' : 'deaktiviert'}`,
    });
    if (!exposed || !alertCheck) return { systems };
    const current = await this.reactInPlace(ship);
    return { systems: current.runtimeSystems, combatReports: current.combatReports };
  }

  /** STU `CloakShipSystem::checkActivationConditions`, reason as a clause. */
  private cloakActivationBlock(ship: Spacecraft): string | null {
    if (ship.alertState === AlertState.RED) return 'weil Alarmstufe Rot ist';
    if (
      [ship.location?.galaxyField, ship.location?.systemField].some((field) =>
        this.fieldEffectQuery.has(field, FieldEffect.CLOAK_UNUSEABLE),
      )
    ) {
      return 'weil das Feld den Einsatz der Tarnvorrichtung verhindert';
    }
    return null;
  }

  async setReactorDistribution(
    shipId: number,
    userId: number,
    warpSplit: number,
    autoCarryOver?: boolean,
  ): Promise<{ reactorWarpSplit: number; reactorAutoCarryOver: boolean }> {
    if (warpSplit < 0 || warpSplit > 100) {
      throw new BadRequestException('Die Reaktorverteilung muss zwischen 0 und 100 liegen');
    }
    const ship = await this.findOne(shipId, userId);
    ship.reactorWarpSplit = Math.round(warpSplit);
    if (autoCarryOver !== undefined) {
      ship.reactorAutoCarryOver = autoCarryOver;
    }
    await this.shipRepo.save(ship);
    this.gameGateway.emitToUser(ship.userId, WsEventType.SPACECRAFT_EVENT, {
      shipId: ship.id,
      type: 'REACTOR_ADJUSTED',
      detail: `Verteilung: EPS ${ship.reactorWarpSplit}% / Hyperantrieb ${100 - ship.reactorWarpSplit}% (Übertrag ${ship.reactorAutoCarryOver ? 'aktiviert' : 'deaktiviert'})`,
    });
    return {
      reactorWarpSplit: ship.reactorWarpSplit,
      reactorAutoCarryOver: ship.reactorAutoCarryOver,
    };
  }

  async manualRecharge(
    shipId: number,
    userId: number,
  ): Promise<{ energy: number; warpdrive: number; battery: number }> {
    const ship = await this.findOne(shipId, userId);
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Schiff ist zerstört');
    }
    this.spacecraftResourceFlowService.recharge(ship);
    if (!(await this.destructionService.saveUnlessDestroyed(ship))) {
      throw new BadRequestException('Das Schiff ist zerstört');
    }
    this.gameGateway.emitToUser(ship.userId, WsEventType.SPACECRAFT_EVENT, {
      shipId: ship.id,
      type: 'RECHARGE',
      detail: `EPS ${ship.energy}, Hyperantrieb ${ship.warpdrive}, Batterie ${ship.battery}`,
    });
    return {
      energy: ship.energy,
      warpdrive: ship.warpdrive,
      battery: ship.battery,
    };
  }

  private async assertCrewForActivation(
    ship: Spacecraft,
    systemKey: SpacecraftRuntimeSystemKey,
  ): Promise<void> {
    const modules = ship.modules ?? [];
    if (
      systemKey !== 'BEAM_BLOCKER' &&
      !modules.some((module) =>
        getRuntimeSystemsForModule(module).includes(systemKey),
      )
    )
      return;
    const [crewNeeded, assigned] = await Promise.all([
      this.spacecraftCrewService.getRequiredCrew(ship),
      ship.kind === 'STATION' ? this.spacecraftCrewService.getOwnCrewCount(ship) : this.spacecraftCrewService.getAssignedCrewCount(ship.id),
    ]);
    if (crewNeeded > assigned) {
      throw new BadRequestException(
        `Nicht genügend Crew, um ${SYSTEM_NAMES[systemKey]} zu aktivieren: benötigt ${crewNeeded}, vorhanden ${assigned}`,
      );
    }
  }

  async getModules(shipId: number, userId: number) {
    await this.findOne(shipId, userId);
    const modules = await this.moduleRepo.find({
      where: { spacecraftId: shipId },
    });
    return modules.map((module) => ({
      ...module,
      commodityId:
        this.gameData
          .getAllFabricationItems()
          .find(
            (item) =>
              item.moduleType === module.moduleType &&
              (item.shipyardType ?? module.category) === module.category &&
              (item.moduleLevel ?? module.level) === module.level,
          )?.outputCommodityId ?? null,
    }));
  }

  async surfaceScan(
    shipId: number,
    userId: number,
    celestialObjectId: number,
  ): Promise<{ celestialObjectId: number; created: number }> {
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: [
        'modules',
        'location',
        'location.galaxyField',
        'location.systemField',
      ],
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    const location = resolveSpacecraftLocation(ship);
    if (location?.scope !== 'SYSTEM') {
      throw new BadRequestException(
        'Für einen Oberflächenscan muss sich das Schiff in einem System befinden',
      );
    }
    if (!this.hasSurfaceScanner(ship.modules ?? [])) {
      throw new BadRequestException('Matrixsensoren-Modul erforderlich');
    }

    const object = await this.objectRepo.findOneBy({ id: celestialObjectId });
    if (!object) throw new NotFoundException('Himmelskörper nicht gefunden');
    if (object.systemId !== location.systemId) {
      throw new BadRequestException(
        'Der Himmelskörper befindet sich nicht im aktuellen System',
      );
    }
    if (!supportsStuSurface(object.classId)) {
      throw new BadRequestException(
        'Der Himmelskörper hat keine scanbare Oberfläche',
      );
    }

    const range = await this.getSensorRange(ship);
    const distance = Math.max(
      Math.abs(object.posX - location.x),
      Math.abs(object.posY - location.y),
    );
    if (distance > range) {
      throw new BadRequestException('Der Himmelskörper liegt außerhalb der Sensorreichweite');
    }

    const created = await this.planetGenerator.generateAndPersist(object.id);
    return { celestialObjectId: object.id, created };
  }

  async getShipClasses(userId?: number): Promise<
    Array<
      ShipClassDef & {
        unlocked?: boolean;
        buildCosts?: Array<{
          commodityId: number;
          amount: number;
          name: string;
        }>;
        requirementLabel?: string | null;
      }
    >
  > {
    const classes = await this.shipClassService.findAll();
    if (!userId) {
      return classes;
    }

    return Promise.all(
      classes.map(async (shipClass) => {
        const unlocked = await this.unlockResolver.isShipClassBuildable(
          userId,
          shipClass.id,
        );
        const yamlDef = this.gameData.getShipClassDefByKey(shipClass.key);
        const allowedBuildingFunctionIds =
          yamlDef &&
          'allowedBuildingFunctionIds' in yamlDef &&
          Array.isArray(yamlDef.allowedBuildingFunctionIds)
            ? yamlDef.allowedBuildingFunctionIds
            : null;
        return Object.assign(shipClass, {
          unlocked,
          buildCosts: this.getShipClassBuildCosts(shipClass),
          requirementLabel: shipClass.unlockTechId
            ? (this.gameData.getTech(shipClass.unlockTechId)?.name ??
              `Tech #${shipClass.unlockTechId}`)
            : null,
          allowedBuildingFunctionIds,
        });
      }),
    );
  }

  private getShipClassBuildCosts(
    shipClass: ShipClassDef,
  ): Array<{ commodityId: number; amount: number; name: string }> {
    const definition = this.gameData.getShipClassDefByKey(shipClass.key);
    return (definition?.buildCosts ?? this.calculateShipBuildCosts(shipClass))
      .filter((cost) => cost.amount > 0)
      .map((cost) => ({
        ...cost,
        name:
          this.gameData.getCommodity(cost.commodityId)?.name ??
          `Ware #${cost.commodityId}`,
      }));
  }

  private calculateShipBuildCosts(
    shipClass: ShipClassDef,
  ): Array<{ commodityId: number; amount: number }> {
    return [
      {
        commodityId: 2,
        amount: Math.max(50, Math.round(shipClass.hullBase * 1.5)),
      },
      {
        // Kunststoff: shield share (formerly Tibanna-Gas) plus EPS share
        commodityId: 4,
        amount:
          Math.max(20, Math.round(shipClass.shieldBase * 0.5)) +
          Math.max(0, Math.round(shipClass.epsBase * 0.1)),
      },
      {
        commodityId: 6,
        amount: Math.max(20, Math.round(shipClass.cargoCapacity * 0.25)),
      },
      {
        commodityId: 7,
        amount: Math.max(20, Math.round(shipClass.epsBase * 0.4)),
      },
    ];
  }

  private async shieldRegenerationFor(ship: Spacecraft, crew: number, crewRequired: number): Promise<number> {
    this.spacecraftRuntimeStateService.initialize(ship);
    const now = Date.now();
    if (spacecraftShieldRegenerationRate(ship, crew, crewRequired, [], now) === 0) return 0;
    const anomalies = (await this.anomalyQuery?.findAtLocation(ship.locationId)) ?? [];
    return spacecraftShieldRegenerationRate(ship, crew, crewRequired, anomalies.map((entry) => entry.type), now);
  }

  private async toShipListDto(ship: Spacecraft) {
    const [summary, crew, crewRequired, finalization, shipClass] =
      await Promise.all([
        this.toShipSummary(ship),
        this.spacecraftCrewService.getAssignedCrewCount(ship.id),
        this.spacecraftCrewService.getRequiredCrew(ship),
        this.cartographyPlanService.getPlanForFinalizingSpacecraft(ship.id),
        this.shipClassService.findById(ship.shipClassId),
      ]);
    const flow = this.spacecraftResourceFlowService.calculate(
      ship,
      shipClass?.flightEnergyCost ?? 1,
    );
    const runtimeSystems = this.spacecraftRuntimeStateService.initialize(ship);
    const resolvedLocation = resolveSpacecraftLocation(ship);
    if (!resolvedLocation) throw new Error('Spacecraft location is missing');
    const galaxyField =
      ship.location.galaxyField ?? ship.location.systemField?.starSystem;
    const layerId = galaxyField?.layerId ?? 0;
    const location =
      resolvedLocation.scope === 'SYSTEM'
        ? {
            ...resolvedLocation,
            layerId,
            galaxyX: galaxyField?.cx ?? 0,
            galaxyY: galaxyField?.cy ?? 0,
          }
        : resolvedLocation;
    const layer = ship.location.galaxyField?.layer ?? {
      id: layerId,
      name: `Ebene ${layerId}`,
    };
    const system = (key: SpacecraftRuntimeSystemKey) => {
      const state = runtimeSystems[key];
      return {
        present: Boolean(state),
        active: state?.active === true,
        damaged: Boolean(state && state.integrity < 100),
      };
    };
    const shieldActive = runtimeSystems.SHIELDS?.active === true;

    return {
      ...summary,
      kind: ship.kind,
      stationRole: ship.stationRole,
      dockCapacity: ship.dockCapacity,
      dockedAtId: ship.dockedAtId ?? null,
      dockedAtName: ship.dockedAt?.name ?? null,
      dockedShips:
        ship.kind === 'STATION'
          ? await this.shipRepo.countBy({ dockedAtId: ship.id })
          : 0,
      location,
      layer: { id: layer.id, name: layer.name },
      crew,
      crewRequired,
      crewMax: ship.crewMax,
      shieldActive,
      shieldRegeneration: await this.shieldRegenerationFor(ship, crew, crewRequired),
      energyMax: flow.energy.max,
      energyGain: flow.effectiveEpsProduction,
      energyConsumption: flow.totalSystemConsumption,
      reactorUsage: flow.reactorUsage,
      warpdrive: flow.warpdrive.current,
      warpdriveMax: flow.warpdrive.max,
      warpdriveGain: flow.effectiveWarpProduction,
      reactorFuel: flow.reactorFuel.current,
      reactorFuelMax: flow.reactorFuel.max,
      battery: flow.battery.current,
      batteryMax: flow.battery.max,
      systems: {
        SHORT_RANGE_SENSORS: system('SHORT_RANGE_SENSORS'),
        LONG_RANGE_SENSORS: system('LONG_RANGE_SENSORS'),
        WEAPONS: system('WEAPONS'),
        TORPEDO_BANK: system('TORPEDO_BANK'),
        ...(runtimeSystems.CLOAK ? { CLOAK: system('CLOAK') } : {}),
      },
      specialStatus: finalization
        ? 'CARTOGRAPHY_FINALIZATION'
        : ship.operatingMode === SpacecraftOperatingMode.STANDBY
          ? 'STANDBY'
          : null,
    };
  }

  private async toShipSummary(ship: Spacecraft): Promise<Spacecraft> {
    const shipClass = await this.shipClassService.findById(ship.shipClassId);
    if (shipClass) ship.shipClass = shipClass;
    const moduleCount = await this.moduleRepo.count({
      where: { spacecraftId: ship.id },
    });

    // A multi ship with a colonization sphere can found a colony (the sphere, not the ship, is consumed).
    const hasColonySphere =
      shipClass?.role === MULTI_ROLE &&
      (await this.moduleRepo.exist({ where: { spacecraftId: ship.id, moduleType: ILike(COLONY_SPHERE_MODULE_NAME) } }));

    const flagshipClassKey = await this.resolveFlagshipClassKey(
      ship,
      shipClass?.key ?? null,
    );

    return Object.assign(ship, {
      hasLastCombatReport: await this.lastReports?.has(ship.id) ?? false,
      shipClassName: shipClass?.name || `Class ${ship.shipClassId}`,
      shipClassKey: shipClass?.key || null,
      isShuttle: ['SHUTTLE', 'WORKBEE'].includes(shipClass?.role ?? ''),
      isColonizer: (shipClass?.isColonizer ?? false) || hasColonySphere,
      colonizerTier: shipClass?.colonizerTier ?? null,
      colonizationBuildingId: shipClass?.colonizationBuildingId ?? null,
      locationLabel:
        resolveContextualCelestialObject(ship)?.name ||
        ship.location?.systemField?.starSystem?.name ||
        ship.location?.galaxyField?.starSystem?.name ||
        'Deep Space',
      moduleCount,
      fleetName: ship.fleet?.name || null,
      fleetLeaderId: ship.fleet?.leaderId ?? null,
      fleetIsFixed: ship.fleet?.isFixed ?? false,
      fleetSort: ship.fleet?.sort ?? 0,
      fleetIsHidden: ship.fleet?.isHidden ?? false,
      fleetMembers:
        ship.fleet?.members?.map((member) => ({
          id: member.id,
          name: member.name,
        })) ?? [],
      fleetFlagshipClassKey: flagshipClassKey,
    });
  }

  /** Class key of the fleet's flagship (the leader); null when not in a fleet. */
  private async resolveFlagshipClassKey(
    ship: Spacecraft,
    ownClassKey: string | null,
  ): Promise<string | null> {
    if (!ship.fleet) return null;
    if (ship.fleet.leaderId === ship.id) return ownClassKey;
    const leader = await this.shipRepo.findOne({
      where: { id: ship.fleet.leaderId },
      select: { id: true, shipClassId: true },
    });
    if (!leader) return null;
    return (
      (await this.shipClassService.findById(leader.shipClassId))?.key ?? null
    );
  }

  private async toShipDetail(ship: Spacecraft): Promise<Spacecraft> {
    const withSummary = await this.toShipSummary(ship);
    const location = resolveSpacecraftLocation(ship);
    return Object.assign(withSummary, {
      moduleCategories: ship.modules?.map((module) => module.category) || [],
      navigationBounds: {
        minX: 1,
        maxX:
          location?.scope === 'SYSTEM'
            ? (ship.location.systemField?.starSystem?.maxX ?? 1)
            : (ship.location.galaxyField?.layer?.width ?? location?.x ?? 1),
        minY: 1,
        maxY:
          location?.scope === 'SYSTEM'
            ? (ship.location.systemField?.starSystem?.maxY ?? 1)
            : (ship.location.galaxyField?.layer?.height ?? location?.y ?? 1),
      },
    });
  }

  /** Standard plans follow the model: no module of the other faction, multi launcher on torpedo hulls. */
  private async assertAdminBuildplanFit(
    shipClassId: number,
    moduleSelections: Array<{ slotId: string; commodityId: number }>,
  ): Promise<void> {
    const shipClass = await this.shipClassService.findById(shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    const definition = this.gameData.getShipClassDefByKey(shipClass.key);
    const modules = moduleSelections.map((selection) => {
      const item = this.gameData.getFabricationItemByOutputCommodity(selection.commodityId);
      return { moduleType: item?.moduleType ?? '', faction: item?.faction ?? null };
    });
    const problems = validateFit(
      { key: shipClass.key, role: shipClass.role, factionKey: definition?.factionKey ?? null },
      modules,
    );
    if (problems.length) throw new BadRequestException(problems.join('; '));
  }

  listAdminBuildplans() {
    return this.dataSource
      .getRepository(AdminShipBuildplan)
      .find({ order: { name: 'ASC' } });
  }

  async updateAdminBuildplan(
    id: number,
    shipClassId: number,
    name: string,
    moduleSelections: Array<{ slotId: string; commodityId: number }>,
  ) {
    const repository = this.dataSource.getRepository(AdminShipBuildplan);
    const buildplan = await repository.findOneBy({ id });
    if (!buildplan) throw new NotFoundException('Bauplan nicht gefunden');
    await this.assertAdminBuildplanFit(shipClassId, moduleSelections);
    buildplan.name = name.trim();
    buildplan.shipClassId = shipClassId;
    buildplan.moduleSelections = moduleSelections;
    return repository.save(buildplan);
  }

  async deleteAdminBuildplan(id: number) {
    const result = await this.dataSource
      .getRepository(AdminShipBuildplan)
      .delete(id);
    if (!result.affected) throw new NotFoundException('Bauplan nicht gefunden');
    return { deleted: true, id };
  }

  async createAdminBuildplan(
    shipClassId: number,
    name: string,
    moduleSelections: Array<{ slotId: string; commodityId: number }>,
  ) {
    const shipClass = await this.shipClassService.findById(shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    await this.assertAdminBuildplanFit(shipClassId, moduleSelections);
    const repository = this.dataSource.getRepository(AdminShipBuildplan);
    return repository.save(
      repository.create({
        name: name.trim(),
        shipClassId,
        moduleSelections,
      }),
    );
  }

  async adminListUsers(): Promise<
    Array<Pick<User, 'id' | 'username' | 'email'>>
  > {
    return this.userRepo.find({
      select: {
        id: true,
        username: true,
        email: true,
      },
      order: { username: 'ASC' },
    });
  }

  async getAdminSpawnOptions(shipClassId: number) {
    const shipClass = await this.shipClassService.findById(shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    const layout = this.getAdminShipLayout(shipClass);
    const modules = this.gameData
      .getAllFabricationItems()
      .filter(
        (item) =>
          item.queueType === 'MODULE' &&
          !!item.moduleType &&
          !!item.shipyardType &&
          this.gameData.isShipyardModuleAllowedForShipClass(item, shipClass),
      );
    return {
      torpedoes: {
        capacity: shipClass.torpedoStorageBase,
        compatible: this.gameData
          .getAllTorpedoTypes()
          .filter((type) =>
            type.compatibleShipCategories?.includes(shipClass.category),
          )
          .map((type) => ({
            id: type.id,
            commodityId: type.commodityId,
            name: type.name,
            level: type.level,
            damageType: type.damageType ?? null,
          })),
      },
      slots: layout.slots.map((slot) => ({
        slotId: slot.slotId,
        label: slot.label,
        category: slot.moduleCategory,
        options: modules
          .filter((item) => item.shipyardType === slot.moduleCategory)
          .map((item) => ({
            commodityId: item.outputCommodityId,
            name: item.displayName,
            level: item.moduleLevel ?? 1,
            faction: item.faction ?? null,
          })),
      })),
    };
  }

  async adminSpawnShip(dto: AdminSpawnShipDto): Promise<Spacecraft> {
    const { userId, name, layerId, posX, posY, preset } = dto;
    const buildplan = dto.buildplanId
      ? await this.dataSource.getRepository(AdminShipBuildplan).findOne({
          where: { id: dto.buildplanId },
        })
      : null;
    if (dto.buildplanId && !buildplan)
      throw new NotFoundException('Bauplan nicht gefunden');
    const shipClassId = buildplan?.shipClassId ?? dto.shipClassId;
    const modules = buildplan?.moduleSelections ?? dto.modules;
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Spieler nicht gefunden');
    }

    const shipClass = await this.shipClassService.findById(shipClassId);
    if (!shipClass) {
      throw new NotFoundException('Schiffsklasse nicht gefunden');
    }

    const layer = await this.layerRepo.findOne({ where: { id: layerId } });
    if (!layer) {
      throw new NotFoundException('Kartenebene nicht gefunden');
    }

    if (posX < 1 || posX > layer.width || posY < 1 || posY > layer.height) {
      throw new BadRequestException(
        `Ziel außerhalb der Karte. Kartengröße: ${layer.width}x${layer.height}`,
      );
    }

    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId, cx: posX, cy: posY },
      relations: ['starSystem'],
    });
    if (!galaxyField) {
      throw new BadRequestException('Das Ziel-Galaxiefeld existiert nicht');
    }
    if (!galaxyField.isPassable) {
      throw new BadRequestException('Das Ziel-Galaxiefeld ist nicht passierbar');
    }
    const location = await this.findLocationByGalaxyField(galaxyField.id);
    if (!location) throw new NotFoundException('Position nicht gefunden');

    const ship = await this.dataSource.transaction(async (manager) => {
      const { ship: savedShip, modules: createdModules } =
        await this.createShipInManager(manager, {
          user,
          shipClass,
          modules,
          location,
          name,
          preset,
        });
      const crewRequired = this.spacecraftCrewService.calculateRequiredCrew(
        shipClass.crewMin,
        createdModules,
      );
      const crewCount = Math.min(savedShip.crewMax, crewRequired);
      const rollSpecies = await loadCrewSpeciesRoller(manager, user.id);
      for (let index = 0; index < crewCount; index++) {
        const crew = await manager.getRepository(Crew).save(
          manager.getRepository(Crew).create({
            userId: user.id,
            name: `Admin Crew ${savedShip.id}-${index + 1}`,
            type: CrewType.CREWMAN,
            ...rollSpecies(),
          }),
        );
        await manager.getRepository(CrewAssignment).save(
          manager.getRepository(CrewAssignment).create({
            crewId: crew.id,
            userId: user.id,
            colonyId: null,
            spacecraftId: savedShip.id,
            slot: null,
          }),
        );
      }
      savedShip.crew = crewCount;
      await manager.getRepository(Spacecraft).save(savedShip);
      await staffCrewPositions(manager, this.gameData, [savedShip.id]);
      if (dto.fillTorpedoes) {
        if (!dto.torpedoTypeId) {
          throw new BadRequestException('Kompatiblen Torpedotyp wählen');
        }
        await this.spacecraftTorpedoService.loadFullForSpawn(
          manager,
          savedShip,
          dto.torpedoTypeId,
        );
      }
      return savedShip;
    });

    const hydratedShip = await this.shipRepo.findOneOrFail({
      where: { id: ship.id },
      relations: [
        'modules',
        'fleet',
        'fleet.members',
        'location',
        'location.galaxyField',
        'location.systemField',
      ],
    });
    await this.discoverGalaxyAroundShip(
      hydratedShip,
      layer.id,
      posX,
      posY,
      'SPAWN',
    );
    return hydratedShip;
  }

  /**
   * Builds a ship with modules, stats and runtime systems inside the caller's
   * transaction, without crew. Shared by the admin spawn and trade deals.
   */
  async createShipInManager(
    manager: EntityManager,
    input: {
      user: User;
      shipClass: ShipClassDef;
      modules: AdminSpawnShipDto['modules'];
      location: SpaceLocation;
      name: string;
      preset: AdminShipSpawnPreset;
      /** Salvaged foreign hulls keep their faction modules (Hutt post). */
      ignoreFactionLock?: boolean;
    },
  ): Promise<{ ship: Spacecraft; modules: SpacecraftModule[] }> {
    const { user, shipClass, location, name, preset } = input;
    const selections = this.validateAdminModuleSelections(
      shipClass,
      input.modules,
      user.faction,
      input.ignoreFactionLock,
    );
    const savedShip = await manager.getRepository(Spacecraft).save(
      manager.getRepository(Spacecraft).create({
        name: name.trim() || shipClass.name,
        shipClassId: shipClass.id,
        userId: user.id,
        locationId: location.id,
        location,
        status: SpacecraftStatus.IDLE,
        alertState: AlertState.GREEN,
        operatingMode: SpacecraftOperatingMode.NORMAL,
        hull: shipClass.hullBase,
        hullMax: shipClass.hullBase,
        shields: shipClass.shieldBase,
        shieldsMax: shipClass.shieldBase,
        energy: shipClass.epsBase,
        energyMax: shipClass.epsBase,
        warpSpeed: shipClass.warpdriveBase,
        crew: 0,
        crewMax: shipClass.crewMax,
        cargoUsed: 0,
        cargoMax: shipClass.cargoCapacity,
        battery: shipClass.batteryBase,
        batteryMax: shipClass.batteryBase,
        reactorFuel: shipClass.reactorBase * 10,
        reactorFuelMax: shipClass.reactorBase * 10,
      }),
    );
    const createdModules = await Promise.all(
      selections.map((selection) => {
        const item = this.gameData.getFabricationItemByOutputCommodity(
          selection.commodityId,
        )!;
        return manager.getRepository(SpacecraftModule).save(
          manager.getRepository(SpacecraftModule).create({
            spacecraftId: savedShip.id,
            slotId: selection.slotId,
            moduleType: item.moduleType!,
            category: item.shipyardType!,
            level: item.moduleLevel ?? 1,
            integrity: this.presetIntegrity(preset),
            cooldown: 0,
            isActive: preset !== 'offline',
          }),
        );
      }),
    );
    this.spacecraftStatsService.applyStats(
      savedShip,
      shipClass,
      createdModules,
      await this.spacecraftStatsService.warpdriveFactor(savedShip.userId),
    );
    // Same crew rule as the shipyard: fighters need their minimum crew, standard modules are included.
    savedShip.crewRequired = calculateShipCrewRequired(
      this.gameData,
      shipClass,
      selections.map((selection) => selection.commodityId),
    );
    savedShip.crewMax = Math.max(savedShip.crewMax, savedShip.crewRequired);
    this.applyAdminSpawnPreset(savedShip, preset);
    this.spacecraftRuntimeStateService.initialize(savedShip);
    if (preset === 'operational') {
      const systems =
        this.spacecraftRuntimeStateService.initialize(savedShip);
      for (const state of Object.values(systems)) {
        if (state) {
          state.active = true;
          state.integrity = 100;
          state.cooldown = 0;
        }
      }
      savedShip.runtimeSystems = systems;
    }
    await manager.getRepository(Spacecraft).save(savedShip);
    return { ship: savedShip, modules: createdModules };
  }

  private getAdminShipLayout(shipClass: ShipClassDef) {
    const layout =
      this.gameData.getShipClassSlotRuleForShipClass(shipClass) ??
      this.gameData.getShipClassSlotRule(shipClass.category);
    if (!layout)
      throw new BadRequestException(
        `Kein Schiffslayout für ${shipClass.category} vorhanden`,
      );
    return layout;
  }

  private validateAdminModuleSelections(
    shipClass: ShipClassDef,
    selections: AdminSpawnShipDto['modules'],
    faction: User['faction'],
    ignoreFactionLock = false,
  ) {
    const slots = new Map(
      this.getAdminShipLayout(shipClass).slots.map((slot) => [
        slot.slotId,
        slot,
      ]),
    );
    const seen = new Set<string>();
    return selections.map(({ slotId, commodityId }) => {
      if (seen.has(slotId))
        throw new BadRequestException(`Duplicate module slot: ${slotId}`);
      seen.add(slotId);
      const slot = slots.get(slotId);
      if (!slot) throw new BadRequestException(`Unbekannter Schiffsslot: ${slotId}`);
      const item =
        this.gameData.getFabricationItemByOutputCommodity(commodityId);
      if (!item?.moduleType || item.queueType !== 'MODULE')
        throw new BadRequestException(
          `Ware #${commodityId} ist kein Schiffsmodul`,
        );
      if (!ignoreFactionLock && item.faction != null && item.faction !== faction)
        throw new BadRequestException('Dieses Modul ist einer anderen Fraktion vorbehalten');
      if (
        item.shipyardType !== slot.moduleCategory ||
        !this.gameData.isShipyardModuleAllowedForShipClass(item, shipClass)
      ) {
        throw new BadRequestException(
          `${item.displayName} passt nicht in ${slot.label}`,
        );
      }
      return { slotId, commodityId };
    });
  }

  private presetIntegrity(preset: AdminShipSpawnPreset) {
    return preset === 'damaged' ? 60 : preset === 'critical' ? 20 : 100;
  }

  private applyAdminSpawnPreset(
    ship: Spacecraft,
    preset: AdminShipSpawnPreset,
  ) {
    const factor = preset === 'critical' ? 0.2 : preset === 'damaged' ? 0.6 : 1;
    ship.hull = Math.max(1, Math.floor(ship.hullMax * factor));
    ship.shields = Math.floor(ship.shieldsMax * factor);
    ship.energy = Math.floor(ship.energyMax * factor);
    ship.battery = Math.floor(ship.batteryMax * factor);
    ship.reactorFuel = Math.floor(ship.reactorFuelMax * factor);
    ship.warpdrive = Math.floor(ship.warpdriveMax * factor);
    if (preset === 'offline') {
      ship.operatingMode = SpacecraftOperatingMode.STANDBY;
    }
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

  // In-system impulse navigation: ship-class EPS per entered field
  async navigate(
    shipId: number,
    userId: number,
    targetX: number,
    targetY: number,
  ): Promise<SpacecraftMovement> {
    await this.assertNoOrbitOrderFlightLock(shipId);
    await this.cartographyPlanService.resetFinishingForSpacecraft(shipId);
    await this.takeoverService.cancelForShip(shipId);
    const ship = await this.findOne(shipId, userId);
    const originals = captureMovementOriginals(ship);
    if (ship.kind === 'STATION')
      throw new BadRequestException('Stationen können nicht fliegen');
    await this.assertFleetLeader(ship, userId);
    const currentLocation = resolveSpacecraftField(ship);
    assertSpacecraftNotInStandby(ship, 'dem Flug');
    await this.assertNotTractored(ship);
    if (ship.status === SpacecraftStatus.IN_COMBAT)
      throw new BadRequestException('Während eines Kampfes ist keine Navigation möglich');
    if (ship.status === SpacecraftStatus.DESTROYED)
      throw new BadRequestException('Das Schiff ist zerstört');
    if (currentLocation?.scope !== 'SYSTEM') {
      throw new BadRequestException(
        'Das Schiff befindet sich nicht in einem System. Nutze den Galaxieflug.',
      );
    }
    await this.assertEnoughCrew(ship);
    this.activateDriveForFlight(ship, 'SUBLIGHT_DRIVE');
    this.assertSystemsForFlight(ship, 'sublight');
    const system = await this.systemRepo.findOne({
      where: { id: currentLocation.systemId },
    });
    if (!system) throw new NotFoundException('Aktuelles Sternensystem nicht gefunden');
    if (
      targetX < 1 ||
      targetX > system.maxX ||
      targetY < 1 ||
      targetY > system.maxY
    ) {
      throw new BadRequestException(
        `Ziel außerhalb des Systems. Systemgröße: ${system.maxX}x${system.maxY}`,
      );
    }
    const distance =
      Math.abs(targetX - currentLocation.x) +
      Math.abs(targetY - currentLocation.y);
    this.assertBlindFlightDistance(
      this.spacecraftRuntimeStateService.initialize(ship),
      distance,
    );
    const shipClass = await this.shipClassService.findById(ship.shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    this.undockForFlight(ship);
    const fleetMembers = await this.prepareFleetMembers(
      ship,
      userId,
      (member) => {
        originals.set(member, captureMovementState(member));
        this.activateDriveForFlight(member, 'SUBLIGHT_DRIVE');
        this.assertSystemsForFlight(member, 'sublight');
        this.undockForFlight(member);
      },
      originals,
    );
    const { tractoredShip, flightCost, releaseNotice } = await this.prepareTowing(
      ship,
      shipClass,
      originals,
    );
    const participants = [ship, ...fleetMembers];
    const direction = this.directionFromMove(
      currentLocation.x,
      currentLocation.y,
      targetX,
      targetY,
    );
    // The fleet leader changes when it is destroyed (STU `ChangeFleetLeader`).
    const flight = { leader: ship };
    const result = await this.fieldTransitionExecutor.execute({
      start: { x: currentLocation.x, y: currentLocation.y },
      target: { x: targetX, y: targetY },
      resolveField: (x, y) =>
        this.systemFieldRepo.findOne({
          where: { starSystemId: currentLocation.systemId, sx: x, sy: y },
        }),
      isPassable: (field) => field.isPassable,
      participants: participants.map((member) => ({
        id: member.id,
        canPay: () => member.energy >= flightCost(member),
        pay: () => {
          member.energy -= flightCost(member);
        },
        isDestroyed: () => member.status === SpacecraftStatus.DESTROYED,
      })),
      enter: async (field) => {
        const destination = await this.findLocationBySystemField(field.id);
        const moving = participants.filter((member) => !isSpacecraftDestroyed(member));
        const origins = new Map(
          moving.map((member) => [member, member.location]),
        );
        for (const member of moving) {
          await this.setCurrentLocation(member, destination);
          member.status = SpacecraftStatus.IDLE;
        }
        const carried =
          tractoredShip &&
          ship.tractoredShipId &&
          !isSpacecraftDestroyed(ship) &&
          !isSpacecraftDestroyed(tractoredShip)
            ? [tractoredShip]
            : [];
        for (const target of carried)
          await this.setCurrentLocation(target, destination);
        await this.saveMovementParticipants(
          flight.leader,
          moving,
          originals,
          carried,
        );
        for (const target of carried) await this.cancelTowedOrbitOrder(target);
        for (const member of moving) {
          await this.flightSignatureService.createMovement(
            member,
            origins.get(member) ?? null,
            member.location,
            this.flightDirection(direction),
          );
        }
        await this.applyFieldConsequences(moving, field, originals);
        await this.processCartographyArrival(
          flight.leader,
          currentLocation.systemId,
          field.id,
        );
        await this.statisticsService.countEvent(FLOWN_FIELDS_EVENT);
      },
      reactionContext: (field, coordinate) => ({
        scope: 'SYSTEM',
        fieldId: field.id,
        coordinate,
        leader: flight.leader,
        participants: participants.filter((member) => !isSpacecraftDestroyed(member)),
      }),
      refreshParticipants: () =>
        this.refreshMovementParticipants(participants, originals, flight, tractoredShip),
    });
    if (result.completedSteps === 0 && result.stopReason === 'INSUFFICIENT_ENERGY') {
      throw new BadRequestException('Nicht genügend EPS für die Navigation');
    }
    // The broken beam is persisted with the first entered field.
    if (releaseNotice && result.completedSteps > 0) await sendTractorReleaseNotices(this.messagingService, [releaseNotice]);
    // Every participant may have been destroyed and removed.
    if (isSpacecraftDestroyed(flight.leader)) return { ship: flight.leader, movement: result };
    await this.emitOrbitUpdates(currentLocation, resolveSpacecraftField(flight.leader));
    await this.repairService.cancelForFlight(
      participants.map((member) => member.id),
    );
    const leader = await this.findOne(flight.leader.id, userId);
    if (result.completedSteps > 0) await this.reportTowedFlight(leader, tractoredShip);
    return { ship: leader, movement: result };
  }

  private async processCartographyArrival(
    ship: Spacecraft,
    starSystemId: number,
    fieldId: number,
  ): Promise<void> {
    if (!(await this.isQualifiedForCartography(ship))) return;

    const result = await this.cartographyPlanService.claimArrivedField(
      ship.userId,
      starSystemId,
      fieldId,
    );
    if (!result.claimed) return;

    await this.crewEnhancementService.enhanceSpacecraft(
      ship.id,
      CrewEnhancementEvent.REACH_ASTRO_WAYPOINT,
    );
    await this.prestigeService.change(
      ship.userId,
      1,
      'Kartographie-Messpunkt erreicht',
    );
    await this.messagingService.sendSystem(
      ship.userId,
      'Ein Messpunkt der Systemkartographie wurde erreicht.',
      `cartography-measurement:${ship.userId}:${starSystemId}:${fieldId}`,
      undefined,
      spacecraftMessageTarget(ship),
    );
    if (result.completed) {
      await this.messagingService.sendSystem(
        ship.userId,
        'Alle Messpunkte wurden erreicht. Die Kartographie kann finalisiert werden.',
        `cartography-measured:${ship.userId}:${starSystemId}`,
        undefined,
        spacecraftMessageTarget(ship),
      );
    }
  }

  private async processRegionCartographyArrival(
    ship: Spacecraft,
    mapRegionId: number,
    fieldId: number,
  ): Promise<void> {
    if (!(await this.isQualifiedForCartography(ship))) return;

    const result = await this.cartographyPlanService.claimArrivedRegionField(
      ship.userId,
      mapRegionId,
      fieldId,
    );
    if (!result.claimed) return;

    await this.crewEnhancementService.enhanceSpacecraft(
      ship.id,
      CrewEnhancementEvent.REACH_ASTRO_WAYPOINT,
    );
    await this.prestigeService.change(
      ship.userId,
      STU_PRESTIGE.CARTOGRAPHY_MEASUREMENT_POINT,
      'Kartographie-Messpunkt erreicht',
    );
    await this.messagingService.sendSystem(
      ship.userId,
      'Ein Messpunkt der Regionskartographie wurde erreicht.',
      `cartography-region-measurement:${ship.userId}:${mapRegionId}:${fieldId}`,
      undefined,
      spacecraftMessageTarget(ship),
    );
    if (result.completed) {
      await this.messagingService.sendSystem(
        ship.userId,
        'Alle Messpunkte wurden erreicht. Die Kartographie kann finalisiert werden.',
        `cartography-region-measured:${ship.userId}:${mapRegionId}`,
        undefined,
        spacecraftMessageTarget(ship),
      );
    }
  }

  private async isQualifiedForCartography(ship: Spacecraft): Promise<boolean> {
    if (ship.status === SpacecraftStatus.DESTROYED) return false;
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    return [
      'ASTROMETRY_LAB',
      'SHORT_RANGE_SENSORS',
      'LONG_RANGE_SENSORS',
    ].every((key) => {
      const system = systems[key as SpacecraftRuntimeSystemKey];
      return Boolean(system?.active && system.integrity > 0);
    });
  }

  // Galaxy-map flight: 1 hyperdrive point per entered field
  /** The towed ship of a flight; it may belong to another player (sc-WP-TRACT-1b). */
  private async loadTowedShip(
    ship: Spacecraft,
    originals: Map<Spacecraft, ReturnType<typeof captureMovementState>>,
  ): Promise<Spacecraft[]> {
    if (!ship.tractoredShipId) return [];
    const towed = await this.loadShip({ id: ship.tractoredShipId });
    originals.set(towed, captureMovementState(towed));
    return [towed];
  }

  private reportTowedFlight(puller: Spacecraft, towed: Spacecraft | null) {
    return this.reportTowedShip(
      puller,
      towed,
      (name) => `Die ${name} wurde via Traktorstrahl bis ${spacecraftSectorString(puller)} mitgezogen`,
    );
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
    ship: Spacecraft,
    shipClass: { flightEnergyCost: number },
    originals: Map<Spacecraft, ReturnType<typeof captureMovementState>>,
    resource: 'energy' | 'warpdrive' = 'energy',
  ) {
    const [tractoredShip = null] = await this.loadTowedShip(ship, originals);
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
    return { tractoredShip, flightCost, releaseNotice };
  }

  async flyGalaxy(
    shipId: number,
    userId: number,
    targetX: number,
    targetY: number,
  ): Promise<SpacecraftMovement> {
    await this.assertNoOrbitOrderFlightLock(shipId);
    // Moving ends a region cartography finalization (STU flight consequence).
    await this.cartographyPlanService.resetFinishingForSpacecraft(shipId);
    const ship = await this.findOne(shipId, userId);
    const originals = captureMovementOriginals(ship);
    if (ship.kind === 'STATION')
      throw new BadRequestException('Stationen können nicht fliegen');
    await this.assertFleetLeader(ship, userId);
    const currentLocation = resolveSpacecraftField(ship);
    assertSpacecraftNotInStandby(ship, 'dem Flug');
    await this.assertNotTractored(ship);
    if (ship.status === SpacecraftStatus.IN_COMBAT)
      throw new BadRequestException('Während eines Kampfes ist kein Flug möglich');
    if (ship.status === SpacecraftStatus.DESTROYED)
      throw new BadRequestException('Das Schiff ist zerstört');
    if (currentLocation?.scope !== 'GALAXY') {
      throw new BadRequestException(
        'Das Schiff befindet sich in einem System. Verlasse zuerst das System.',
      );
    }
    await this.assertEnoughCrew(ship);
    this.activateDriveForFlight(ship, 'WARPDRIVE');
    this.assertSystemsForFlight(ship, 'warp');
    const distance =
      Math.abs(targetX - currentLocation.x) +
      Math.abs(targetY - currentLocation.y);
    this.assertBlindFlightDistance(
      this.spacecraftRuntimeStateService.initialize(ship),
      distance,
    );
    const shipClass = await this.shipClassService.findById(ship.shipClassId);
    if (!shipClass) throw new NotFoundException('Schiffsklasse nicht gefunden');
    this.undockForFlight(ship);
    const fleetMembers = await this.prepareFleetMembers(
      ship,
      userId,
      (member) => {
        originals.set(member, captureMovementState(member));
        this.activateDriveForFlight(member, 'WARPDRIVE');
        this.assertSystemsForFlight(member, 'warp');
        this.undockForFlight(member);
      },
      originals,
    );
    const { tractoredShip, flightCost, releaseNotice } = await this.prepareTowing(
      ship,
      shipClass,
      originals,
      'warpdrive',
    );
    const participants = [ship, ...fleetMembers];
    const direction = this.directionFromMove(
      currentLocation.x,
      currentLocation.y,
      targetX,
      targetY,
    );
    ship.lastGalaxyFlightDirection = direction;
    // The fleet leader changes when it is destroyed (STU `ChangeFleetLeader`).
    const flight = { leader: ship };
    const result = await this.fieldTransitionExecutor.execute({
      start: { x: currentLocation.x, y: currentLocation.y },
      target: { x: targetX, y: targetY },
      resolveField: (x, y) =>
        this.galaxyFieldRepo.findOne({
          where: { layerId: currentLocation.layerId, cx: x, cy: y },
        }),
      isPassable: (field) => field.isPassable,
      participants: participants.map((member) => ({
        id: member.id,
        canPay: () => member.warpdrive >= flightCost(member),
        pay: () => {
          member.warpdrive -= flightCost(member);
        },
        isDestroyed: () => member.status === SpacecraftStatus.DESTROYED,
      })),
      enter: async (field, coordinate) => {
        const destination = await this.findLocationByGalaxyField(field.id);
        const moving = participants.filter((member) => !isSpacecraftDestroyed(member));
        const origins = new Map(
          moving.map((member) => [member, member.location]),
        );
        for (const member of moving) {
          member.lastGalaxyFlightDirection = direction;
          await this.setCurrentLocation(member, destination);
          member.status = SpacecraftStatus.IDLE;
        }
        const carried =
          tractoredShip &&
          ship.tractoredShipId &&
          !isSpacecraftDestroyed(ship) &&
          !isSpacecraftDestroyed(tractoredShip)
            ? [tractoredShip]
            : [];
        for (const target of carried)
          await this.setCurrentLocation(target, destination);
        await this.saveMovementParticipants(
          flight.leader,
          moving,
          originals,
          carried,
        );
        for (const target of carried) await this.cancelTowedOrbitOrder(target);
        for (const member of moving) {
          await this.flightSignatureService.createMovement(
            member,
            origins.get(member) ?? null,
            member.location,
            this.flightDirection(direction),
          );
          await this.layerKnowledgeService.markKnown(
            member.userId,
            currentLocation.layerId,
          );
        }
        await this.discoverGalaxyAroundShip(
          flight.leader,
          currentLocation.layerId,
          coordinate.x,
          coordinate.y,
          'FLIGHT',
        );
        await this.applyFieldConsequences(moving, field, originals);
        if (field.regionId != null && !isSpacecraftDestroyed(flight.leader)) {
          await this.processRegionCartographyArrival(flight.leader, field.regionId, field.id);
        }
        await this.statisticsService.countEvent(FLOWN_FIELDS_EVENT);
      },
      reactionContext: (field, coordinate) => ({
        scope: 'GALAXY',
        fieldId: field.id,
        coordinate,
        leader: flight.leader,
        participants: participants.filter((member) => !isSpacecraftDestroyed(member)),
      }),
      refreshParticipants: () =>
        this.refreshMovementParticipants(participants, originals, flight, tractoredShip),
    });
    if (result.completedSteps === 0 && result.stopReason === 'INSUFFICIENT_ENERGY') {
      throw new BadRequestException('Nicht genügend Hyperantriebsladung für den Galaxieflug');
    }
    // The broken beam is persisted with the first entered field.
    if (releaseNotice && result.completedSteps > 0) await sendTractorReleaseNotices(this.messagingService, [releaseNotice]);
    // Every participant may have been destroyed and removed.
    if (isSpacecraftDestroyed(flight.leader)) return { ship: flight.leader, movement: result };
    await this.repairService.cancelForFlight(
      participants.map((member) => member.id),
    );
    const leader = await this.findOne(flight.leader.id, userId);
    if (result.completedSteps > 0) await this.reportTowedFlight(leader, tractoredShip);
    return { ship: leader, movement: result };
  }

  /**
   * After losses or a reaction (alert combat) changed moving ships: destroyed
   * ones drop out of the flight and the fleet expectation, survivors continue
   * with their persisted damage as the new original state. A destroyed leader
   * is replaced by the fleet's new leader chosen on destruction.
   */
  /**
   * STU runs the post-flight consequences for every active ship of the flight
   * and keeps their effects; the step itself is already committed.
   */
  private async applyFieldConsequences(
    moving: Spacecraft[],
    field: FlightConsequenceField,
    originals: MovementOriginals,
  ): Promise<void> {
    for (const member of moving) {
      if (isSpacecraftDestroyed(member)) continue;
      await this.flightConsequencePipeline.onEnterField(member, field);
    }
    const changed = moving.filter((member) => {
      const original = originals.get(member);
      return (
        original &&
        !isSpacecraftDestroyed(member) &&
        !isDeepStrictEqual(captureMovementState(member), original)
      );
    });
    if (!changed.length) return;
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      let rows: Spacecraft[];
      try {
        rows = await manager
          .createQueryBuilder(Spacecraft, 'ship')
          .where({ id: In(changed.map((member) => member.id)) })
          .orderBy('ship.id', 'ASC')
          .setLock('pessimistic_write')
          .setOnLocked('nowait')
          .getMany();
      } catch (error) {
        if (
          error instanceof QueryFailedError &&
          error.driverError.code === '55P03'
        ) {
          throw new BadRequestException(
            'Bewegungszustand ist gesperrt; bitte erneut versuchen',
          );
        }
        throw error;
      }
      for (const member of changed) {
        const row = rows.find((candidate) => candidate.id === member.id);
        const original = originals.get(member);
        if (!row || !original || row.status === SpacecraftStatus.DESTROYED) continue;
        const changes = consequenceChanges(member, original, row);
        if (Object.keys(changes).length) {
          await manager.save(Object.assign(row, changes));
        }
      }
    });
    for (const member of changed) {
      originals.set(member, captureMovementState(member));
    }
  }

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

  /** One movement step only; effects follow a successful commit, not a rejected snapshot. */
  private async saveMovementParticipants(
    leader: Spacecraft,
    participants: Spacecraft[],
    originals: MovementOriginals,
    carried: Spacecraft[] = [],
  ): Promise<void> {
    const aliases = [...new Set([...participants, ...carried])];
    // A selected participant owns payment/runtime mutations; a carried alias
    // must not write the same spacecraft again with its older local state.
    const moving = new Map<number, Spacecraft>();
    for (const member of aliases) {
      if (!moving.has(member.id)) moving.set(member.id, member);
    }
    const committedRows = await this.dataSource.transaction(
      'READ COMMITTED',
      async (manager) => {
        const {
          ship: currentLeader,
          fleet,
          members,
        } = await lockFleetParticipants(manager, leader.userId, leader.id);
        // This bounded extra set uses NOWAIT too; never wait ship-first or chase another fleet.
        let carriedRows: Spacecraft[] = [];
        if (carried.length) {
          try {
            carriedRows = await manager
              .createQueryBuilder(Spacecraft, 'ship')
              .where({ id: In(carried.map((member) => member.id)) })
              .orderBy('ship.id', 'ASC')
              .setLock('pessimistic_write')
              .setOnLocked('nowait')
              .getMany();
          } catch (error) {
            if (
              error instanceof QueryFailedError &&
              error.driverError.code === '55P03'
            ) {
              throw new BadRequestException(
                'Bewegungszustand ist gesperrt; bitte erneut versuchen',
              );
            }
            throw error;
          }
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
            try {
              current.modules = await manager
                .createQueryBuilder(SpacecraftModule, 'module')
                .where({ spacecraftId: current.id })
                .orderBy('module.id', 'ASC')
                .setLock('pessimistic_write')
                .setOnLocked('nowait')
                .getMany();
            } catch (error) {
              if (
                error instanceof QueryFailedError &&
                error.driverError.code === '55P03'
              ) {
                throw new BadRequestException(
                  'Bewegungszustand ist gesperrt; bitte erneut versuchen',
                );
              }
              throw error;
            }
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
        for (const member of moving.values()) {
          const current = currentRows.get(member.id)!;
          applyMovementState(current, member);
          await manager.save(current);
        }
        return currentRows;
      },
    );
    for (const member of aliases) {
      const committed = committedRows.get(member.id);
      if (!committed) throw new Error('Committed movement state missing');
      applyMovementState(member, committed);
      originals.set(member, captureMovementState(member));
      if (originals.fleet?.memberLocations.has(member.id)) {
        originals.fleet.memberLocations.set(member.id, member.locationId);
      }
    }
  }

  private activateDriveForFlight(
    ship: Spacecraft,
    systemKey: 'SUBLIGHT_DRIVE' | 'WARPDRIVE',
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

  // Enter a star system from the galaxy map
  async enterSystem(shipId: number, userId: number): Promise<Spacecraft & { combatReports?: CombatReportDto[] }> {
    await this.assertNoOrbitOrderFlightLock(shipId);
    await this.cartographyPlanService.resetFinishingForSpacecraft(shipId);
    const ship = await this.findOne(shipId, userId);
    const originals = captureMovementOriginals(ship);
    if (ship.kind === 'STATION') {
      throw new BadRequestException('Stationen können nicht fliegen');
    }
    await this.assertFleetLeader(ship, userId);
    const currentLocation = resolveSpacecraftField(ship);
    assertSpacecraftNotInStandby(ship, 'dem Systemeintritt');
    await this.assertNotTractored(ship);

    if (ship.status === SpacecraftStatus.IN_COMBAT) {
      throw new BadRequestException('Während eines Kampfes kann kein System angeflogen werden');
    }
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Schiff ist zerstört');
    }
    if (currentLocation?.scope !== 'GALAXY') {
      throw new BadRequestException('Das Schiff befindet sich bereits in einem System');
    }
    await this.assertEnoughCrew(ship);
    this.activateDriveForFlight(ship, 'SUBLIGHT_DRIVE');
    this.assertSystemsForFlight(ship, 'sublight');

    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: {
        layerId: currentLocation.layerId,
        cx: currentLocation.x,
        cy: currentLocation.y,
      },
    });
    if (!galaxyField || !galaxyField.starSystemId) {
      throw new BadRequestException(
        'An dieser Position gibt es kein Sternensystem',
      );
    }

    const system = await this.systemRepo.findOne({
      where: { id: galaxyField.starSystemId },
    });
    if (!system) throw new NotFoundException('Sternensystem nicht gefunden');
    const entryField = await this.findSystemEntryField(
      system,
      ship.lastGalaxyFlightDirection,
    );

    this.undockForFlight(ship);
    const fleetMembers = await this.prepareFleetMembers(
      ship,
      userId,
      (member) => {
        originals.set(member, captureMovementState(member));
        this.activateDriveForFlight(member, 'SUBLIGHT_DRIVE');
        this.assertSystemsForFlight(member, 'sublight');
        this.undockForFlight(member);
      },
      originals,
    );
    // STU enters a system on a normal flight route, so the beam tows along.
    const carried = await this.loadTowedShip(ship, originals);
    const previousLocation = ship.location;
    const destination = await this.findLocationBySystemField(entryField.id);
    const origins = new Map(
      fleetMembers.map((member) => [member, member.location]),
    );
    await this.setCurrentLocation(ship, destination);
    for (const target of carried) await this.setCurrentLocation(target, destination);
    for (const member of fleetMembers) {
      await this.setCurrentLocation(member, destination);
      member.status = SpacecraftStatus.IDLE;
      const memberSystems =
        this.spacecraftRuntimeStateService.initialize(member);
      if (memberSystems.WARPDRIVE) memberSystems.WARPDRIVE.active = false;
      member.runtimeSystems = memberSystems;
    }
    ship.status = SpacecraftStatus.IDLE;
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    if (systems.WARPDRIVE) systems.WARPDRIVE.active = false;
    ship.runtimeSystems = systems;

    await this.saveMovementParticipants(
      ship,
      [ship, ...fleetMembers],
      originals,
      carried,
    );
    for (const target of carried) await this.cancelTowedOrbitOrder(target);
    for (const member of fleetMembers) {
      await this.flightSignatureService.createMovement(
        member,
        origins.get(member) ?? null,
        member.location,
        this.flightDirection(ship.lastGalaxyFlightDirection ?? 'TOP'),
      );
    }
    await this.flightSignatureService.createMovement(
      ship,
      previousLocation,
      ship.location,
      this.flightDirection(ship.lastGalaxyFlightDirection ?? 'TOP'),
    );
    await this.applyFieldConsequences([ship, ...fleetMembers], entryField, originals);
    await this.repairService.cancelForFlight([
      ship.id,
      ...fleetMembers.map((member) => member.id),
    ]);
    await this.reportTowedShip(ship, carried[0], (name) => `Die ${name} wurde mit in das System gezogen`);
    // STU enters on a flight route: ShipMover's alert check on the entry field.
    return this.reactInPlace(ship, [ship, ...fleetMembers]);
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

  // Leave a star system back to the galaxy map
  async leaveSystem(shipId: number, userId: number): Promise<Spacecraft & { combatReports?: CombatReportDto[] }> {
    await this.assertNoOrbitOrderFlightLock(shipId);
    const ship = await this.findOne(shipId, userId);
    const originals = captureMovementOriginals(ship);
    if (ship.kind === 'STATION') {
      throw new BadRequestException('Stationen können nicht fliegen');
    }
    await this.assertFleetLeader(ship, userId);
    const currentLocation = resolveSpacecraftField(ship);
    assertSpacecraftNotInStandby(ship, 'dem Systemaustritt');
    await this.assertNotTractored(ship);

    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Das Schiff ist zerstört');
    }
    if (ship.status === SpacecraftStatus.IN_COMBAT) {
      throw new BadRequestException('Während eines Kampfes kann das System nicht verlassen werden');
    }
    if (currentLocation?.scope !== 'SYSTEM') {
      throw new BadRequestException('Das Schiff befindet sich nicht in einem System');
    }
    if (ship.status !== SpacecraftStatus.IDLE) {
      throw new BadRequestException('Das Schiff muss angedockt sein, um das System zu verlassen');
    }
    await this.assertEnoughCrew(ship);
    this.activateDriveForFlight(ship, 'WARPDRIVE');
    this.assertSystemsForFlight(ship, 'warp');

    // Get galaxy coordinates from the star system
    const system = await this.systemRepo.findOne({
      where: { id: currentLocation.systemId },
    });
    if (!system) {
      throw new NotFoundException('Aktuelles Sternensystem nicht gefunden');
    }

    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId: system.layerId, cx: system.cx, cy: system.cy },
    });
    this.undockForFlight(ship);
    const fleetMembers = await this.prepareFleetMembers(
      ship,
      userId,
      (member) => {
        originals.set(member, captureMovementState(member));
        this.activateDriveForFlight(member, 'WARPDRIVE');
        this.assertSystemsForFlight(member, 'warp');
        this.undockForFlight(member);
      },
      originals,
    );
    // STU leaves a system on a normal flight route, so the beam tows along.
    const carried = await this.loadTowedShip(ship, originals);
    const previousLocation = ship.location;
    const destination = galaxyField
      ? await this.findLocationByGalaxyField(galaxyField.id)
      : null;
    const origins = new Map(
      fleetMembers.map((member) => [member, member.location]),
    );
    await this.setCurrentLocation(ship, destination);
    for (const target of carried) await this.setCurrentLocation(target, destination);
    for (const member of fleetMembers) {
      await this.setCurrentLocation(member, destination);
      member.status = SpacecraftStatus.IDLE;
    }
    ship.status = SpacecraftStatus.IDLE;

    await this.saveMovementParticipants(
      ship,
      [ship, ...fleetMembers],
      originals,
      carried,
    );
    for (const target of carried) await this.cancelTowedOrbitOrder(target);
    for (const member of fleetMembers) {
      await this.flightSignatureService.createMovement(
        member,
        origins.get(member) ?? null,
        member.location,
        this.flightDirection(ship.lastGalaxyFlightDirection ?? 'TOP'),
      );
    }
    await this.flightSignatureService.createMovement(
      ship,
      previousLocation,
      ship.location,
      this.flightDirection(ship.lastGalaxyFlightDirection ?? 'TOP'),
    );
    if (galaxyField) {
      await this.applyFieldConsequences([ship, ...fleetMembers], galaxyField, originals);
    }
    await this.cartographyPlanService.resetFinishingForSpacecraft(ship.id);
    await this.repairService.cancelForFlight([
      ship.id,
      ...fleetMembers.map((member) => member.id),
    ]);
    await this.reportTowedShip(ship, carried[0], (name) => `Die ${name} wurde mit aus dem System gezogen`);
    return this.reactInPlace(ship, [ship, ...fleetMembers]);
  }

  private assertSystemsForFlight(
    ship: Spacecraft,
    mode: 'sublight' | 'warp',
  ): void {
    const systems = this.spacecraftRuntimeStateService.getSystems(ship);
    const errors: string[] = [];

    if (mode === 'sublight') {
      if (systems.SUBLIGHT_DRIVE?.active !== true) {
        errors.push('Sublight drive offline');
      }
    }

    if (mode === 'warp') {
      if (systems.WARPDRIVE?.active !== true) {
        errors.push('Hyperantrieb offline');
      }
    }

    if (errors.length > 0) {
      throw new BadRequestException(errors.join('; '));
    }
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
    const fleet = await this.requireFleet(userId, ship.fleetId);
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
  ): Promise<Spacecraft[]> {
    if (!leader.fleetId) return [];
    const result = await this.dataSource.transaction(async (manager) => {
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
      for (const { member } of blocked) {
        await manager.update(Spacecraft, member.id, { fleetId: null });
        member.fleetId = null;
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
    for (const { member, reason } of result.blocked) {
      this.gameGateway.emitToUser(member.userId, WsEventType.SPACECRAFT_EVENT, {
        shipId: member.id,
        type: 'FLEET_MEMBER_LEFT_BEHIND',
        detail: `${member.name} hat die Flotte verlassen: ${reason}`,
      });
    }
    return result.movable;
  }

  // Fleet management
  async createFleet(
    userId: number,
    name: string,
    leaderId: number,
  ): Promise<Fleet> {
    return this.dataSource.transaction(async (manager) => {
      const { ship: leader } = await lockFleetParticipants(
        manager,
        userId,
        leaderId,
      );
      if (leader.fleetId) {
        throw new BadRequestException('Das Schiff ist bereits in einer Flotte');
      }
      this.assertFleetName(name);
      await this.assertFleetCrewLimit(manager, [], leader);
      const saved = await manager.save(
        Fleet,
        manager.create(Fleet, {
          name: name.trim(),
          userId,
          leaderId,
        }),
      );
      await manager.update(Spacecraft, leader.id, { fleetId: saved.id });
      return saved;
    });
  }

  async joinFleet(
    userId: number,
    fleetId: number,
    shipId: number,
  ): Promise<Spacecraft> {
    await this.dataSource.transaction(async (manager) => {
      const { fleet, ship, members } = await lockFleetParticipants(
        manager,
        userId,
        shipId,
        fleetId,
      );
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      if (ship.fleetId) {
        throw new BadRequestException('Das Schiff ist bereits in einer Flotte');
      }
      if (ship.status === SpacecraftStatus.DESTROYED) {
        throw new BadRequestException(
          'Zerstörte Schiffe können keiner Flotte beitreten',
        );
      }
      if (ship.status !== SpacecraftStatus.IDLE) {
        throw new BadRequestException('Das Schiff ist nicht einsatzbereit');
      }
      const leader = members.find((member) => member.id === fleet.leaderId);
      if (!leader || ship.locationId !== leader.locationId) {
        throw new BadRequestException(
          'Schiff und Flottenführer müssen sich auf demselben Feld befinden',
        );
      }
      await this.assertFleetCrewLimit(manager, members, ship);
      await manager.update(Spacecraft, ship.id, { fleetId });
    });
    return this.findOne(shipId, userId);
  }

  async leaveFleet(userId: number, shipId: number): Promise<Spacecraft> {
    await this.dataSource.transaction(async (manager) => {
      const { ship, fleet } = await lockFleetParticipants(
        manager,
        userId,
        shipId,
      );
      if (!fleet)
        throw new BadRequestException('Das Schiff ist in keiner Flotte');
      // STU `LeaveFleet`: the leader dissolves the fleet or hands it over.
      if (fleet.leaderId === ship.id) {
        throw new BadRequestException(
          'Der Flottenführer kann die Flotte nicht verlassen; löse sie auf oder übergib die Führung',
        );
      }
      await manager.update(Spacecraft, ship.id, { fleetId: null });
    });
    return this.findOne(shipId, userId);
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

  /** Returns the orbit order notifications to send after the commit. */
  private async dissolveLockedFleet(
    manager: EntityManager,
    fleet: Fleet,
    members: Spacecraft[],
  ): Promise<() => Promise<void>> {
    // STU `DeleteFleet`: a running orbit order ends before the fleet goes.
    const notify =
      (await this.orbitOrders?.lifecycle?.cancelForFleet(manager, fleet.id)) ??
      (async () => undefined);
    for (const member of members) {
      await manager.update(Spacecraft, member.id, { fleetId: null });
    }
    await manager.delete(Fleet, fleet.id);
    return notify;
  }

  async dissolveFleet(userId: number, fleetId: number): Promise<void> {
    const notify = await this.dataSource.transaction(async (manager) => {
      const hint = await manager.findOneBy(Fleet, { id: fleetId, userId });
      if (!hint) throw new NotFoundException('Flotte nicht gefunden');
      const { fleet, members } = await lockFleetParticipants(
        manager,
        userId,
        hint.leaderId,
        fleetId,
      );
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      return this.dissolveLockedFleet(manager, fleet, members);
    });
    await notify();
  }

  /**
   * STU `CorruptFleetDeletion`: dissolves a fleet without members or above
   * the crew limit. Returns the dissolved fleet, or null when it is intact.
   */
  async dissolveCorruptFleet(
    fleetId: number,
  ): Promise<{ userId: number; name: string; empty: boolean } | null> {
    let dissolved: { userId: number; name: string; empty: boolean } | null = null;
    const notify = await this.dataSource.transaction(async (manager) => {
      const fleet = await manager.findOne(Fleet, {
        where: { id: fleetId },
        lock: { mode: 'for_no_key_update' },
      });
      if (!fleet) return null;
      const members = await manager.find(Spacecraft, {
        where: { fleetId },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      const empty = members.length === 0;
      await this.withShipClasses(manager, members);
      if (!empty && fleetCrewSum(members) <= CREW_PER_FLEET) return null;
      dissolved = { userId: fleet.userId, name: fleet.name, empty };
      return this.dissolveLockedFleet(manager, fleet, members);
    });
    await notify?.();
    return dissolved;
  }

  async renameFleet(
    userId: number,
    fleetId: number,
    name: string,
  ): Promise<Fleet> {
    this.assertFleetName(name);
    return this.dataSource.transaction(async (manager) => {
      const fleet = await manager.findOne(Fleet, {
        where: { id: fleetId, userId },
        lock: { mode: 'for_no_key_update' },
      });
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      await manager.update(Fleet, fleet.id, { name: name.trim() });
      fleet.name = name.trim();
      return fleet;
    });
  }

  async setFleetVisibility(
    userId: number,
    fleetId: number,
    isHidden: boolean,
  ): Promise<Fleet> {
    if (typeof isHidden !== 'boolean') {
      throw new BadRequestException(
        'Sichtbarkeit muss ein boolescher Wert sein',
      );
    }
    return this.dataSource.transaction(async (manager) => {
      const fleet = await manager.findOne(Fleet, {
        where: { id: fleetId, userId },
        lock: { mode: 'for_no_key_update' },
      });
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      await manager.update(Fleet, fleet.id, { isHidden });
      fleet.isHidden = isHidden;
      return fleet;
    });
  }

  async prioritizeFleet(userId: number, fleetId: number): Promise<Fleet> {
    return this.dataSource.transaction(async (manager) => {
      // Stable lock order serializes simultaneous reordering requests.
      const fleets = await manager.find(Fleet, {
        where: { userId },
        order: { id: 'ASC' },
        lock: { mode: 'for_no_key_update' },
      });
      const fleet = fleets.find((item) => item.id === fleetId);
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      const remaining = fleets
        .filter((item) => item.id !== fleetId)
        .sort((a, b) => b.sort - a.sort || a.id - b.id);
      const ordered = [fleet, ...remaining];
      // Renumber to bounded ranks instead of growing a counter indefinitely.
      for (const [index, item] of ordered.entries()) {
        const sort = ordered.length - index - 1;
        if (item.sort !== sort) await manager.update(Fleet, item.id, { sort });
        item.sort = sort;
      }
      return fleet;
    });
  }

  async setFleetAlertState(
    userId: number,
    fleetId: number,
    alertState: AlertState,
  ) {
    await this.requireFleet(userId, fleetId);
    const members = await this.shipRepo.find({ where: { fleetId, userId } });
    const applied: Array<{ shipId: number; shipName: string }> = [];
    const failed: Array<{ shipId: number; shipName: string; reason: string }> =
      [];

    for (const member of members) {
      try {
        await this.setAlertState(member.id, userId, alertState);
        applied.push({ shipId: member.id, shipName: member.name });
      } catch (error: unknown) {
        failed.push({
          shipId: member.id,
          shipName: member.name,
          reason:
            error instanceof Error
              ? error.message
              : 'Alarmstufe konnte nicht geändert werden',
        });
      }
    }

    return { alertState, applied, failed };
  }

  /** STU `activateFleet`/`deactivateFleet`: every member switches on its own. */
  async toggleFleetSystem(
    userId: number,
    fleetId: number,
    systemKey: FleetSwitchableSystemKey,
    active: boolean,
  ): Promise<FleetSystemToggleResultDto> {
    if (!FLEET_SWITCHABLE_SYSTEM_KEYS.includes(systemKey)) {
      throw new BadRequestException(
        'Dieses System kann nicht flottenweit geschaltet werden',
      );
    }
    if (typeof active !== 'boolean') {
      throw new BadRequestException('active muss ein boolescher Wert sein');
    }
    const fleet = await this.requireFleet(userId, fleetId);
    const members = await this.shipRepo.find({
      where: { fleetId, userId },
      order: { id: 'ASC' },
    });
    const result: FleetSystemToggleResultDto = {
      systemKey,
      active,
      applied: [],
      failed: [],
    };
    let exposed = false;
    for (const member of members) {
      try {
        await this.toggleSystem(member.id, userId, systemKey, active, false);
        result.applied.push({ shipId: member.id, shipName: member.name });
        exposed ||= !active && (systemKey === 'WARPDRIVE' || systemKey === 'CLOAK') &&
          this.spacecraftRuntimeStateService.initialize(member)[systemKey]?.active === true;
      } catch (error: unknown) {
        result.failed.push({
          shipId: member.id,
          shipName: member.name,
          reason:
            error instanceof Error
              ? error.message
              : 'System konnte nicht geschaltet werden',
        });
      }
    }
    if (!exposed) return result;
    const reports = await this.fieldTransitionExecutor.reactInPlace(await this.findOne(fleet.leaderId, userId), members);
    return reports.length ? { ...result, combatReports: reports } : result;
  }

  /** STU alert check after an exposure in place; the ship comes back as the fights left it. */
  private async reactInPlace(
    ship: Spacecraft,
    participants?: Spacecraft[],
  ): Promise<Spacecraft & { combatReports?: CombatReportDto[] }> {
    const reports = await this.fieldTransitionExecutor.reactInPlace(ship, participants);
    const current = await this.findOne(ship.id, ship.userId);
    return reports.length ? Object.assign(current, { combatReports: reports }) : current;
  }

  /** Hangs the class on ships loaded without it (row locks do not mix with a join); needed for fleet points. */
  private async withShipClasses(manager: EntityManager, ships: Spacecraft[]): Promise<void> {
    const missing = [...new Set(ships.filter((ship) => !ship.shipClass).map((ship) => ship.shipClassId))];
    if (missing.length === 0) return;
    const classes = new Map((await manager.find(ShipClassDef, { where: { id: In(missing) } })).map((shipClass) => [shipClass.id, shipClass]));
    for (const ship of ships) ship.shipClass ??= classes.get(ship.shipClassId) as ShipClassDef;
  }

  private async assertFleetCrewLimit(manager: EntityManager, members: Spacecraft[], joining: Spacecraft) {
    await this.withShipClasses(manager, [...members, joining]);
    if (fleetCrewSum([...members, joining]) > CREW_PER_FLEET) {
      throw new BadRequestException(
        `${joining.name}: Es sind maximal ${CREW_PER_FLEET} Crew pro Flotte möglich`,
      );
    }
  }

  async toggleFleetFixation(userId: number, fleetId: number): Promise<Fleet> {
    return this.dataSource.transaction(async (manager) => {
      const hint = await manager.findOneBy(Fleet, { id: fleetId, userId });
      if (!hint) throw new NotFoundException('Flotte nicht gefunden');
      const { fleet } = await lockFleetParticipants(
        manager,
        userId,
        hint.leaderId,
        fleetId,
      );
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      await manager.update(Fleet, fleet.id, { isFixed: !fleet.isFixed });
      fleet.isFixed = !fleet.isFixed;
      return fleet;
    });
  }

  async changeFleetLeader(
    userId: number,
    fleetId: number,
    leaderId: number,
  ): Promise<Fleet> {
    return this.dataSource.transaction(async (manager) => {
      const { fleet, ship: leader } = await lockFleetParticipants(
        manager,
        userId,
        leaderId,
        fleetId,
      );
      if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
      if (leader.fleetId !== fleet.id) {
        throw new BadRequestException(
          'Der neue Flottenführer ist kein Mitglied',
        );
      }
      await manager.update(Fleet, fleet.id, { leaderId });
      // The fleet keeps its orbit order (STU); it now hangs on the new leader.
      await manager.query(
        'UPDATE "colony_orbit_assignments" SET "spacecraftId" = $1 WHERE "fleetId" = $2',
        [leaderId, fleet.id],
      );
      fleet.leaderId = leaderId;
      return fleet;
    });
  }

  private async requireFleet(userId: number, fleetId: number): Promise<Fleet> {
    const fleet = await this.fleetRepo.findOne({
      where: { id: fleetId, userId },
    });
    if (!fleet) throw new NotFoundException('Flotte nicht gefunden');
    return fleet;
  }

  private assertFleetName(name: string): void {
    const nameError = validateShipName(name, 'Flottenname');
    if (nameError) throw new BadRequestException(nameError);
  }

  async getUserFleets(
    userId: number,
  ): Promise<Array<Fleet & { crewSum: number; crewLimit: number }>> {
    const fleets = await this.fleetRepo.find({
      where: { userId },
      relations: ['members', 'members.shipClass'],
      order: { sort: 'DESC', id: 'ASC' },
    });
    return fleets.map((fleet) =>
      Object.assign(fleet, {
        crewSum: fleetCrewSum(fleet.members ?? []),
        crewLimit: CREW_PER_FLEET,
      }),
    );
  }

  private findLocationByGalaxyField(
    galaxyFieldId: number,
  ): Promise<SpaceLocation | null> {
    return this.dataSource.getRepository(SpaceLocation).findOne({
      where: { galaxyFieldId },
      relations: ['galaxyField'],
    });
  }

  private findLocationBySystemField(
    systemFieldId: number,
  ): Promise<SpaceLocation | null> {
    return this.dataSource.getRepository(SpaceLocation).findOne({
      where: { systemFieldId },
      relations: ['systemField', 'systemField.celestialObject', 'systemField.starSystem'],
    });
  }

  private async setCurrentLocation(
    ship: Spacecraft,
    location: SpaceLocation | null,
  ): Promise<void> {
    if (!location) throw new NotFoundException('Position nicht gefunden');
    ship.locationId = location.id;
    ship.location = location;
  }

  private async discoverGalaxyAroundShip(
    ship: Spacecraft,
    layerId: number | null,
    cx: number | null,
    cy: number | null,
    source: string,
  ): Promise<void> {
    if (!layerId || cx == null || cy == null) return;
    await this.explorationService.discoverArea({
      userId: ship.userId,
      layerId,
      cx,
      cy,
      radius: await this.getSensorRange(ship),
      level: ExplorationLevel.TERRAIN,
      source,
    });
  }

  async getSensorRange(ship: Spacecraft): Promise<number> {
    const lss =
      this.spacecraftRuntimeStateService.initialize(ship).LONG_RANGE_SENSORS;
    if (!lss?.active || lss.integrity <= 0) return 0;
    const modules =
      ship.modules ??
      (await this.moduleRepo.find({
        where: { spacecraftId: ship.id },
      }));
    // The ship reaches as far as its best sensor module; a worse module means a worse ship. Without any (old
    // ships) it keeps 3 fields.
    let maxRange = 0;
    let hasSensor = false;
    for (const mod of modules) {
      const def = this.gameData
        .getAllModules()
        .find((m) => m.name === mod.moduleType);
      if (def?.category === 'SENSORS') {
        const base =
          (def.public as Record<string, number>)?.baseSensorRange ?? 2;
        const range = base + (mod.level - 1);
        hasSensor = true;
        if (range > maxRange) maxRange = range;
      }
    }
    if (!hasSensor) maxRange = 3;
    return Math.ceil((maxRange * lss.integrity) / 100);
  }

  private hasSurfaceScanner(modules: SpacecraftModule[]): boolean {
    return modules.some((module) => {
      if (!module.isActive || module.integrity <= 0) return false;
      const def = this.gameData
        .getAllModules()
        .find((candidate) => candidate.name === module.moduleType);
      return Boolean(
        def &&
        def.category === 'SENSORS' &&
        (def.public as Record<string, unknown>)?.canSurfaceScan === true,
      );
    });
  }

  async scanNearbyTarget(shipId: number, userId: number, targetShipId: number) {
    const ship = await this.findOne(shipId, userId);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    if (
      !systems.SHORT_RANGE_SENSORS?.active ||
      systems.SHORT_RANGE_SENSORS.integrity <= 0
    )
      throw new BadRequestException('Nahbereichssensoren sind nicht aktiv');
    if (ship.energy < 1) throw new BadRequestException('Nicht genug EPS');
    const target = await this.shipRepo.findOne({
      where: { id: targetShipId },
      relations: [
        'user',
        'modules',
        'location',
        'location.galaxyField',
        'location.systemField',
      ],
    });
    if (!target || isRpgHidden(target) || target.status === SpacecraftStatus.DESTROYED)
      throw new NotFoundException('Zielschiff nicht gefunden');
    const scanDecision = decideNearbyInteraction(
      'SCAN',
      buildNearbyInteractionContext(
        ship,
        systems,
        target,
        this.spacecraftRuntimeStateService.initialize(target),
      ),
    );
    if (!scanDecision.allowed)
      throw new BadRequestException(
        scanDecision.reason ?? 'Ziel muss sich auf demselben Feld befinden',
      );
    ship.energy--;
    await this.shipRepo.save(ship);
    await this.foreignCrewExperience
      ?.grant(ship, target.userId, CrewEnhancementEvent.FOREIGN_SPACECRAFT_SCAN)
      .catch((error: unknown) => this.logger.error('Crew experience for ship scan failed', error));
    const discoveryService =
      target.kind === SpacecraftKind.STATION
        ? this.stationClassDiscoveryService
        : this.shipClassDiscoveryService;
    const discovery =
      target.userId === userId
        ? { discovered: false, prestigeAwarded: 0, name: null }
        : await discoveryService.discover({
            userId,
            shipClassId: target.shipClassId,
            sourceSpacecraftId: ship.id,
            targetSpacecraftId: target.id,
          });
    const rpgEntry =
      target.userId === userId
        ? null
        : await this.dataSource.manager.findOneBy(RpgShipDatabaseEntry, { spacecraftId: target.id });
    if (rpgEntry) await this.rpgShipDatabase?.discover(userId, rpgEntry);
    const [logbook, crewPositions] = await Promise.all([
      scanLogbook(this.dataSource.manager, userId, target.id, new Date()),
      this.spacecraftCrewService.getScanCrew(target),
    ]);
    return {
      id: target.id,
      name: target.name,
      shipClassId: target.shipClassId,
      username: target.user ? target.user.displayName || target.user.username : null,
      hull: target.hull,
      hullMax: target.hullMax,
      shields: target.shields,
      shieldsMax: target.shieldsMax,
      crew: target.crew,
      crewMax: target.crewMax,
      energy: target.energy,
      battery: target.battery,
      reactorFuel: target.reactorFuel,
      reactorFuelMax: target.reactorFuelMax,
      alertState: target.alertState,
      modules: (target.modules ?? []).map((module) => ({
        moduleType: module.moduleType,
        category: module.category,
        integrity: module.integrity,
        isActive: module.isActive,
      })),
      runtimeSystems: this.spacecraftRuntimeStateService.initialize(target),
      discovery,
      logbook,
      crewPositions,
    };
  }

  async listBuoys(userId: number): Promise<SpacecraftOwnBuoyDto[]> {
    const buoys = await this.buoyRepo.find({
      where: { userId },
      relations: { user: true, location: { galaxyField: true, systemField: { starSystem: true } } },
      order: { createdAt: 'DESC' },
    });
    return buoys.map((buoy) => {
      const { galaxyField, systemField } = buoy.location;
      const sector = systemField
        ? `${systemField.sx}|${systemField.sy} (${systemField.starSystem.name}-System)`
        : `${galaxyField?.cx ?? '?'}|${galaxyField?.cy ?? '?'}`;
      return { ...toBuoyDto(buoy), sector };
    });
  }

  /** Hulls waiting in the user's colony hangars, so the ship list shows them without visiting every colony. */
  async listColonyHangars(userId: number): Promise<SpacecraftColonyHangarDto[]> {
    const defs = this.gameData.getAllHangarShipDefs();
    if (defs.length === 0) return [];
    const defByCommodity = new Map(defs.map((def) => [def.hangarCommodityId, def]));
    const storages = await this.dataSource.getRepository(ColonyStorage).find({
      where: {
        commodityId: In([...defByCommodity.keys()]),
        amount: MoreThan(0),
        colony: { userId, isAbandoned: false },
      },
      relations: { colony: { starSystem: true, systemField: true } },
    });
    const classes = storages.length
      ? await this.dataSource.getRepository(ShipClassDef).find({
          where: { key: In([...new Set(storages.map((storage) => defByCommodity.get(storage.commodityId)!.shipClassKey))]) },
        })
      : [];
    const classIdByKey = new Map(classes.map((shipClass) => [shipClass.key, shipClass.id]));
    return storages
      .map((storage) => {
        const def = defByCommodity.get(storage.commodityId)!;
        const { colony } = storage;
        const field = colony.systemField;
        const position = field ? `${field.sx}|${field.sy}` : `${colony.posX}|${colony.posY}`;
        return {
          colonyId: colony.id,
          colonyName: colony.name,
          sector: colony.starSystem ? `${position} (${colony.starSystem.name}-System)` : position,
          shipClassId: classIdByKey.get(def.shipClassKey) ?? null,
          shipClassKey: def.shipClassKey,
          displayName: def.displayName,
          amount: storage.amount,
        };
      })
      .sort((a, b) => a.colonyName.localeCompare(b.colonyName, 'de') || a.colonyId - b.colonyId || a.displayName.localeCompare(b.displayName, 'de'));
  }

  async dropBuoy(shipId: number, userId: number, rawText: string) {
    const ship = await this.findOne(shipId, userId);
    const text = rawText?.trim() ?? '';
    if (!text || text.length > 60) throw new BadRequestException('Bojen-Text muss 1 bis 60 Zeichen enthalten');
    if (ship.status !== SpacecraftStatus.IDLE || ship.energy < 1) throw new BadRequestException('Schiff kann derzeit keine Boje setzen');
    const systems = this.spacecraftRuntimeStateService.initialize(ship) as Record<string, { active?: boolean; integrity?: number }>;
    if (systems.SHIELDS?.active === true || systems.CLOAK?.active === true) throw new BadRequestException('Schilde und Tarnung müssen deaktiviert sein');
    const torpedo = await this.cargoRepo.findOneBy({ spacecraftId: ship.id, commodityId: 88 });
    if (!torpedo || torpedo.amount < 1) throw new BadRequestException('Keine Sondenboje geladen');
    const count = await this.buoyRepo.countBy({ userId });
    if (count >= 16) throw new BadRequestException('Maximal 16 aktive Bojen erlaubt');
    torpedo.amount -= 1;
    ship.energy -= 1;
    const buoy = this.buoyRepo.create({ userId, spacecraftId: ship.id, locationId: ship.locationId, text });
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(CargoItem).save(torpedo);
      await manager.getRepository(Spacecraft).save(ship);
      await manager.getRepository(Buoy).save(buoy);
    });
    return buoy;
  }

  async pickUpBuoy(shipId: number, buoyId: number, userId: number) {
    const ship = await this.findOne(shipId, userId);
    if (ship.status !== SpacecraftStatus.IDLE || ship.energy < 1) throw new BadRequestException('Schiff kann derzeit keine Boje aufnehmen');
    const buoy = await this.buoyRepo.findOneBy({ id: buoyId });
    if (!buoy || buoy.locationId !== ship.locationId) throw new NotFoundException('Boje nicht gefunden');
    const result = await this.dataSource.transaction(async (manager) => {
      const current = await manager.getRepository(Buoy).findOneBy({ id: buoyId });
      if (!current) throw new NotFoundException('Boje wurde bereits aufgenommen');
      await manager.getRepository(Buoy).remove(current);
      ship.energy -= 1;
      await manager.getRepository(Spacecraft).save(ship);
      const cargoRepo = manager.getRepository(CargoItem);
      let cargo = await cargoRepo.findOneBy({ spacecraftId: ship.id, commodityId: 88 });
      if (!cargo) cargo = cargoRepo.create({ spacecraftId: ship.id, commodityId: 88, amount: 0 });
      cargo.amount += 1;
      await cargoRepo.save(cargo);
      return current;
    });
    if (result.userId !== userId) {
      await this.messagingService.sendSystem(result.userId, `Deine Boje "${result.text}" wurde von Schiff #${ship.id} aufgenommen.`);
    }
    return { pickedUp: true, buoy: result };
  }

  async getFieldContext(shipId: number, userId: number) {
    const ship = await this.findOne(shipId, userId);
    const location = resolveSpacecraftLocation(ship);
    const celestialObjectId = resolveContextualCelestialObjectId(ship);
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const leaveReason = this.getSystemExitUnavailableReason(ship, systems);
    const colony =
      location?.scope === 'SYSTEM'
        ? await this.dataSource.getRepository(Colony).findOne({
            where: {
              starSystemId: location.systemId,
              posX: location.x,
              posY: location.y,
              isAbandoned: false,
            },
            relations: ['celestialObject', 'fields', 'user'],
          })
        : null;
    const shipClass = colony
      ? await this.shipClassService.findById(ship.shipClassId)
      : null;
    const canSurfaceScan =
      colony != null &&
      this.hasSurfaceScanner(ship.modules ?? []) &&
      colony.userId !== userId;
    const canLand =
      colony?.userId === userId &&
      colony.fields.some(
        (field) =>
          field.buildingId != null &&
          !field.isBuilding &&
          field.isActive &&
          this.gameData
            .getBuildingFunctions(field.buildingId)
            .includes(COLONY_FUNCTION_IDS.AIRFIELD),
      ) &&
      shipClass != null &&
      this.gameData.getHangarShipDef(shipClass.key) != null;
    const [viewer, colonyOwner] =
      colony?.userId != null && colony.userId !== userId
        ? await Promise.all([
            this.userRepo.findOneBy({ id: userId }),
            this.userRepo.findOneBy({ id: colony.userId }),
          ])
        : [null, null];
    const canAttack =
      viewer?.factionId != null &&
      colonyOwner?.factionId != null &&
      viewer.factionId !== colonyOwner.factionId;
    const attackReason =
      colony?.userId === userId
        ? 'Eigene Kolonie kann nicht angegriffen werden'
        : canAttack
          ? null
          : 'Kolonie ist nicht feindlich';
    const station = await this.shipRepo.findOne({
      where: { locationId: ship.locationId, kind: SpacecraftKind.STATION },
    });
    const cartography =
      location?.scope === 'SYSTEM'
        ? await this.getCartography(ship.id, userId)
        : null;
    const entryField =
      location?.scope === 'GALAXY'
        ? await this.galaxyFieldRepo.findOne({
            where: {
              layerId: location.layerId,
              cx: location.x,
              cy: location.y,
            },
            relations: ['starSystem', 'region'],
          })
        : null;
    const colonizationCandidate =
      location?.scope === 'SYSTEM' && celestialObjectId != null
        ? await this.dataSource.getRepository(CelestialObject).findOne({
            where: { id: celestialObjectId },
          })
        : null;
    const abandonedColony = colonizationCandidate?.isColonizable
      ? await this.dataSource.getRepository(Colony).findOne({
          where: {
            celestialObjectId: colonizationCandidate.id,
            isAbandoned: true,
          },
        })
      : null;
    const colonizationTarget = colony ? null : colonizationCandidate;
    const fieldExplored = entryField
      ? (
          await this.explorationService.getExploredFields(
            userId,
            entryField.layerId,
          )
        ).some(
          (field) => field.cx === entryField.cx && field.cy === entryField.cy,
        )
      : false;
    const anomalies = (await this.anomalyQuery?.findAtLocation(ship.locationId)) ?? [];
    const proximity = await this.getFieldProximityHints(ship, location, anomalies.length > 0);
    const territoryOwner =
      entryField && this.fieldDetails
        ? await this.fieldDetails.territoryOwnerAt(entryField.layerId, entryField.cx, entryField.cy)
        : null;
    const wormholePassages =
      location?.scope === 'GALAXY' && this.wormholeService
        ? await this.wormholeService.findPassageOptionsAt(
            location.layerId,
            location.x,
            location.y,
          )
        : [];
    return {
      coordinates: { x: location?.x ?? 0, y: location?.y ?? 0 },
      wormholePassages,
      region:
        fieldExplored && entryField?.region
          ? {
              id: entryField.region.id,
              name: entryField.region.name,
              description: entryField.region.description,
            }
          : null,
      adminRegion:
        fieldExplored && entryField?.adminRegionKey
          ? {
              key: entryField.adminRegionKey,
              name: adminRegionName(entryField.adminRegionKey),
            }
          : null,
      starSystem:
        location?.scope === 'SYSTEM'
          ? {
              id: location.systemId,
              name:
                ship.location?.systemField?.starSystem?.name ??
                `System ${location.systemId}`,
              canLeave: leaveReason == null,
              leaveReason,
            }
          : null,
      buoys: (
        await this.buoyRepo.find({ where: { locationId: ship.locationId }, relations: { user: true }, order: { createdAt: 'ASC' } })
      ).map(toBuoyDto),
      anomalies,
      colony: colony
        ? {
            id: colony.id,
            name: colony.name,
            planetName: colony.celestialObject?.name ?? colony.name,
            classId: colony.celestialObject?.classId ?? null,
            isOwn: colony.userId === userId,
            owner: colony.user ? { id: colony.user.id, name: colony.user.username } : null,
            canLand,
            canSurfaceScan,
            canAttack,
            attackReason,
          }
        : null,
      runtimeSystems: systems,
      orbitOrder: (await this.orbitOrderView?.view?.(ship.id, userId)) ?? null,
      construction: {
        canBuild:
          station == null &&
          canShipBuildConstruction(
            ship,
            await this.cargoRepo.findBy({ spacecraftId: ship.id }),
          ),
      },
      information: {
        canSectorScan: systems.SHORT_RANGE_SENSORS?.active === true,
        cartographyKnown:
          cartography?.status === 'DONE' &&
          cartography.completionOutcome !== 'INVALIDATED',
        ...proximity,
        territory: territoryOwner
          ? { ...territoryOwner, administrated: entryField?.adminRegionKey != null }
          : null,
        entrySystem: entryField?.starSystem
          ? {
              id: entryField.starSystem.id,
              name: entryField.starSystem.name,
              x: entryField.cx,
              y: entryField.cy,
              systemTypeId: entryField.starSystem?.systemTypeId ?? null,
            }
          : null,
        colonizationTarget: colonizationTarget
          ? {
              celestialObjectId: colonizationTarget.id,
              name: colonizationTarget.name,
              classId: colonizationTarget.classId,
              className:
                getStuCelestialClass(colonizationTarget.classId)?.name ??
                SWU_PLANET_CLASS_NAME[colonizationTarget.classId ?? -1] ??
                null,
              isColonizable: colonizationTarget.isColonizable,
              isAbandoned: abandonedColony != null,
            }
          : null,
      },
    };
  }

  /** STU `control_mid.twig` "Anomalie in der Nähe"; needs running long range sensors. */
  private async getFieldProximityHints(
    ship: Spacecraft,
    location: ReturnType<typeof resolveSpacecraftLocation>,
    anomaliesHere: boolean,
  ) {
    const sensorRange = await this.getSensorRange(ship);
    const nearbyAnomalyDistance =
      sensorRange > 0 && !anomaliesHere && location?.scope === 'GALAXY' && this.anomalyQuery
        ? await this.anomalyQuery.closestDistance(location.layerId, location.x, location.y, sensorRange)
        : null;
    return { sensorRange, nearbyAnomalyDistance };
  }

  private getSystemExitUnavailableReason(
    ship: Spacecraft,
    systems: ReturnType<SpacecraftRuntimeStateService['initialize']>,
  ): string | null {
    if (ship.status !== SpacecraftStatus.IDLE)
      return 'Schiff ist nicht flugbereit';
    const drive = systems.WARPDRIVE;
    if (!drive) return 'Kein Hyperantrieb installiert';
    if (drive.integrity <= 0) return 'Hyperantrieb zerstört';
    if (isCoolingDown(drive)) return 'Hyperantrieb kühlt noch ab';
    return null;
  }

  async interceptNearbyTarget(
    shipId: number,
    userId: number,
    targetId: number,
  ) {
    const interceptor = await this.findOne(shipId, userId);
    return this.hyperdriveDisruptionService.intercept(interceptor, targetId);
  }

  async getNearby(shipId: number, userId: number) {
    const ship = await this.findOne(shipId, userId);
    const location = resolveSpacecraftLocation(ship);
    if (!location) throw new NotFoundException('Aktuelles Feld nicht gefunden');
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const nbs = systems.SHORT_RANGE_SENSORS;
    if (!nbs?.active || nbs.integrity <= 0)
      throw new BadRequestException('Nahbereichssensoren sind nicht aktiv');
    const hyperdriveActive = systems.WARPDRIVE?.active === true;
    const shipQuery = this.shipRepo
      .createQueryBuilder('target')
      .leftJoinAndSelect('target.user', 'user')
      .leftJoinAndSelect('target.shipClass', 'targetShipClass')
      .leftJoinAndSelect('target.fleet', 'fleet')
      .leftJoinAndSelect('target.modules', 'targetModules')
      .leftJoinAndSelect('target.location', 'targetLocation')
      .leftJoinAndSelect('targetLocation.galaxyField', 'targetGalaxyField')
      .leftJoinAndSelect('targetLocation.systemField', 'targetSystemField')
      .where('target.status = :status', { status: SpacecraftStatus.IDLE })
      .andWhere('target.carriedById IS NULL');
    const wreckQuery = this.dataSource
      .getRepository(SpacecraftWreck)
      .createQueryBuilder('wreck');
    if (ship.locationId != null) {
      shipQuery.andWhere('target.locationId = :locationId', {
        locationId: ship.locationId,
      });
      wreckQuery.where('wreck.locationId = :locationId', {
        locationId: ship.locationId,
      });
    } else if (location.scope === 'SYSTEM') {
      shipQuery
        .andWhere('targetSystemField.starSystemId = :systemId', {
          systemId: location.systemId,
        })
        .andWhere('targetSystemField.sx = :x AND targetSystemField.sy = :y', {
          x: location.x,
          y: location.y,
        });
      wreckQuery
        .leftJoin('wreck.location', 'wreckLocation')
        .leftJoin('wreckLocation.systemField', 'wreckSystemField')
        .where('wreckSystemField.starSystemId = :systemId', {
          systemId: location.systemId,
        })
        .andWhere('wreckSystemField.sx = :x AND wreckSystemField.sy = :y', {
          x: location.x,
          y: location.y,
        });
    } else {
      shipQuery
        .andWhere('targetGalaxyField.layerId = :layerId', {
          layerId: location.layerId,
        })
        .andWhere('targetGalaxyField.cx = :x AND targetGalaxyField.cy = :y', {
          x: location.x,
          y: location.y,
        });
      wreckQuery
        .leftJoin('wreck.location', 'wreckLocation')
        .leftJoin('wreckLocation.galaxyField', 'wreckGalaxyField')
        .where('wreckGalaxyField.layerId = :layerId', {
          layerId: location.layerId,
        })
        .andWhere('wreckGalaxyField.cx = :x AND wreckGalaxyField.cy = :y', {
          x: location.x,
          y: location.y,
        });
    }
    // Private Trümmerfelder (Hutten-Aufträge) sieht nur ihr Besitzer.
    wreckQuery.andWhere(
      '(wreck.ownerUserId IS NULL OR wreck.ownerUserId = :viewerId)',
      { viewerId: userId },
    );
    const [ships, wrecks, takeovers] = await Promise.all([
      shipQuery.getMany(),
      wreckQuery.getMany(),
      this.dataSource.getRepository(SpacecraftTakeover).find({
        where: [{ attackerId: ship.id }, { targetId: ship.id }],
      }),
    ]);
    const visibleShips = ships.filter(target => !isRpgHidden(target));
    const listed = visibleShips.filter(
      (target) =>
        target.id !== ship.id &&
        (!isHiddenFromViewer(target, userId) ||
          canDetectCloakedTarget(ship, target)),
    );
    const listedIds = listed.map((target) => target.id);
    const fleetIds = [
      ...new Set(listed.flatMap((target) => target.fleetId ?? [])),
    ];
    const [logEntries, orbitAssignments] = await Promise.all([
      listedIds.length
        ? this.dataSource.getRepository(ShipLogEntry).find({
            select: { spacecraftId: true },
            where: { spacecraftId: In(listedIds), isPrivate: false },
          })
        : [],
      fleetIds.length
        ? this.dataSource
            .getRepository(ColonyOrbitAssignment)
            .find({ where: { fleetId: In(fleetIds) } })
        : [],
    ]);
    // STU hasVisibleLogbook: non-private entries.
    const shipsWithLogBook = new Set(
      logEntries.map((entry) => entry.spacecraftId),
    );
    // STU CLOAK_NBS: tachyon scanner on, no running scan, a foreign visible-scene cloak on the field.
    const cloakedShipsHint =
      systems.TACHYON_SCANNER?.active === true &&
      tachyonScanExpiresAt(ship) === null &&
      visibleShips.some(
        (target) => target.userId !== ship.userId && isCloaked(target),
      );
    const fleetOf = (fleetId: number) =>
      listed.find((target) => target.fleetId === fleetId)?.fleet;
    // STU FleetNfsIterator order: sort DESC, id DESC.
    const fleets = fleetIds
      .sort(
        (a, b) => (fleetOf(b)?.sort ?? 0) - (fleetOf(a)?.sort ?? 0) || b - a,
      )
      .map((fleetId) => {
        const members = listed.filter((target) => target.fleetId === fleetId);
        const fleet = fleetOf(fleetId);
        const lead =
          members.find((target) => target.id === fleet?.leaderId) ??
          members[0];
        const mode = orbitAssignments.find(
          (entry) => entry.fleetId === fleetId,
        )?.mode;
        return {
          id: fleetId,
          name: fleet?.name ?? '',
          leadShipId: lead.id,
          username: lead.user ? lead.user.displayName || lead.user.username : null,
          isOwn: lead.userId === ship.userId,
          visibleShips: members.length,
          defending: mode === ColonyOrbitAssignmentMode.DEFEND,
          blocking: mode === ColonyOrbitAssignmentMode.BLOCKADE,
          canJoin:
            lead.userId === ship.userId &&
            ship.kind === 'SHIP' &&
            ship.fleetId == null,
          canDockFleet:
            lead.userId === ship.userId && ship.kind === 'STATION',
        };
      });
    const dockableStationIds =
      await this.dockingPrivilegeService.allowedStationIds(
        ship,
        visibleShips.filter((target) => target.kind === 'STATION'),
      );
    return {
      actionsAvailable: !hyperdriveActive,
      tachyonScanExpiresAt: tachyonScanExpiresAt(ship),
      hyperdriveActive,
      cloakedShipsHint,
      fleets,
      ships: listed
        .map((target) => {
          const targetSystems =
            this.spacecraftRuntimeStateService.initialize(target);
          const targetHyperdriveActive =
            targetSystems.WARPDRIVE?.active === true;
          const targetOnVacation =
            target.user != null && isVacationEffective(target.user);
          const interactionContext = buildNearbyInteractionContext(
            ship,
            systems,
            target,
            targetSystems,
            targetOnVacation,
            canDetectCloakedTarget(ship, target),
          );
          const interactionDecision = (interaction: NearbyInteraction) =>
            isHiddenFromViewer(target, userId) && interaction !== 'ATTACK'
              ? { allowed: false, reason: 'Das Ziel ist nicht erreichbar' }
              : decideNearbyInteraction(interaction, interactionContext);
          const attackDecision = interactionDecision('ATTACK');
          return {
            id: target.id,
            name: target.name,
            shipClassId: target.shipClassId,
            shipClassKey: target.shipClass?.key ?? null,
            username: target.user ? target.user.displayName || target.user.username : null,
            hull: target.hull,
            hullMax: target.hullMax,
            shields: target.shields,
            cloaked: targetSystems.CLOAK?.active === true,
            shieldsActive: targetSystems.SHIELDS?.active === true,
            hyperdriveActive: targetHyperdriveActive,
            isOwn: target.userId === ship.userId,
            fleetId: target.fleetId,
            isFleetLeader:
              target.fleetId != null && target.fleet?.leaderId === target.id,
            inHyperspace:
              resolveSpacecraftLocation(target)?.scope === 'GALAXY' &&
              target.status === SpacecraftStatus.IDLE &&
              targetHyperdriveActive,
            kind: target.kind,
            hasLogBook: shipsWithLogBook.has(target.id),
            rpgActive: target.rpgPlotId != null,
            tractored: ships.some(
              (candidate) => candidate.tractoredShipId === target.id,
            ),
            takeover: (() => {
              const takeover = takeovers.find(
                (entry) => entry.attackerId === target.id || entry.targetId === target.id,
              );
              return takeover
                ? { attackerId: takeover.attackerId, targetId: takeover.targetId, ticksRemaining: takeover.ticksRemaining, totalTicks: 10, prestigeCost: takeover.prestigeCost, completed: false }
                : null;
            })(),
            actions: {
              dock:
                target.kind === 'STATION' &&
                dockableStationIds.has(target.id) &&
                ship.kind === 'SHIP' &&
                ship.dockedAtId == null &&
                interactionDecision('DOCK').allowed,
              attack:
                attackDecision.allowed && systems.WEAPONS?.active === true,
              attackReason:
                targetOnVacation &&
                !attackDecision.allowed &&
                systems.WEAPONS?.active === true
                  ? attackDecision.reason
                  : null,
              scan: interactionDecision('SCAN').allowed,
              intercept:
                interactionDecision('INTERCEPT').allowed &&
                location.scope === 'GALAXY' &&
                resolveSpacecraftLocation(target)?.scope === 'GALAXY' &&
                targetHyperdriveActive &&
                ship.status === SpacecraftStatus.IDLE &&
                (systems.WARPDRIVE?.integrity ?? 0) > 0,
              // Pods belong to the placeholder "Niemand": nobody to contact or trade with.
              contact:
                !isEscapePod(target) &&
                target.userId !== ship.userId &&
                interactionDecision('CONTACT').allowed,
              transfer: !isEscapePod(target) && (interactionDecision('TRANSFER').allowed || (hasStationUplink(target) && !targetOnVacation && !hyperdriveActive && !targetHyperdriveActive && systems.CLOAK?.active !== true && targetSystems.CLOAK?.active !== true && systems.SHIELDS?.active !== true && targetSystems.SHIELDS?.active !== true)),
              energyTransfer: !isEscapePod(target) && interactionDecision('TRANSFER').allowed,
              // STU shows the icon by the target only (`isTractorBeamPossible`)
              // plus "not already tractoring"; activation reports the rest.
              tractor:
                target.kind === 'SHIP' &&
                targetSystems.CLOAK?.active !== true &&
                targetSystems.SHIELDS?.active !== true &&
                !targetHyperdriveActive &&
                // STU isTractorBeamPossible only looks at the target; a missing beam fails on use.
                ship.tractoredShipId == null,
              takeover:
                target.kind === 'SHIP' &&
                target.userId !== ship.userId &&
                target.user?.isNpc !== true &&
                !targetOnVacation &&
                ship.crew >= Math.max(1, ship.crewRequired) &&
                target.crew === 0 &&
                !takeovers.some((entry) =>
                  [entry.attackerId, entry.targetId].includes(target.id),
                ),
              boarding:
                target.kind === 'SHIP' &&
                target.userId !== ship.userId &&
                target.user?.isNpc !== true &&
                !targetOnVacation &&
                ship.crew > 0 &&
                target.crew > 0 &&
                ship.modules.some(
                  (module) =>
                    module.moduleType === 'Truppenquartiere' &&
                    module.integrity > 0 &&
                    module.isActive,
                ) &&
                interactionDecision('BOARDING').allowed,
              salvagePods: isEscapePod(target) && target.crew > 0,
            },
          };
        }),
      wrecks: wrecks.map((wreck) => ({
        id: wreck.id,
        hull: wreck.hull,
        cargo: wreck.cargo.map((item) => this.withWreckItemName(item)),
        // Das Bergen-Fenster liest auch die Module (SpacecraftNearbyDto.wrecks).
        modules: wreck.modules.map((item) => this.withWreckItemName(item)),
      })),
    };
  }

  private withWreckItemName(item: { commodityId: number; amount: number }) {
    return {
      ...item,
      name: this.gameData.getCommodity(item.commodityId)?.name ?? null,
    };
  }

  async getLocalMap(shipId: number, userId: number) {
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: [
        'modules',
        'location',
        'location.galaxyField',
        'location.systemField',
        'location.systemField.starSystem',
      ],
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    const location = resolveSpacecraftLocation(ship);
    if (!location) throw new NotFoundException('Aktuelles Feld nicht gefunden');
    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const lss = systems.LONG_RANGE_SENSORS;
    if (!lss?.active)
      throw new BadRequestException('Langstreckensensoren sind nicht aktiv');
    if (lss.integrity <= 0)
      throw new BadRequestException('Langstreckensensoren sind zerstört');
    const sensorRange = await this.getSensorRange(ship);
    const scanExpiresAt = tachyonScanExpiresAt(ship);

    if (location.scope === 'SYSTEM') {
      const shipX = location.x;
      const shipY = location.y;
      const starSystem = ship.location.systemField?.starSystem;

      const bounds = {
        minX: Math.max(1, shipX - sensorRange),
        maxX: Math.min(starSystem?.maxX ?? shipX, shipX + sensorRange),
        minY: Math.max(1, shipY - sensorRange),
        maxY: Math.min(starSystem?.maxY ?? shipY, shipY + sensorRange),
      };
      const [fields, allNearbyShips, starObjects, wrecks, shieldedObjectIds] =
        await Promise.all([
          this.systemFieldRepo
            .createQueryBuilder('sf')
            .leftJoinAndSelect('sf.fieldType', 'ft')
            .leftJoinAndSelect('sf.celestialObject', 'co')
            .where('sf.starSystemId = :sid', { sid: location.systemId })
            .andWhere('sf.sx BETWEEN :minX AND :maxX', {
              minX: bounds.minX,
              maxX: bounds.maxX,
            })
            .andWhere('sf.sy BETWEEN :minY AND :maxY', {
              minY: bounds.minY,
              maxY: bounds.maxY,
            })
            .getMany(),
          this.shipRepo
            .createQueryBuilder('s')
            .leftJoin('s.user', 'u')
            .leftJoinAndSelect('s.location', 'sl')
            .leftJoinAndSelect('sl.systemField', 'ssf')
            .addSelect(['u.username', 'u.faction'])
            .where('ssf.starSystemId = :sid', { sid: location.systemId })
            .andWhere('s.id != :shipId', { shipId: ship.id })
            .andWhere('s.status != :destroyed', {
              destroyed: SpacecraftStatus.DESTROYED,
            })
            .andWhere('s.carriedById IS NULL')
            .andWhere('ssf.sx BETWEEN :minX AND :maxX', {
              minX: bounds.minX,
              maxX: bounds.maxX,
            })
            .andWhere('ssf.sy BETWEEN :minY AND :maxY', {
              minY: bounds.minY,
              maxY: bounds.maxY,
            })
            .getMany(),
          this.objectRepo
            .createQueryBuilder('object')
            .where('object.systemId = :systemId', {
              systemId: location.systemId,
            })
            .andWhere('object.classId IN (:...starClassIds)', {
              starClassIds: [9001, 9002],
            })
            .orderBy('object.classId', 'ASC')
            .addOrderBy('object.id', 'ASC')
            .getMany(),
          this.dataSource
            .getRepository(SpacecraftWreck)
            .createQueryBuilder('wreck')
            .leftJoinAndSelect('wreck.location', 'wl')
            .leftJoinAndSelect('wl.systemField', 'wsf')
            .where('wsf.starSystemId = :sid', { sid: location.systemId })
            .andWhere('wsf.sx BETWEEN :minX AND :maxX', bounds)
            .andWhere('wsf.sy BETWEEN :minY AND :maxY', bounds)
            .andWhere(
              '(wreck.ownerUserId IS NULL OR wreck.ownerUserId = :viewerId)',
              { viewerId: userId },
            )
            .getMany(),
          findShieldedColonyObjectIds(
            this.dataSource.getRepository(Colony),
            location.systemId,
          ),
        ]);
      const nearbyShips = allNearbyShips.filter(
        (candidate) => !isHiddenFromViewer(candidate, userId),
      );

      const viewerFaction = await this.loadViewerFaction(userId);
      const sensorView = applyLssSensorEffects({
        fields,
        observer: { x: shipX, y: shipY },
        position: (field) => ({ x: field.sx, y: field.sy }),
        signatures: this.countFieldSignatures(
          [ship, ...(scanExpiresAt !== null ? allNearbyShips.filter(candidate => !isRpgHidden(candidate)) : nearbyShips)],
          (entry) => resolveSpacecraftLocation(entry)?.x ?? null,
          (entry) => resolveSpacecraftLocation(entry)?.y ?? null,
          viewerFaction,
        ),
      });
      const visiblePositions = new Set(
        sensorView.fields.flatMap((field) =>
          'redacted' in field ? [] : [`${field.sx},${field.sy}`],
        ),
      );
      const anomaliesByField =
        (await this.anomalyQuery?.findAtSystemFields(
          sensorView.fields.flatMap((field) => ('redacted' in field ? [] : [field.id])),
        )) ?? new Map<number, AnomalyViewDto[]>();

      return {
        mode: 'system' as const,
        tachyonScanExpiresAt: scanExpiresAt,
        shipX,
        shipY,
        sensorRange,
        bounds,
        warning: sensorView.warning,
        systemId: location.systemId,
        systemName: starSystem?.name ?? null,
        systemTypeId: starSystem?.systemTypeId ?? null,
        stars: starObjects
          .filter((star) => visiblePositions.has(`${star.posX},${star.posY}`))
          .map((star) => ({
            centerX: star.posX,
            centerY: star.posY,
            role: star.classId === 9002 ? 'secondary' : 'primary',
          })),
        fields: sensorView.fields.map((f) => {
          if ('redacted' in f) return { sx: f.x, sy: f.y, redacted: true as const };
          return {
            id: f.id,
            sx: f.sx,
            sy: f.sy,
            effects: f.effects,
            anomalies: anomaliesByField.get(f.id) ?? [],
            fieldType: {
              id: f.fieldType.id,
              key: f.fieldType.key,
              name: f.fieldType.name,
              effects: f.fieldType.effects,
            },
            celestialObjectId: f.celestialObjectId,
            celestialObject: f.celestialObject
              ? {
                  id: f.celestialObject.id,
                  name: f.celestialObject.name,
                  objectType: f.celestialObject.objectType,
                  classId: f.celestialObject.classId,
                  isColonizable: f.celestialObject.isColonizable,
                  shielded: shieldedObjectIds.has(f.celestialObject.id),
                  posX: f.celestialObject.posX,
                  posY: f.celestialObject.posY,
                }
              : null,
          };
        }),
        wrecks: wrecks
          .filter(
            (wreck) =>
              wreck.location?.systemField?.sx != null &&
              wreck.location.systemField.sy != null &&
              visiblePositions.has(
                `${wreck.location.systemField.sx},${wreck.location.systemField.sy}`,
              ),
          )
          .map((wreck) => ({
            id: wreck.id,
            x: wreck.location!.systemField!.sx,
            y: wreck.location!.systemField!.sy,
            hull: wreck.hull,
            cargo: wreck.cargo,
            modules: wreck.modules,
          })),
        overlays: { signatures: sensorView.signatures },
        ships: nearbyShips
          .filter((s) => {
            const position = resolveSpacecraftLocation(s);
            return position && visiblePositions.has(`${position.x},${position.y}`);
          })
          .map((s) => ({
          id: s.id,
          name: s.name,
          userId: s.userId,
          username: s.user ? s.user.displayName || s.user.username : null,
          shipClassId: s.shipClassId,
          posX: resolveSpacecraftLocation(s)?.x ?? null,
          posY: resolveSpacecraftLocation(s)?.y ?? null,
          status: s.status,
          onSameField:
            resolveSpacecraftLocation(s)?.x === shipX &&
            resolveSpacecraftLocation(s)?.y === shipY,
        })),
        canEnterSystem: false,
        canLeaveSystem:
          ship.status === SpacecraftStatus.IDLE &&
          systems.WARPDRIVE != null &&
          systems.WARPDRIVE.integrity > 0 &&
          !isCoolingDown(systems.WARPDRIVE),
        context: await this.buildLocalMapContext({
          ship,
          layerId: starSystem?.layerId ?? null,
          cx: starSystem?.cx ?? null,
          cy: starSystem?.cy ?? null,
          localX: shipX,
          localY: shipY,
          sensorRange,
          visibleFields: [],
        }),
      };
    }

    const layer = await this.layerRepo.findOneBy({ id: location.layerId });
    if (!layer)
      throw new NotFoundException('Aktuelle Galaxieebene nicht gefunden');
    const bounds = {
      minX: Math.max(1, location.x - sensorRange),
      maxX: Math.min(layer.width, location.x + sensorRange),
      minY: Math.max(1, location.y - sensorRange),
      maxY: Math.min(layer.height, location.y + sensorRange),
    };
    const [fields, allNearbyShips, wrecks] = await Promise.all([
      this.galaxyFieldRepo
        .createQueryBuilder('gf')
        .leftJoinAndSelect('gf.fieldType', 'ft')
        .leftJoinAndSelect('gf.starSystem', 'ss')
        .leftJoinAndSelect('gf.region', 'region')
        .where('gf.layerId = :lid', { lid: location.layerId })
        .andWhere('gf.cx BETWEEN :minX AND :maxX', {
          minX: bounds.minX,
          maxX: bounds.maxX,
        })
        .andWhere('gf.cy BETWEEN :minY AND :maxY', {
          minY: bounds.minY,
          maxY: bounds.maxY,
        })
        .getMany(),
      this.shipRepo
        .createQueryBuilder('s')
        .leftJoin('s.user', 'u')
        .leftJoinAndSelect('s.location', 'sl')
        .leftJoinAndSelect('sl.galaxyField', 'sgf')
        .addSelect(['u.username', 'u.faction'])
        .where('sgf.layerId = :lid', { lid: location.layerId })
        .andWhere('s.id != :shipId', { shipId: ship.id })
        .andWhere('s.status != :destroyed', {
          destroyed: SpacecraftStatus.DESTROYED,
        })
        .andWhere('s.carriedById IS NULL')
        .andWhere('sgf.cx BETWEEN :minX AND :maxX', {
          minX: bounds.minX,
          maxX: bounds.maxX,
        })
        .andWhere('sgf.cy BETWEEN :minY AND :maxY', {
          minY: bounds.minY,
          maxY: bounds.maxY,
        })
        .getMany(),
      this.dataSource
        .getRepository(SpacecraftWreck)
        .createQueryBuilder('wreck')
        .leftJoinAndSelect('wreck.location', 'wl')
        .leftJoinAndSelect('wl.galaxyField', 'wgf')
        .where('wgf.layerId = :lid', { lid: location.layerId })
        .andWhere('wgf.cx BETWEEN :minX AND :maxX', bounds)
        .andWhere('wgf.cy BETWEEN :minY AND :maxY', bounds)
        .andWhere(
          '(wreck.ownerUserId IS NULL OR wreck.ownerUserId = :viewerId)',
          { viewerId: userId },
        )
        .getMany(),
    ]);
    const flightSignatures =
      systems.SUBSPACE_SCANNER?.active === true &&
      systems.SUBSPACE_SCANNER.integrity > 0
        ? await Promise.all(
            fields.map(async (field) => ({
              x: field.cx,
              y: field.cy,
              result: await this.flightSignatureService.getVisibleAt(
                field.id,
                userId,
              ),
            })),
          )
        : [];
    const nearbyShips = allNearbyShips.filter(
      (candidate) => !isHiddenFromViewer(candidate, userId),
    );

    const onSystemField = fields.find(
      (field) =>
        field.cx === location.x &&
        field.cy === location.y &&
        field.starSystemId != null,
    );

    const viewerFaction = await this.loadViewerFaction(userId);
    const sensorView = applyLssSensorEffects({
      fields,
      observer: { x: location.x, y: location.y },
      position: (field) => ({ x: field.cx, y: field.cy }),
      signatures: this.countFieldSignatures(
        [ship, ...(scanExpiresAt !== null ? allNearbyShips.filter(candidate => !isRpgHidden(candidate)) : nearbyShips)],
        (entry) => resolveSpacecraftLocation(entry)?.x ?? null,
        (entry) => resolveSpacecraftLocation(entry)?.y ?? null,
        viewerFaction,
      ),
    });
    const visiblePositions = new Set(
      sensorView.fields.flatMap((field) =>
        'redacted' in field ? [] : [`${field.cx},${field.cy}`],
      ),
    );
    const anomaliesByField =
      (await this.anomalyQuery?.findAtGalaxyFields(
        sensorView.fields.flatMap((field) => ('redacted' in field ? [] : [field.id])),
      )) ?? new Map<number, AnomalyViewDto[]>();

    const nebulaTextures = buildNebulaTextureContext(sensorView.fields.flatMap(field => 'redacted' in field ? [] : [field]));
    return {
      mode: 'galaxy' as const,
      tachyonScanExpiresAt: scanExpiresAt,
      shipX: location.x,
      shipY: location.y,
      sensorRange,
      bountyHunterSignal:
        ship.location?.galaxyField?.layerId != null
          ? ((await this.anomalyQuery?.hunterSignal(
              ship.location.galaxyField.layerId,
              location.x,
              location.y,
              sensorRange,
            )) ?? null)
          : null,
      bounds,
      warning: sensorView.warning,
      fields: sensorView.fields.map((f) => {
        if ('redacted' in f) return { cx: f.x, cy: f.y, redacted: true as const };
        return {
          id: f.id,
          cx: f.cx,
          cy: f.cy,
          ...(nebulaTextureForField(f, nebulaTextures) ? { nebulaTexture: nebulaTextureForField(f, nebulaTextures) } : {}),
          effects: f.effects,
          anomalies: anomaliesByField.get(f.id) ?? [],
          fieldType: {
            id: f.fieldType.id,
            key: f.fieldType.key,
            name: f.fieldType.name,
            effects: f.fieldType.effects,
          },
          starSystemId: f.starSystemId,
          systemTypeId: f.starSystem?.systemTypeId ?? null,
          starSystem: f.starSystem
            ? { id: f.starSystem.id, name: f.starSystem.name }
            : null,
          regionName: f.region?.name ?? null,
          isPassable: f.isPassable,
        };
      }),
      wrecks: wrecks
        .filter(
          (wreck) =>
            wreck.location?.galaxyField != null &&
            visiblePositions.has(
              `${wreck.location.galaxyField.cx},${wreck.location.galaxyField.cy}`,
            ),
        )
        .map((wreck) => ({
          id: wreck.id,
          x: wreck.location!.galaxyField!.cx,
          y: wreck.location!.galaxyField!.cy,
          hull: wreck.hull,
          cargo: wreck.cargo,
        })),
      overlays: {
        signatures: sensorView.signatures,
        subspaceTraces: flightSignatures.flatMap(({ x, y, result }) =>
          result.signatures.map((signature) => ({
            signatureId: signature.id,
            spacecraftId: signature.spacecraftId,
            x,
            y,
            directions: [signature.fromDirection, signature.toDirection].filter(
              (direction): direction is NonNullable<typeof direction> =>
                direction != null,
            ),
            analyzed: ship.analyzedFlightSignatureId === signature.id,
          })),
        ),
      },
      ships: nearbyShips
        .filter((s) => {
          const position = resolveSpacecraftLocation(s);
          return position && visiblePositions.has(`${position.x},${position.y}`);
        })
        .map((s) => ({
        id: s.id,
        name: s.name,
        userId: s.userId,
        username: s.user ? s.user.displayName || s.user.username : null,
        shipClassId: s.shipClassId,
        posX: resolveSpacecraftLocation(s)?.x ?? null,
        posY: resolveSpacecraftLocation(s)?.y ?? null,
        status: s.status,
        onSameField:
          resolveSpacecraftLocation(s)?.x === location.x &&
          resolveSpacecraftLocation(s)?.y === location.y,
      })),
      entrySystem: onSystemField?.starSystem
        ? {
            id: onSystemField.starSystem.id,
            name: onSystemField.starSystem.name,
            x: onSystemField.cx,
            y: onSystemField.cy,
          }
        : null,
      canEnterSystem:
        Boolean(onSystemField) && ship.status === SpacecraftStatus.IDLE,
      canLeaveSystem: false,
      context: await this.buildLocalMapContext({
        ship,
        layerId: location.layerId,
        cx: location.x,
        cy: location.y,
        localX: location.x,
        localY: location.y,
        sensorRange,
        visibleFields: fields,
      }),
    };
  }

  private async loadViewerFaction(
    userId: number,
  ): Promise<{ userId: number; faction: Faction | null }> {
    const user = await this.userRepo.findOne({
      where: { id: userId },
      select: { id: true, faction: true },
    });
    return { userId, faction: user?.faction ?? null };
  }

  private signatureFaction(
    ship: Spacecraft,
    viewer: { userId: number; faction: Faction | null },
  ): LssSignatureFaction {
    // Private Schiffe (Hutten-Auftrag) zeigen eine weiße Ziffer: eine Signatur ohne bekannte Fraktion.
    if (ship.privateToUserId != null) return 'UNKNOWN';
    const faction =
      ship.userId === viewer.userId ? viewer.faction : ship.user?.faction;
    if (faction === Faction.GALACTIC_EMPIRE) return 'EMPIRE';
    if (faction === Faction.REBEL_ALLIANCE) return 'REBELS';
    if (faction === null) return 'NEUTRAL';
    return 'UNKNOWN';
  }

  private countFieldSignatures(
    ships: Spacecraft[],
    x: (ship: Spacecraft) => number | null,
    y: (ship: Spacecraft) => number | null,
    viewer: { userId: number; faction: Faction | null },
  ): Array<{
    x: number;
    y: number;
    visibleCount: number;
    groups: LssSignatureGroup[];
  }> {
    const counts = new Map<
      string,
      {
        x: number;
        y: number;
        visibleCount: number;
        groups: LssSignatureGroup[];
      }
    >();
    for (const ship of ships) {
      // Ships in a hangar give off no signature of their own; their carrier does.
      if (ship.status === SpacecraftStatus.DESTROYED || isRpgHidden(ship) || ship.carriedById != null) continue;
      const fieldX = x(ship);
      const fieldY = y(ship);
      if (fieldX == null || fieldY == null) continue;
      const key = `${fieldX},${fieldY}`;
      const faction = this.signatureFaction(ship, viewer);
      const current =
        counts.get(key) ??
        { x: fieldX, y: fieldY, visibleCount: 0, groups: [] };
      current.visibleCount++;
      const group = current.groups.find((g) => g.faction === faction);
      if (group) group.count++;
      else current.groups.push({ faction, count: 1 });
      counts.set(key, current);
    }
    return [...counts.values()];
  }

  private async buildLocalMapContext(input: {
    ship: Spacecraft;
    layerId: number | null;
    cx: number | null;
    cy: number | null;
    localX: number | null;
    localY: number | null;
    sensorRange: number;
    visibleFields: GalaxyField[];
  }) {
    const {
      ship,
      layerId,
      cx,
      cy,
      localX,
      localY,
      sensorRange,
      visibleFields,
    } = input;
    const layer = layerId
      ? await this.layerRepo.findOneBy({ id: layerId })
      : null;
    const currentField =
      layerId && cx != null && cy != null
        ? await this.galaxyFieldRepo.findOne({
            where: { layerId, cx, cy },
            relations: ['starSystem'],
          })
        : null;
    const sectorX =
      layer && cx != null ? Math.floor((cx - 1) / layer.sectorSize) : null;
    const sectorY =
      layer && cy != null ? Math.floor((cy - 1) / layer.sectorSize) : null;
    const nearestSystemField = visibleFields
      .filter((field) => field.starSystem)
      .sort(
        (a, b) =>
          Math.hypot(a.cx - (cx ?? a.cx), a.cy - (cy ?? a.cy)) -
          Math.hypot(b.cx - (cx ?? b.cx), b.cy - (cy ?? b.cy)),
      )[0];

    const shipLocation = resolveSpacecraftLocation(ship);
    const cartography =
      shipLocation?.scope === 'SYSTEM'
        ? await this.getCartography(ship.id, ship.userId)
        : null;

    return {
      layerId,
      sectorX,
      sectorY,
      sectorNumber:
        layer && sectorX != null && sectorY != null
          ? sectorY * Math.ceil(layer.width / layer.sectorSize) + sectorX + 1
          : null,
      coordinates: { x: localX, y: localY },
      galaxyCoordinates: { x: cx, y: cy },
      sensorRange,
      factionZone: currentField?.factionZone ?? null,
      adminRegionKey: currentField?.adminRegionKey ?? null,
      systemName:
        shipLocation?.scope === 'SYSTEM'
          ? (ship.location?.systemField?.starSystem?.name ?? null)
          : null,
      entrySystem: currentField?.starSystem
        ? {
            id: currentField.starSystem.id,
            name: currentField.starSystem.name,
            x: currentField.cx,
            y: currentField.cy,
            systemTypeId: currentField.starSystem.systemTypeId ?? null,
          }
        : null,
      nearestSystem: nearestSystemField?.starSystem
        ? {
            id: nearestSystemField.starSystem.id,
            name: nearestSystemField.starSystem.name,
            cx: nearestSystemField.starSystem.cx,
            cy: nearestSystemField.starSystem.cy,
          }
        : null,
      nearbyRouteNames: [] as string[],
      lssMode: ship.lssMode ?? SpacecraftLssMode.DISABLED,
      cartography,
    };
  }

  /**
   * STU `FinishedAstroMappingHandler` for a region: prestige and the
   * completion message commit together with the region discovery.
   */
  private async bookRegionCartography(
    manager: EntityManager,
    afterCommit: Array<() => void>,
    charted: { userId: number; mapRegionId: number },
  ): Promise<void> {
    const region = await manager.getRepository(MapRegion).findOneBy({ id: charted.mapRegionId });
    const name = region?.name ?? `#${charted.mapRegionId}`;
    await this.prestigeService.change(
      charted.userId,
      STU_PRESTIGE.CARTOGRAPHY_REGION,
      `Kartographie der Region ${name} abgeschlossen`,
      manager,
    );
    await this.messagingService.sendSystem(
      charted.userId,
      `Die Kartographie der Region ${name} wurde erfolgreich abgeschlossen.`,
      `cartography-region-completed:${charted.userId}:${charted.mapRegionId}`,
      undefined,
      undefined,
      false,
      { manager, afterCommit },
    );
  }

  private async abortCartographyFinalization(
    ship: Spacecraft,
    message: string,
  ): Promise<void> {
    const plan =
      await this.cartographyPlanService.getPlanForFinalizingSpacecraft(ship.id);
    if (!plan) return;
    await this.cartographyPlanService.resetFinishingForSpacecraft(ship.id);
    await this.messagingService.sendSystem(
      ship.userId,
      message,
      `cartography-finalization-aborted:${ship.id}`,
      undefined,
      spacecraftMessageTarget(ship),
    );
  }

  private isAstrometryLaborOperational(
    ship: Spacecraft,
    systems: ReturnType<SpacecraftRuntimeStateService['initialize']>,
  ): boolean {
    const laboratory = systems.ASTROMETRY_LAB;
    const shortRangeSensors = systems.SHORT_RANGE_SENSORS;
    const longRangeSensors = systems.LONG_RANGE_SENSORS;
    return Boolean(
      laboratory?.active &&
      laboratory.integrity > 0 &&
      shortRangeSensors?.active &&
      shortRangeSensors.integrity > 0 &&
      longRangeSensors?.active &&
      longRangeSensors.integrity > 0,
    );
  }

  async processTick(
    ship: Spacecraft,
    options: { skipRepair?: boolean } = {},
  ): Promise<void> {
    if (ship.kind === 'STATION' && await this.stationScrapping?.processTick(ship.id)) return;
    const construction = await this.stationConstructionService.processTick(
      ship.id,
    );
    if (construction.completed) {
      await this.messagingService.sendSystem(
        ship.userId,
        `${construction.station?.name ?? ship.name} wurde fertiggestellt.`,
        `station-construction-completed:${ship.id}`,
        MessageFolder.STATION,
        { kind: MessageTargetKind.SPACECRAFT, id: construction.station?.id ?? ship.id },
      );
      return;
    }
    if (construction.paused) {
      await this.messagingService.sendSystem(
        ship.userId,
        `Der Bau von ${ship.name} wurde wegen unzureichender angedockter Workbees pausiert.`,
        `station-construction-paused:${ship.id}:${ship.constructionTicksRemaining}`,
        MessageFolder.STATION,
        spacecraftMessageTarget(ship),
      );
      return;
    }
    if (ship.status === SpacecraftStatus.UNDER_CONSTRUCTION || ship.status === SpacecraftStatus.UNDER_SCRAPPING) return;
    await this.takeoverService.processTick(ship.id);
    if (ship.kind === 'STATION') {
      await this.stationRepairService.processTick(ship.id, options);
    }
    const tickLocation =
      ship.location?.systemField ?? ship.location?.galaxyField;
    if (tickLocation) {
      await this.flightConsequencePipeline.onTick(ship, tickLocation);
    }
    const [modules, shipClass] = await Promise.all([
      this.moduleRepo.find({ where: { spacecraftId: ship.id } }),
      this.shipClassService.findById(ship.shipClassId),
    ]);
    ship.modules = modules;
    if (shipClass) ship.shipClass = shipClass;
    if (hasStationUplink(ship)) await new StationUplinkService(this.dataSource).prepareTick(ship);
    // Crew needed but missing: every system is off (also repairs ships that lost their crew while flying).
    if (
      isCrewlessShip(ship, shipClass?.key) &&
      !(await this.userRepo.existsBy({ id: ship.userId, isNpc: true }))
    ) {
      const off = allSystemsOff(ship.runtimeSystems);
      if (off) ship.runtimeSystems = off;
    }
    const energyBefore = ship.energy;
    const resourceFlow = this.spacecraftResourceFlowService.recharge(
      ship,
      shipClass?.flightEnergyCost ?? 1,
    );
    const batteryReload = stationBatteryReload(
      ship,
      ship.energy - energyBefore,
    );
    ship.energy -= batteryReload;
    ship.battery += batteryReload;
    if (resourceFlow?.deactivatedSystems.length > 0) {
      const detail = `Wegen Energiemangels abgeschaltet: ${resourceFlow.deactivatedSystems.join(', ')}.`;
      await this.messagingService.sendSystem(
        ship.userId,
        `${ship.name}: ${detail}`,
        undefined,
        MessageFolder.SHIP,
        spacecraftMessageTarget(ship),
      );
      this.gameGateway.emitToUser(ship.userId, WsEventType.SPACECRAFT_EVENT, {
        shipId: ship.id,
        detail,
      });
    }

    for (const mod of modules) {
      if (mod.cooldown > 0) {
        mod.cooldown--;
        await this.moduleRepo.save(mod);
      }
    }

    const systems = this.spacecraftRuntimeStateService.initialize(ship);
    const lifeSupport = systems.LIFE_SUPPORT;
    if (
      ship.crew > 0 &&
      (!lifeSupport || !lifeSupport.active || lifeSupport.integrity <= 0)
    ) {
      const evacuated =
        await this.escapePodService.evacuateLifeSupportFailure(ship);
      if (evacuated > 0) {
        await this.messagingService.sendSystem(
          ship.userId,
          `Die Lebenserhaltung der ${ship.name} ist ausgefallen. ${evacuated} Crewmitglieder haben das Schiff in Rettungskapseln verlassen.`,
          undefined,
          undefined,
          spacecraftMessageTarget(ship),
        );
      }
    }
    const finalizingPlan =
      await this.cartographyPlanService.getPlanForFinalizingSpacecraft(ship.id);
    const target = this.cartographyTargetAt(ship);
    const atPlanTarget =
      finalizingPlan != null &&
      target != null &&
      (target.type === CartographyTargetType.SYSTEM
        ? finalizingPlan.targetType !== CartographyTargetType.REGION &&
          finalizingPlan.starSystemId === target.starSystemId
        : finalizingPlan.targetType === CartographyTargetType.REGION &&
          finalizingPlan.mapRegionId === target.mapRegionId);
    if (
      ship.status === SpacecraftStatus.DESTROYED ||
      !this.isAstrometryLaborOperational(ship, systems) ||
      !atPlanTarget
    ) {
      await this.abortCartographyFinalization(
        ship,
        'Die Kartographie-Finalisierung wurde abgebrochen, weil das Schiff die Voraussetzungen nicht mehr erfüllt.',
      );
    } else {
      const afterCommit: Array<() => void> = [];
      const finalization =
        await this.cartographyPlanService.progressFinalization(
          ship.id,
          (manager, charted) =>
            this.bookRegionCartography(manager, afterCommit, charted),
        );
      for (const notify of afterCommit) notify();
      if (finalization.completed) {
        await this.crewEnhancementService.enhanceSpacecraft(
          ship.id,
          CrewEnhancementEvent.FINISH_ASTRO_MAPPING,
        );
      }
      if (finalization.completed && finalization.mapRegionId == null) {
        await this.prestigeService.change(
          finalization.userId!,
          10,
          'Kartographie eines Sternensystems abgeschlossen',
        );
        await this.messagingService.sendSystem(
          finalization.userId!,
          'Die Systemkartographie wurde erfolgreich abgeschlossen.',
          `cartography-completed:${finalization.userId}:${finalization.starSystemId}`,
        );
        // STU `FinishedAstroMappingHandler`: a charted catalog system is a
        // new database entry and may complete its layer (tmw-D5c).
        const { userId: chartedBy, starSystemId: chartedId } = finalization;
        const charted =
          chartedId == null ? null : await this.systemRepo.findOneBy({ id: chartedId });
        if (chartedBy != null && charted?.inDatabaseCatalog) {
          await this.databaseDiscovery?.notify?.({
            userId: chartedBy,
            category: 'SYSTEMS',
            layerId: charted.layerId,
            name: charted.name,
            prestige: 10,
          });
        }
      }
    }

    await this.trackerService.processTick(ship);
    await this.shipRepo.save(ship);
    await this.resourceCollection?.processTick(ship.id);
    await this.resourceConversion?.processTick(ship.id);
  }
}
