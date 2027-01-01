import { isSwuBonusMarkerUsable } from '../starmap/generator/swu-bonus-markers';
import { hullMaterialCosts, shipyardBaseStats } from '../spacecraft/shipyard-base-stats';
import { baseReactorLoad } from '../spacecraft/ship-reactor-load';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { ColonyTimingService } from './colony-timing.service';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import {
  COLONIZER_LIMIT_MESSAGE,
  ownsOperationalColonizer,
  shipBuildSeconds,
} from '../spacecraft/shipbuilding-core.service';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import {
  Spacecraft,
  SpacecraftKind,
  SpacecraftStatus,
} from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftTorpedoService } from '../spacecraft/spacecraft-torpedo.service';
import { recoverableReactorFuel } from '../spacecraft/reactor-fuel-profile';
import { matchesColonyOrbit } from '../spacecraft/spacecraft-field';
import {
  GameDataService,
  HangarShipDef,
  ModuleDef,
} from '../game-data/game-data.service';
import { isFighterYardClass, isPlayerBuildable, moduleCount } from '../game-data/ship-class-rules';
import { User } from '../auth/user.entity';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyEconomyService } from './colony-economy.service';
import { colonyWreckRepairPlan, isWreckColonyField } from './wreck-repair';
import { ColonyOrbitService } from './colony-orbit.service';
import { ColonySocialService } from './colony-social.service';
import {
  ColonyInternalSummary,
  getColonyChangeable,
  syncLegacyColonySnapshot,
} from './colony-stats.service';
import {
  ColonyCrewTrainingQueue,
  ColonyCrewTrainingQueueStatus,
} from './entities/colony-crew-training-queue.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { AsteroidResourceDeposit } from './entities/asteroid-resource-deposit.entity';
import {
  ColonyFabricationQueue,
  ColonyFabricationQueueStatus,
  ColonyFabricationQueueType,
} from './entities/colony-fabrication-queue.entity';
import { ColonyField } from './entities/colony-field.entity';
import {
  ColonyOrbitAssignment,
  ColonyOrbitAssignmentMode,
} from './entities/colony-orbit-assignment.entity';
import {
  isVacationEffective,
  type ShipModuleSelection,
} from '@swuniverse/shared';
import { isOwnedColony } from './colony-owner.util';
import { evaluateOrbitOrderStart } from './colony-orbit-order.policy';
import { ColonyShipBuildplan } from './entities/colony-ship-buildplan.entity';
import {
  ColonyShipBuildQueue,
  ColonyShipBuildQueueMode,
  ColonyShipBuildQueueStatus,
} from './entities/colony-ship-build-queue.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { Colony } from './entities/colony.entity';
import { resolveColonyLocation } from './colony-location';
import { SYSTEM_TYPE_BY_ID } from '../starmap/starmap-system-types';
import {
  COLONY_BUILDING_ID_SETS,
  COLONY_FUNCTION_ID_SETS,
  COLONY_FUNCTION_IDS,
} from './colony.constants';
import { hangarBuildCosts } from './hangar-build-costs';
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';
import {
  calculateColonyBalance,
  calculateFieldYield,
  NO_BALANCE_MODIFIERS,
  simulateColonyTick,
  type ColonyBalanceModifiers,
} from './colony-balance';
import type { ColonyFieldYieldDto } from '@swuniverse/shared';
import { resolveBuildingEpsProc, SWU_SOLAR_BUILDING_ENERGY_FACTOR } from '@swuniverse/shared';
import { shipFitModules } from '../spacecraft/ship-commissioning';
import { landedModules, type LandedShip, newHullAsShip, newHulls } from '../spacecraft/landed-ship';
import { hangarCrewRequired, hangarFit } from '../spacecraft/small-craft-launch';
import { hangarStartLockReason } from './hangar-start-lock';
import { PERCENT_PER_LEVEL, SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import { moduleStatDeltas } from '../game-data/module-stat-deltas';
import { isHiddenFromViewer } from '../spacecraft/ship-visibility';

@Injectable()
export class ColonyProjectionService {
  private readonly legacyShipyardBuildingIds =
    COLONY_BUILDING_ID_SETS.LEGACY_SHIPYARD;
  private readonly shipyardFunctionIds = COLONY_FUNCTION_ID_SETS.SHIPYARD;
  private readonly repairStationFunctionId = COLONY_FUNCTION_IDS.REPAIR_STATION;
  private readonly warehouseFunctionId = COLONY_FUNCTION_IDS.WAREHOUSE;

  private normalizeInstalledModuleSelections(
    shipClass: ShipClassDef | undefined,
    modules: SpacecraftModule[],
  ): ShipModuleSelection[] {
    if (!shipClass) return [];
    const layout =
      this.gameData.getShipClassSlotRuleForShipClass(shipClass);
    if (!layout) return [];

    const slotsById = new Map(layout.slots.map((slot) => [slot.slotId, slot]));
    const freeSlotIdsByCategory = new Map<string, string[]>();
    for (const slot of layout.slots) {
      if (!freeSlotIdsByCategory.has(slot.moduleCategory)) {
        freeSlotIdsByCategory.set(slot.moduleCategory, []);
      }
      freeSlotIdsByCategory.get(slot.moduleCategory)!.push(slot.slotId);
    }

    const selections: ShipModuleSelection[] = [];
    for (const module of [...modules].sort((a, b) => a.id - b.id)) {
      const commodityId = this.resolveModuleCommodityId(module);
      if (commodityId == null) continue;

      let slotId = module.slotId ?? null;
      if (!slotId || !slotsById.has(slotId)) {
        const freeSlotIds = freeSlotIdsByCategory.get(module.category) ?? [];
        slotId = freeSlotIds.shift() ?? null;
      } else {
        const freeSlotIds = freeSlotIdsByCategory.get(module.category) ?? [];
        const index = freeSlotIds.indexOf(slotId);
        if (index >= 0) freeSlotIds.splice(index, 1);
      }
      if (!slotId) continue;
      selections.push({ slotId, commodityId });
    }

    return selections.sort((a, b) => {
      const orderA = slotsById.get(a.slotId)?.order ?? Number.MAX_SAFE_INTEGER;
      const orderB = slotsById.get(b.slotId)?.order ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB;
    });
  }

  private moduleSelectionNames(
    moduleSelections: ShipModuleSelection[],
  ): string[] {
    return moduleSelections.map((selection) => {
      const item = this.gameData.getFabricationItemByOutputCommodity(
        selection.commodityId,
      );
      return item?.displayName ?? `Modul #${selection.commodityId}`;
    });
  }

  private defaultModuleSummaries(hangarDef: HangarShipDef): Array<{
    commodityId: number;
    name: string;
  }> {
    return (hangarDef.defaultModuleCommodityIds ?? []).map((commodityId) => {
      const item =
        this.gameData.getFabricationItemByOutputCommodity(commodityId);
      return {
        commodityId,
        name: item?.displayName ?? `Modul #${commodityId}`,
      };
    });
  }

  /** Hull and shields of the finished ship, with the modules it starts with. */
  private hangarShipStrength(shipClass: ShipClassDef): { hull: number; shields: number } {
    const stats = new SpacecraftStatsService(this.gameData).calculateStats(
      shipClass,
      shipFitModules(hangarFit(this.gameData, shipClass), undefined),
    );
    return { hull: stats.hullMax, shields: stats.shieldsMax };
  }

  private getHangarBuildCosts(
    hangarDef: HangarShipDef,
    amount: number,
  ): Array<{ commodityId: number; amount: number }> {
    return hangarBuildCosts(hangarDef, amount);
  }

  private maxBuildableHangarAmount(
    colony: Colony,
    hangarDef: HangarShipDef,
  ): number {
    const limits = [50];
    if (hangarDef.buildEnergyCost > 0) {
      limits.push(
        Math.floor(
          (getColonyChangeable(colony).energy ?? 0) / hangarDef.buildEnergyCost,
        ),
      );
    }
    const storage = new Map(
      (colony.storage ?? []).map((row) => [row.commodityId, row.amount]),
    );
    for (const cost of this.getHangarBuildCosts(hangarDef, 1)) {
      if (cost.amount <= 0) continue;
      limits.push(
        Math.floor((storage.get(cost.commodityId) ?? 0) / cost.amount),
      );
    }
    return Math.max(0, Math.min(...limits));
  }

  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyDepositMining)
    private readonly depositMiningRepo: Repository<ColonyDepositMining>,
    @InjectRepository(ColonyStorage)
    private readonly storageRepo: Repository<ColonyStorage>,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(CargoItem)
    private readonly cargoRepo: Repository<CargoItem>,
    @InjectRepository(ColonyShipBuildQueue)
    private readonly shipBuildQueueRepo: Repository<ColonyShipBuildQueue>,
    @InjectRepository(ColonyShipBuildplan)
    private readonly shipBuildplanRepo: Repository<ColonyShipBuildplan>,
    @InjectRepository(ColonyOrbitAssignment)
    private readonly orbitAssignmentRepo: Repository<ColonyOrbitAssignment>,
    @InjectRepository(SpacecraftModule)
    private readonly spacecraftModuleRepo: Repository<SpacecraftModule>,
    @InjectRepository(ColonyFabricationQueue)
    private readonly fabricationQueueRepo: Repository<ColonyFabricationQueue>,
    @InjectRepository(ColonyCrewTrainingQueue)
    private readonly crewTrainingQueueRepo: Repository<ColonyCrewTrainingQueue>,
    @InjectRepository(ShipClassDef)
    private readonly shipClassRepo: Repository<ShipClassDef>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly gameData: GameDataService,
    private readonly unlockResolver: UnlockResolverService,
    private readonly colonyEconomyService: ColonyEconomyService,
    private readonly colonyCrewService: ColonyCrewService,
    private readonly colonyDefenseService: ColonyDefenseService,
    private readonly colonySocialService: ColonySocialService,
    private readonly colonyOrbitService: ColonyOrbitService,
    private readonly spacecraftTorpedoService: SpacecraftTorpedoService,
    private readonly modifiersLoader: ColonyBalanceModifiersLoader,
    @Optional() private readonly timing?: ColonyTimingService,
  ) {}

  /** One grouped query: own ships per hull; STU `getAmountByUserAndRump` counts every row, SWU only drops DESTROYED. */
  async countShipsByClass(userId: number): Promise<Map<number, number>> {
    const rows: Array<{ shipClassId: number; count: string }> =
      await this.shipRepo
        .createQueryBuilder('s')
        .select('s.shipClassId', 'shipClassId')
        .addSelect('COUNT(*)', 'count')
        .where('s.userId = :userId', { userId })
        .andWhere('s.status != :destroyed', {
          destroyed: SpacecraftStatus.DESTROYED,
        })
        // Admin-hidden RPG ships stay hidden from their owner's lists as well.
        .andWhere('s.rpgHidden = false')
        .groupBy('s.shipClassId')
        .getRawMany();
    return new Map(rows.map((r) => [Number(r.shipClassId), Number(r.count)]));
  }

  /**
   * Buildplan list rows: two grouped queries (ships, open queue jobs), no per-plan query.
   * shipCount hides destroyed/RPG-hidden ships like countShipsByClass; the delete lock
   * (col-A4) still counts every ship row and every queued/paused job.
   */
  async listBuildplans(
    userId: number,
    shipClassMap: Map<number, ShipClassDef>,
  ) {
    const plans = await this.shipBuildplanRepo.find({
      where: { userId },
      order: { id: 'ASC' },
    });
    if (plans.length === 0) return [];
    const planIds = plans.map((plan) => plan.id);
    const shipRows: Array<{ planId: number; total: string; visible: string }> =
      await this.shipRepo
        .createQueryBuilder('s')
        .select('s.buildPlanId', 'planId')
        .addSelect('COUNT(*)', 'total')
        .addSelect(
          'SUM(CASE WHEN s.status != :destroyed AND s.rpgHidden = false THEN 1 ELSE 0 END)',
          'visible',
        )
        .where('s.buildPlanId IN (:...planIds)', { planIds })
        .setParameter('destroyed', SpacecraftStatus.DESTROYED)
        .groupBy('s.buildPlanId')
        .getRawMany();
    const queueRows: Array<{ planId: number; count: string }> =
      await this.shipBuildQueueRepo
        .createQueryBuilder('q')
        .select('q.buildPlanId', 'planId')
        .addSelect('COUNT(*)', 'count')
        .where('q.buildPlanId IN (:...planIds)', { planIds })
        .andWhere('q.status IN (:...open)', {
          open: [
            ColonyShipBuildQueueStatus.QUEUED,
            ColonyShipBuildQueueStatus.PAUSED,
          ],
        })
        .groupBy('q.buildPlanId')
        .getRawMany();
    const ships = new Map(shipRows.map((r) => [Number(r.planId), r]));
    const queued = new Map(
      queueRows.map((r) => [Number(r.planId), Number(r.count)]),
    );
    return plans.map((plan) => {
      const hull = shipClassMap.get(plan.shipClassId);
      const row = ships.get(plan.id);
      const buildSeconds = hull ? shipBuildSeconds(hull) : null;
      return {
        id: plan.id,
        shipClassId: plan.shipClassId,
        name: plan.name,
        signature: plan.signature,
        moduleSelections: plan.moduleSelections,
        moduleCommodityIds: plan.moduleCommodityIds,
        moduleTypes: plan.moduleTypes,
        moduleNames: this.moduleSelectionNames(plan.moduleSelections ?? []),
        shipCount: Number(row?.visible ?? 0),
        buildSeconds:
          buildSeconds == null
            ? null
            : (this.timing?.scaleBuildTimeSeconds(buildSeconds) ??
              buildSeconds),
        crewRequired: hull?.crewMin ?? null,
        canDelete: Number(row?.total ?? 0) === 0 && !queued.get(plan.id),
      };
    });
  }

  /** Like buildProgressPercent: no start is stored, so total = scaled terraforming duration. */
  private terraformingProgress(field: Colony['fields'][number]) {
    const terraforming = field.terraformingId
      ? this.gameData.getTerraforming(field.terraformingId)
      : undefined;
    if (!terraforming) return {};
    const total = this.timing
      ? this.timing.scaleBuildTimeSeconds(terraforming.duration) * 1000
      : 0;
    const remaining = field.terraformingFinishesAt
      ? field.terraformingFinishesAt.getTime() - Date.now()
      : null;
    return {
      terraformingTargetTileId: terraforming.toFieldType,
      terraformingProgressPercent:
        total > 0 && remaining != null
          ? Math.min(
              100,
              Math.max(0, Math.round((1 - remaining / total) * 100)),
            )
          : null,
    };
  }

  /** Build start is not stored: total = scaled buildTime of the target building (new builds and upgrades alike). */
  private buildProgressPercent(field: Colony['fields'][number]): number | null {
    const buildTime = field.buildingId
      ? this.gameData.getBuilding(field.buildingId)?.costs?.buildTime
      : undefined;
    if (
      !field.isBuilding ||
      !field.buildFinishesAt ||
      !buildTime ||
      !this.timing
    )
      return null;
    const total = this.timing.scaleBuildTimeSeconds(buildTime) * 1000;
    const remaining = field.buildFinishesAt.getTime() - Date.now();
    return Math.min(
      100,
      Math.max(0, Math.round((1 - remaining / total) * 100)),
    );
  }

  /**
   * 'hidden' = Untergrund fuer normale Spieler unerforscht: echte Feld-
   * daten werden ausgeblendet (kein Leak von terrainTileId/Gebaeuden).
   * 'preview' = Admin sieht die echten Daten trotz fehlender Forschung
   * (Frontend rendert das per `locked` z.B. in Graustufen).
   */
  toColonySummary(
    colony: Colony,
    undergroundVisibility: 'visible' | 'hidden' | 'preview' = 'visible',
    modifiers: Pick<ColonyBalanceModifiers, 'productionBoost' | 'bugHunterBoosts'> = NO_BALANCE_MODIFIERS,
  ): Colony {
    const productionBoost = modifiers.productionBoost;
    const location = resolveColonyLocation(colony);
    return Object.assign(colony, {
      location,
      productionBoost,
      locationLabel:
        colony.celestialObject?.name || colony.starSystem?.name || 'Unknown',
      ...(colony.starSystem && {
        starSystem: Object.assign(colony.starSystem, {
          systemTypeName:
            SYSTEM_TYPE_BY_ID[colony.starSystem.systemTypeId]?.name ?? null,
        }),
      }),
      fields: (colony.fields ?? []).map((field) => {
        const locked =
          field.layer === 'UNDERGROUND' && undergroundVisibility !== 'visible';
        if (locked && undergroundVisibility === 'hidden') {
          return {
            id: field.id,
            fieldIndex: field.fieldIndex,
            fieldType: field.fieldType,
            terrainTileId: null,
            layer: field.layer,
            buildingId: null,
            isBuilding: false,
            isActive: false,
            integrity: 0,
            maxIntegrity: 0,
            buildProgress: 0,
            buildFinishesAt: null,
            terraformingId: null,
            terraformingFinishesAt: null,
            hasDome: false,
            domeFinishesAt: null,
            wreckRepaired: false,
            wreckRepairFinishesAt: null,
            locked: true,
          };
        }
        return {
          id: field.id,
          fieldIndex: field.fieldIndex,
          fieldType: field.fieldType,
          terrainTileId: field.terrainTileId ?? null,
          bonusMarker: field.bonusMarker ?? null,
          bonusMarkerActive: field.bonusMarker
            ? isSwuBonusMarkerUsable(
                field.bonusMarker,
                field.terrainTileId,
                this.gameData.getCategoriesForTerrainTile(
                  field.terrainTileId ?? '',
                ),
              )
            : null,
          layer: field.layer,
          buildingId: field.buildingId,
          isBuilding: field.isBuilding,
          isActive: field.isActive,
          integrity: field.integrity,
          maxIntegrity: field.maxIntegrity,
          buildProgress: field.buildProgress,
          buildFinishesAt: field.buildFinishesAt?.toISOString() ?? null,
          buildProgressPercent: this.buildProgressPercent(field),
          activateAfterBuild: field.activateAfterBuild,
          terraformingId: field.terraformingId,
          terraformingFinishesAt:
            field.terraformingFinishesAt?.toISOString() ?? null,
          ...this.terraformingProgress(field),
          hasDome: field.hasDome,
          domeFinishesAt: field.domeFinishesAt?.toISOString() ?? null,
          wreckRepaired: field.wreckRepaired,
          wreckRepairFinishesAt:
            field.wreckRepairFinishesAt?.toISOString() ?? null,
          wreckRepair:
            !field.wreckRepaired && isWreckColonyField(this.gameData, field)
              ? colonyWreckRepairPlan(this.gameData, colony, field)
              : null,
          yield: field.buildingId
            ? calculateFieldYield(this.gameData, colony, field, field.buildingId, modifiers)
            : null,
          ...(locked ? { locked: true, adminPreview: true } : {}),
        };
      }),
    });
  }

  async toColonyDetail(
    colony: Colony,
    userId: number,
    isAdmin = false,
  ): Promise<Colony> {
    const fields = colony.fields ?? [];
    const storage = colony.storage ?? [];
    const modifiers = await this.modifiersLoader.forUser(colony.userId);
    const summary = calculateColonyBalance(this.gameData, colony, modifiers);
    const effectiveState = summary.effectiveState;
    const changeable = getColonyChangeable(colony);
    const activeFunctionIds = effectiveState.functions.activeIds;
    const effectiveCurrentPopulation = effectiveState.population.current;
    if (colony.population !== effectiveCurrentPopulation) {
      syncLegacyColonySnapshot(colony);
      await this.colonyRepo.save(colony);
    }
    const workers = effectiveState.population.workers;
    const available = effectiveState.population.available;
    const productionDelta = new Map([
      ...summary.productionDelta,
      ...summary.depositDelta,
    ]);

    await this.colonyOrbitService.cleanupInvalidOrbitAssignments(colony);
    const orbitAssignments = await this.orbitAssignmentRepo.find({
      where: { colonyId: colony.id },
      order: { id: 'ASC' },
    });
    const orbitAssignmentByFleetId = new Map(
      orbitAssignments.map((assignment) => [assignment.fleetId, assignment]),
    );
    const colonyOwner = isOwnedColony(colony)
      ? await this.userRepo.findOne({ where: { id: colony.userId } })
      : null;
    const ownerOnVacation =
      colonyOwner != null && isVacationEffective(colonyOwner);
    const colonyLocation = resolveColonyLocation(colony);
    const orbitShips = colonyLocation
      ? (
          await this.shipRepo.find({
            where: {
              userId,
              carriedById: IsNull(),
              location: {
                systemField: { starSystemId: colonyLocation.systemId },
              },
            },
            relations: ['fleet', 'user', 'location', 'location.systemField'],
            order: { id: 'ASC' },
          })
        ).filter((ship) => matchesColonyOrbit(ship, colony))
      : [];
    // STU `OrbitShipWrappersRetriever`: uncloaked foreign ships, public data only.
    const foreignOrbitShips = colonyLocation
      ? (
          await this.shipRepo.find({
            where: {
              userId: Not(userId),
              status: Not(SpacecraftStatus.DESTROYED),
              location: {
                systemField: { starSystemId: colonyLocation.systemId },
              },
            },
            relations: ['fleet', 'user', 'location', 'location.systemField'],
            order: { id: 'ASC' },
          })
        ).filter(
          (ship) =>
            ship.userId !== userId &&
            matchesColonyOrbit(ship, colony) &&
            !isHiddenFromViewer(ship, userId),
        )
      : [];
    // The policy sees a fleet's order at any colony, exactly like the mutation.
    const orbitFleetIds = [
      ...new Set(
        orbitShips.flatMap((ship) =>
          ship.fleetId == null ? [] : [ship.fleetId],
        ),
      ),
    ];
    const fleetOrderByFleetId = new Map(
      (orbitFleetIds.length
        ? await this.orbitAssignmentRepo.find({
            where: { fleetId: In(orbitFleetIds) },
          })
        : []
      ).map((assignment) => [assignment.fleetId, assignment]),
    );
    const torpedoesByShipId = new Map(
      await Promise.all(
        orbitShips.map(
          async (ship) =>
            [
              ship.id,
              await this.spacecraftTorpedoService.getStorage(ship.id),
            ] as const,
        ),
      ),
    );
    const orbitShipModules = orbitShips.length
      ? await this.spacecraftModuleRepo.find({
          where: { spacecraftId: In(orbitShips.map((ship) => ship.id)) },
          order: { id: 'ASC' },
        })
      : [];
    const orbitShipCargo = orbitShips.length
      ? await this.cargoRepo.find({
          where: { spacecraftId: In(orbitShips.map((ship) => ship.id)) },
          order: { id: 'ASC' },
        })
      : [];
    const modulesByShipId = new Map<number, SpacecraftModule[]>();
    for (const module of orbitShipModules) {
      const modules = modulesByShipId.get(module.spacecraftId) ?? [];
      modules.push(module);
      modulesByShipId.set(module.spacecraftId, modules);
    }
    const cargoByShipId = new Map<number, CargoItem[]>();
    for (const cargoItem of orbitShipCargo) {
      const cargo = cargoByShipId.get(cargoItem.spacecraftId) ?? [];
      cargo.push(cargoItem);
      cargoByShipId.set(cargoItem.spacecraftId, cargo);
    }
    const orbitShipClassIds = [
      ...new Set(
        [...orbitShips, ...foreignOrbitShips].map((ship) => ship.shipClassId),
      ),
    ];
    const orbitShipClasses = orbitShipClassIds.length
      ? await this.shipClassRepo.findBy({ id: In(orbitShipClassIds) })
      : [];
    const orbitShipClassMap = new Map(
      orbitShipClasses.map((shipClass) => [shipClass.id, shipClass]),
    );
    const shipyardShipClasses = await this.shipClassRepo.find({
      where: { isNpc: false },
      order: { id: 'ASC' },
    });
    const shipyardShipClassMap = new Map(
      shipyardShipClasses.map((shipClass) => [shipClass.id, shipClass]),
    );
    const activeShipyardFunctionIds = this.getActiveShipyardFunctionIds(colony);
    // Disassembly accepts deactivated shipyards too (STU `ShipDisassemblyProvider`).
    const builtShipyardFunctionIds = this.getActiveShipyardFunctionIds(
      colony,
      true,
    );
    const shipyardBuilding = this.getPrimaryShipyardBuilding();
    const shipyardUnlocked = shipyardBuilding
      ? await this.unlockResolver.isBuildingUnlocked(
          userId,
          shipyardBuilding.id,
        )
      : false;
    const depositMining =
      colony.celestialObject?.objectType === 3
        ? await this.depositMiningRepo.manager
            .getRepository(AsteroidResourceDeposit)
            .find({
              where: { celestialObjectId: colony.celestialObject.id, userId },
              order: { commodityId: 'ASC' },
            })
        : await this.depositMiningRepo.find({
            where: { colonyId: colony.id, userId },
            order: { commodityId: 'ASC' },
          });
    // Vorhersage des nächsten Ticks: dieselbe Simulation ohne Zufall; fehlende Vorkommen mit Katalog-Mindestmenge.
    // Asteroiden: der Tick legt keine Zeile an, fehlend bleibt Mangel.
    const depositsLeft = new Map(
      colony.celestialObject?.objectType === 3
        ? []
        : this.gameData
            .getColonyClassDeposits(colony.colonyClassId)
            .map((deposit) => [deposit.commodityId, deposit.minAmount]),
    );
    for (const deposit of depositMining) depositsLeft.set(deposit.commodityId, deposit.amountLeft);
    const forecast = simulateColonyTick(this.gameData, colony, modifiers, {
      storage: new Map(storage.map((item) => [item.commodityId, item.amount])),
      depositsLeft,
    });
    const shipBuildQueue = await this.shipBuildQueueRepo.find({
      where: {
        colonyId: colony.id,
        status: In([
          ColonyShipBuildQueueStatus.QUEUED,
          ColonyShipBuildQueueStatus.PAUSED,
        ]),
      },
      order: { finishesAt: 'ASC' },
    });
    const buildplans = await this.listBuildplans(userId, shipyardShipClassMap);
    const hullInUse = await this.countShipsByClass(userId);
    const fabricationQueue = await this.fabricationQueueRepo.find({
      where: {
        colonyId: colony.id,
        status: ColonyFabricationQueueStatus.QUEUED,
      },
      order: { finishesAt: 'ASC' },
    });
    const crewTrainingQueue = await this.crewTrainingQueueRepo.find({
      where: {
        colonyId: colony.id,
        status: ColonyCrewTrainingQueueStatus.QUEUED,
      },
      order: { id: 'ASC' },
    });
    const [
      assignedToColony,
      accountLifeStandard,
      globalCrewLimit,
      remainingGlobal,
      trainableGlobal,
      inTraining,
      assignedTotal,
    ] = await Promise.all([
      this.colonyCrewService.getAssignedToColonyCount(colony.id),
      modifiers.lifeStandard,
      this.colonyCrewService.getGlobalCrewLimit(userId),
      this.colonyCrewService.getRemainingCount(userId),
      this.colonyCrewService.getTrainableCount(userId),
      this.colonyCrewService.getInTrainingCount(userId),
      this.colonyCrewService.getAssignedCount(userId),
    ]);
    const localCrewLimit = this.colonyCrewService.calculateLocalCrewLimit(
      colony,
      accountLifeStandard,
      summary,
    );
    const user = await this.userRepo.findOne({ where: { id: userId } });
    const userFaction = user?.faction ?? null;
    const featureAccess = this.colonyEconomyService.buildFeatureAccess(colony);
    const { fabrication, fabricationSupport } = featureAccess.functions.groups;
    // Fabrikationshalle/Technologiecenter have their own component items.
    const presentFabricationFunctionIds = [
      ...fabrication.presentFunctionIds,
      ...fabricationSupport.presentFunctionIds,
    ];
    const activeFabricationFunctionIds = [
      ...fabrication.activeFunctionIds,
      ...fabricationSupport.activeFunctionIds,
    ];
    const presentFabricationFunctionIdSet = new Set(
      presentFabricationFunctionIds,
    );
    const activeFabricationFunctionIdSet = new Set(
      activeFabricationFunctionIds,
    );
    const hangarInventory = await this.getHangarInventory(colony);
    const startableHangarShips = await this.getStartableHangarShips(
      userId,
      colony,
    );
    const colonizerLockReason = startableHangarShips.some(
      ({ shipClass }) => shipClass.isColonizer,
    )
      ? (await ownsOperationalColonizer(
          (options) => this.shipRepo.count(options),
          userId,
        ))
        ? COLONIZER_LIMIT_MESSAGE
        : null
      : null;
    const hasAirfield =
      featureAccess.functions.groups.airfield.activeFunctionIds.length > 0;
    const hasFighterShipyard =
      featureAccess.functions.groups.fighterShipyards.activeFunctionIds.length >
      0;
    const completedTechIds = new Set(
      (await this.unlockResolver.getCompletedTechIds(userId)).values(),
    );
    const hasUndergroundKnowledge = await this.unlockResolver.hasTechByName(
      userId,
      'Untergrund-Wissen',
    );
    const undergroundVisibility: 'visible' | 'hidden' | 'preview' =
      hasUndergroundKnowledge ? 'visible' : isAdmin ? 'preview' : 'hidden';
    const availableUpgradesByFieldIndex = new Map<
      number,
      Array<{
        id: number;
        fromBuildingId: number;
        toBuildingId: number;
        researchId: number | null;
        description: string;
        energyCost: number;
        costs: Array<{ commodityId: number; amount: number }>;
        downgrade: boolean;
        yield: ColonyFieldYieldDto | null;
      }>
    >();
    for (const field of fields) {
      if (!field.buildingId || field.isBuilding) {
        availableUpgradesByFieldIndex.set(field.fieldIndex, []);
        continue;
      }
      const upgrades = this.gameData
        .getBuildingUpgradesForBuilding(field.buildingId)
        .filter(
          (upgrade) =>
            upgrade.fromBuildingId === field.buildingId &&
            (this.gameData.researchRequirementMet(upgrade, completedTechIds, userFaction)),
        )
        .flatMap((upgrade) => {
          const targetBuilding = this.gameData.getBuilding(
            upgrade.toBuildingId,
          );
          if (!targetBuilding) return [];
          return [
            {
              id: upgrade.id,
              fromBuildingId: upgrade.fromBuildingId,
              toBuildingId: upgrade.toBuildingId,
              researchId: upgrade.researchId,
              description: upgrade.description,
              energyCost: upgrade.energyCost,
              costs: upgrade.costs,
              downgrade: upgrade.downgrade === true,
              yield: calculateFieldYield(this.gameData, colony, field, upgrade.toBuildingId, modifiers),
            },
          ];
        });
      availableUpgradesByFieldIndex.set(field.fieldIndex, upgrades);
    }

    const planetaryDefense = fields
      .filter(
        (field) => field.buildingId && !field.isBuilding && field.isActive,
      )
      .flatMap((field) => {
        const functions = this.gameData
          .getBuildingFunctions(field.buildingId!)
          .filter((functionId) => [26, 27, 28].includes(functionId));
        const building = this.gameData.getBuilding(field.buildingId!);
        return functions.map((functionId) => ({
          fieldIndex: field.fieldIndex,
          buildingId: field.buildingId,
          buildingName: building?.name ?? `Gebäude #${field.buildingId}`,
          functionId,
          functionName:
            effectiveState.functions.active.find((fn) => fn.id === functionId)
              ?.name ?? String(functionId),
        }));
      });

    const storageAmountByCommodity = new Map(
      storage.map((storageItem) => [
        storageItem.commodityId,
        storageItem.amount,
      ]),
    );
    const availableShipModules = this.gameData
      .getAllFabricationItems()
      .filter(
        (item) =>
          item.queueType === ColonyFabricationQueueType.MODULE &&
          !!item.moduleType &&
          !!item.shipyardType &&
          (item.faction == null || item.faction === userFaction) &&
          (this.gameData.researchRequirementMet(item, completedTechIds, userFaction)),
      )
      .map((item) => {
        const compatibleShipClassIds = shipyardShipClasses
          .filter((shipClass) =>
            this.gameData.isShipyardModuleAllowedForShipClass(item, shipClass),
          )
          .map((shipClass) => shipClass.id);
        if (compatibleShipClassIds.length === 0) return null;
        const commodity = this.gameData.getCommodity(item.outputCommodityId);
        const stats = item.shipyardModuleStats;
        return {
          commodityId: item.outputCommodityId,
          commodityName: commodity?.name ?? `Ware #${item.outputCommodityId}`,
          amount: storageAmountByCommodity.get(item.outputCommodityId) ?? 0,
          moduleType: item.moduleType!,
          moduleCategory: item.moduleCategory ?? 'UNKNOWN',
          shipyardGroup: item.shipyardGroup ?? 'CORE_SYSTEMS',
          shipyardType: item.shipyardType ?? 'SPECIAL',
          moduleLevel: item.moduleLevel ?? 1,
          moduleClass: item.moduleClass ?? 1,
          researchRequired: item.researchRequired ?? null,
          faction: item.faction ?? null,
          displayName: item.displayName,
          reactorLoad: baseReactorLoad(this.gameData, item.moduleType),
          effects: this.describeShipyardModuleEffects(item, undefined),
          statDeltas: this.moduleDeltas(
            item.moduleType,
            item.moduleLevel ?? stats?.level ?? 1,
          ),
          shipyardModuleStats: stats ?? null,
          compatibleShipClassIds,
        };
      })
      .filter(Boolean);

    const hasCompletedShipyard =
      featureAccess.tabs.shipyard?.visible ??
      fields.some((field) => this.isShipyardField(field, false));
    const hasShipyardInProgress = fields.some((field) =>
      this.isShipyardField(field, true),
    );

    return Object.assign(this.toColonySummary(colony, undergroundVisibility, modifiers), {
      fieldCount: fields.length,
      storageItemCount: storage.length,
      detailV2: {
        featureAccess,
        tickForecast: {
          deactivations: forecast.deactivations.map(({ fieldId: _fieldId, ...entry }) => entry),
          storageFull:
            forecast.storageFull === undefined
              ? null
              : {
                  commodityId: forecast.storageFull,
                  name: this.gameData.getCommodity(forecast.storageFull)?.name ?? `Ware #${forecast.storageFull}`,
                },
        },
        activeFunctions: effectiveState.functions.active,
        effectiveState,
        // Energie der Solargebaeude bei diesem Solarertrag, fuer Baumenue und Bauvorschau.
        solarEnergy: Object.fromEntries(
          Object.keys(SWU_SOLAR_BUILDING_ENERGY_FACTOR).map((id) => [
            id,
            resolveBuildingEpsProc(Number(id), this.gameData.getBuilding(Number(id))?.epsProc, colony.solarOutputTJ),
          ]),
        ),
        surface: this.buildSurfaceInfo(colony, fields),
        options: {
          name: colony.name,
          colonyMessage: changeable.colonyMessage ?? null,
          populationLimit: changeable.populationLimit ?? 0,
          immigrationEnabled: changeable.immigrationEnabled ?? true,
        },
        energy: {
          current: effectiveState.energy.current,
          max: effectiveState.energy.max,
          delta: effectiveState.energy.delta,
        },
        storage: {
          current: effectiveState.storage.current,
          max: effectiveState.storage.max,
          delta: effectiveState.storage.delta,
        },
        waste: {
          canDiscard: this.hasCompletedBuildingFunction(
            colony,
            this.warehouseFunctionId,
          ),
          requiredFunctionId: this.warehouseFunctionId,
        },
        population: {
          current: effectiveCurrentPopulation,
          max: summary.effectivePopulationMax,
          growth: summary.growth,
          workers,
          available,
          housing: summary.freeHousing,
          housingFree: summary.freeHousing,
          housingMax: summary.maxHousing,
          housingBonus: summary.housingBonus,
          populationLimit: changeable.populationLimit ?? 0,
          immigrationEnabled: changeable.immigrationEnabled ?? true,
        },
        inventory: storage
          .filter((item) => item.amount > 0)
          .map((item) => {
            const commodity = this.gameData.getCommodity(item.commodityId);
            return {
              id: item.id,
              commodityId: item.commodityId,
              name: commodity?.name ?? `Ware #${item.commodityId}`,
              nameShort: commodity?.nameShort ?? String(item.commodityId),
              amount: item.amount,
              delta: productionDelta.get(item.commodityId) ?? 0,
            };
          }),
        deposits: depositMining.map((deposit) => {
          const commodity = this.gameData.getCommodity(deposit.commodityId);
          const delta = summary.depositDelta.get(deposit.commodityId) ?? 0;
          return {
            commodityId: deposit.commodityId,
            name: commodity?.name ?? `Ware #${deposit.commodityId}`,
            nameShort: commodity?.nameShort ?? String(deposit.commodityId),
            amountLeft: deposit.amountLeft,
            delta,
            // Nachschub vor Abbau (Klasse/Zone, Kyber-Marker); bei Saldo 0 sonst unsichtbar.
            inflow: delta + (summary.depositConsumption.get(deposit.commodityId) ?? 0),
            depleted: deposit.amountLeft <= 0,
          };
        }),
        asteroidExhausted:
          colony.celestialObject?.objectType === 3 &&
          depositMining.length > 0 &&
          depositMining.every((deposit) => deposit.amountLeft <= 0),
        productionDeltas: Array.from(productionDelta.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([commodityId, amount]) => {
            const commodity = this.gameData.getCommodity(commodityId);
            return {
              commodityId,
              name: commodity?.name ?? `Ware #${commodityId}`,
              nameShort: commodity?.nameShort ?? String(commodityId),
              amount,
            };
          }),
        buildingManagement: {
          counts: {
            active: fields.filter(
              (field) =>
                field.buildingId && !field.isBuilding && field.isActive,
            ).length,
            inactive: fields.filter(
              (field) =>
                field.buildingId && !field.isBuilding && !field.isActive,
            ).length,
            damaged: fields.filter(
              (field) =>
                field.buildingId &&
                !field.isBuilding &&
                field.maxIntegrity > 0 &&
                field.integrity < field.maxIntegrity,
            ).length,
            building: fields.filter(
              (field) => field.buildingId && field.isBuilding,
            ).length,
          },
          fields: fields
            .filter((field) => field.buildingId)
            .map((field) => {
              const building = field.buildingId
                ? this.gameData.getBuilding(field.buildingId)
                : undefined;
              return {
                ...(colony.fields ?? []).find(
                  (colonyField) => colonyField.fieldIndex === field.fieldIndex,
                ),
                fieldIndex: field.fieldIndex,
                fieldType: field.fieldType,
                terrainTileId: field.terrainTileId ?? null,
                layer: field.layer,
                buildingId: field.buildingId,
                buildingName: building?.name ?? `Gebäude #${field.buildingId}`,
                isActive: field.isActive,
                isBuilding: field.isBuilding,
                integrity: field.integrity,
                maxIntegrity: field.maxIntegrity,
                buildProgress: field.buildProgress,
                buildFinishesAt: field.buildFinishesAt?.toISOString() ?? null,
                terraformingId: field.terraformingId,
                terraformingFinishesAt:
                  field.terraformingFinishesAt?.toISOString() ?? null,
                hasDome: field.hasDome,
                domeFinishesAt: field.domeFinishesAt?.toISOString() ?? null,
                availableUpgrades:
                  availableUpgradesByFieldIndex.get(field.fieldIndex) ?? [],
                epsProc: building?.epsProc ?? 0,
                bevUse: building?.bevUse ?? 0,
                bevPro: building?.bevPro ?? 0,
                production: building?.production ?? [],
                functions: (building?.functions ?? [])
                  .map(
                    (functionId) =>
                      effectiveState.functions.active.find(
                        (fn) => fn.id === functionId,
                      ) ?? this.gameData.getBuildingFunction(functionId),
                  )
                  .filter(Boolean),
              };
            }),
          usableCommodities: this.gameData
            .getAllCommodities()
            .filter((commodity) =>
              fields.some((field) => {
                const building = field.buildingId
                  ? this.gameData.getBuilding(field.buildingId)
                  : undefined;
                return building?.production?.some(
                  (entry) => entry.commodityId === commodity.id,
                );
              }),
            )
            .map((commodity) => ({ id: commodity.id, name: commodity.name })),
        },
        activeBuildJobs: fields
          .filter((field) => field.isBuilding && field.buildingId)
          .map((field) => {
            const building = this.gameData.getBuilding(field.buildingId!);
            return {
              fieldIndex: field.fieldIndex,
              buildingId: field.buildingId,
              buildingName: building?.name ?? `Gebaeude #${field.buildingId}`,
              finishesAt: field.buildFinishesAt,
              progress: field.buildProgress,
            };
          }),
        effects: this.buildEffectSummary(summary),
        // STU "Station im Orbit"; foreignOrbitShips already drops cloaked foreign stations.
        orbitStation: (() => {
          const station = [...orbitShips, ...foreignOrbitShips].find(
            (ship) => ship.kind === SpacecraftKind.STATION,
          );
          if (!station) return null;
          const shipClass = orbitShipClassMap.get(station.shipClassId);
          return {
            id: station.id,
            name: station.name,
            shipClassId: station.shipClassId,
            shipClassKey: shipClass?.key ?? null,
            shipClassName:
              shipClass?.name ?? `Schiffsklasse #${station.shipClassId}`,
            ownerId: station.userId,
            ownerName: station.user?.username ?? null,
            isOwn: station.userId === userId,
          };
        })(),
        foreignOrbitShips: foreignOrbitShips.map((ship) => {
          const shipClass = orbitShipClassMap.get(ship.shipClassId);
          return {
            id: ship.id,
            name: ship.name,
            shipClassId: ship.shipClassId,
            shipClassKey: shipClass?.key ?? null,
            shipClassName:
              shipClass?.name ?? `Schiffsklasse #${ship.shipClassId}`,
            ownerId: ship.userId,
            ownerName: ship.user?.username ?? null,
            fleetId: ship.fleetId,
            fleetName: ship.fleet?.name ?? null,
          };
        }),
        orbitShips: orbitShips.map((ship) => {
          const shipClass = orbitShipClassMap.get(ship.shipClassId);
          const canManage = this.colonyOrbitService.canManageOrbitShip(
            colony,
            ship,
          );
          const landReason = !canManage
            ? 'Schiff ist nicht im eigenen Kolonieorbit'
            : !hasAirfield
              ? 'Aktiver Raumhafen erforderlich'
              : !shipClass || !this.getHangarDefForShipClass(shipClass)
                ? 'Schiff kann nicht im Hangar landen'
                : null;
          const modules = modulesByShipId.get(ship.id) ?? [];
          const crewRequired = Math.max(0, ship.crewRequired ?? 0);
          const cargo = cargoByShipId.get(ship.id) ?? [];
          const normalizedModuleSelections =
            this.normalizeInstalledModuleSelections(shipClass, modules);
          const hasMatchingRepairShipyard =
            !!shipClass &&
            (() => {
              try {
                this.assertShipyardCompatibility(
                  shipClass,
                  activeShipyardFunctionIds,
                );
                return true;
              } catch {
                return false;
              }
            })();
          const canRepair =
            canManage &&
            hasMatchingRepairShipyard &&
            this.isShipRepairNeeded(ship, modules);
          const canRetrofit =
            canManage &&
            !!shipClass &&
            !this.gameData.isMassProduced?.(shipClass) &&
            (() => {
              try {
                this.assertShipyardCompatibility(
                  shipClass,
                  activeShipyardFunctionIds,
                );
                return true;
              } catch {
                return false;
              }
            })();
          const shuttleCapacity =
            shipClass && 'shuttleSlots' in shipClass
              ? Number(
                  (shipClass as ShipClassDef & { shuttleSlots?: number })
                    .shuttleSlots ?? 0,
                )
              : 0;
          const shuttleModelAvailable = shuttleCapacity > 0;
          const orbitAssignment = ship.fleetId
            ? orbitAssignmentByFleetId.get(ship.fleetId)
            : undefined;
          const otherOrders = orbitAssignments.filter(
            (assignment) => assignment.fleetId !== ship.fleetId,
          );
          const orbitOrderContext = {
            colonyId: colony.id,
            shipDestroyed: ship.status === SpacecraftStatus.DESTROYED,
            inColonyOrbit: true,
            isFleetLeader:
              ship.fleetId != null && ship.fleet?.leaderId === ship.id,
            shipIdle: ship.status === SpacecraftStatus.IDLE,
            colonyOccupied: isOwnedColony(colony),
            fleetOrder:
              (ship.fleetId != null
                ? fleetOrderByFleetId.get(ship.fleetId)
                : null) ?? null,
            colonyDefended: otherOrders.some(
              (assignment) =>
                assignment.mode === ColonyOrbitAssignmentMode.DEFEND,
            ),
            colonyBlockaded: otherOrders.some(
              (assignment) =>
                assignment.mode === ColonyOrbitAssignmentMode.BLOCKADE,
            ),
            ownerOnVacation,
            activeOrbitalDefense: planetaryDefense.length > 0,
          };
          const defendDecision = evaluateOrbitOrderStart(
            ColonyOrbitAssignmentMode.DEFEND,
            orbitOrderContext,
          );
          const blockDecision = evaluateOrbitOrderStart(
            ColonyOrbitAssignmentMode.BLOCKADE,
            orbitOrderContext,
          );
          const canDefend = defendDecision.allowed;
          const canBlock = blockDecision.allowed;
          const shuttleStored = cargo
            .filter(
              (item: CargoItem) =>
                this.gameData.getCommodity(item.commodityId)?.isShuttle,
            )
            .reduce((sum: number, item: CargoItem) => sum + item.amount, 0);
          return {
            id: ship.id,
            name: ship.name,
            shipClassId: ship.shipClassId,
            shipClassKey: shipClass?.key ?? null,
            shipClassName:
              shipClass?.name ?? `Schiffsklasse #${ship.shipClassId}`,
            shipCategory: shipClass?.category ?? null,
            shipRole: shipClass?.role ?? null,
            hull: ship.hull,
            hullMax: ship.hullMax,
            shields: ship.shields,
            shieldsMax: ship.shieldsMax,
            energy: ship.energy,
            energyMax: ship.energyMax,
            warpdrive: ship.warpdrive,
            warpdriveMax: ship.warpdriveMax,
            crew: ship.crew,
            crewRequired,
            crewMax: ship.crewMax,
            hasEnoughCrew: crewRequired <= 0 || ship.crew >= crewRequired,
            canLand: landReason == null,
            landReason,
            disassemblyReturns: {
              reactorFuel: recoverableReactorFuel(ship.reactorFuel, modules),
              torpedoes: (torpedoesByShipId.get(ship.id) ?? [])
                .filter((item) => item.amount > 0)
                .map((item) => ({
                  commodityId: item.commodityId,
                  amount: item.amount,
                })),
              // Destroyed with the ship (STU `SpacecraftRemover`).
              lostCargo: cargo
                .filter((item: CargoItem) => item.amount > 0)
                .map((item: CargoItem) => ({
                  commodityId: item.commodityId,
                  amount: item.amount,
                })),
            },
            canDisassemble:
              canManage &&
              getColonyChangeable(colony).energy >= 20 &&
              !!shipClass &&
              (() => {
                try {
                  this.assertShipyardCompatibility(
                    shipClass,
                    builtShipyardFunctionIds,
                  );
                  return true;
                } catch {
                  return false;
                }
              })(),
            canRepair,
            canRetrofit,
            canManage,
            canDefend,
            canBlock,
            orbitAssignment: orbitAssignment
              ? {
                  id: orbitAssignment.id,
                  mode: orbitAssignment.mode,
                  fleetId: orbitAssignment.fleetId,
                }
              : null,
            canManageShuttle: shuttleModelAvailable,
            shuttleCapacity,
            shuttleStored,
            orbitGroup: ship.fleetId != null ? 'FLEET' : 'SINGLE',
            orbitGroupLabel:
              ship.fleetId != null
                ? (ship.fleet?.name ?? `Flotte #${ship.fleetId}`)
                : 'Einzelschiff',
            fleetId: ship.fleetId,
            actionBlockers: {
              defend: defendDecision.reason,
              block: blockDecision.reason,
              shuttleManagement: shuttleModelAvailable
                ? null
                : 'Dieses Schiff hat keine Shuttle-Kapazität.',
              station:
                'No station entity is linked to colony orbit in SWU yet.',
            },
            station: null,
            modules: modules.map((module) => {
              const fallbackSelection = normalizedModuleSelections.find(
                (selection) =>
                  selection.commodityId ===
                  this.resolveModuleCommodityId(module),
              );
              return {
                id: module.id,
                moduleType: module.moduleType,
                category: module.category,
                level: module.level,
                integrity: module.integrity,
                isActive: module.isActive,
                commodityId: this.resolveModuleCommodityId(module),
                slotId: module.slotId ?? fallbackSelection?.slotId ?? null,
              };
            }),
            cargoMax: ship.cargoMax,
            status: ship.status,
          };
        }),
        research: {
          pointsPerTick: summary.researchPoints,
        },
        planetaryDefense,
        defense: {
          shields: {
            current: changeable.shields ?? 0,
            max: this.getMaxShields(colony),
            frequency: changeable.shieldFrequency,
          },
          activeFunctionIds,
          energyPhalanx:
            this.colonyDefenseService.hasEnergyPhalanx(activeFunctionIds),
          particlePhalanx:
            this.colonyDefenseService.hasParticlePhalanx(activeFunctionIds),
          antiParticle:
            this.colonyDefenseService.hasAntiParticle(activeFunctionIds),
          torpedoTypeId: changeable.torpedoTypeId,
          selectedTorpedoType: changeable.torpedoTypeId
            ? this.gameData.getTorpedoType(changeable.torpedoTypeId)
            : null,
          availableTorpedoTypes: this.gameData
            .getAllTorpedoTypes()
            .filter(
              (torpedo) =>
                this.gameData.researchRequirementMet(torpedo, completedTechIds, userFaction),
            )
            .map((torpedo) => {
              const inventoryItem = storage.find(
                (item) => item.commodityId === torpedo.commodityId,
              );
              return { ...torpedo, amount: inventoryItem?.amount ?? 0 };
            }),
        },
        shields: {
          current: changeable.shields ?? 0,
          max: this.getMaxShields(colony),
          frequency: changeable.shieldFrequency,
        },
        shipBuildQueue: shipBuildQueue.map((job) => {
          const mode = job.mode ?? ColonyShipBuildQueueMode.BUILD;
          const shipClass = shipyardShipClassMap.get(job.shipClassId);
          const hasMatchingRepairShipyard =
            mode !== ColonyShipBuildQueueMode.REPAIR ||
            (!!shipClass &&
              (() => {
                try {
                  this.assertShipyardCompatibility(
                    shipClass,
                    activeShipyardFunctionIds,
                  );
                  return true;
                } catch {
                  return false;
                }
              })());
          const canReactivate =
            mode === ColonyShipBuildQueueMode.REPAIR &&
            job.status === ColonyShipBuildQueueStatus.PAUSED &&
            !changeable.isBlockaded &&
            hasMatchingRepairShipyard &&
            this.getActiveRepairSlotCount(colony) > 0;
          const reactivationBlockedReason =
            mode !== ColonyShipBuildQueueMode.REPAIR
              ? 'Nur Reparaturjobs können reaktiviert werden.'
              : job.status !== ColonyShipBuildQueueStatus.PAUSED
                ? 'Nur pausierte Reparaturjobs können reaktiviert werden.'
                : changeable.isBlockaded
                  ? 'Reparaturen sind während einer Blockade gesperrt.'
                  : !hasMatchingRepairShipyard
                    ? 'Aktive passende Werft erforderlich.'
                    : this.getActiveRepairSlotCount(colony) <= 0
                      ? 'Aktive passende Werft erforderlich.'
                      : null;
          return {
            id: job.id,
            shipClassId: job.shipClassId,
            spacecraftId: job.spacecraftId,
            buildingFunctionId: job.buildingFunctionId ?? null,
            mode,
            name: job.name,
            canReactivate,
            reactivationBlockedReason,
            buildPlanName: job.buildPlanName,
            buildPlanId: job.buildPlanId,
            buildPlanSignature: job.buildPlanSignature,
            moduleSelections: job.moduleSelections,
            moduleTypes: job.moduleTypes,
            moduleCommodityIds: job.moduleCommodityIds,
            repairSnapshot: job.repairSnapshot,
            retrofitSnapshot: job.retrofitSnapshot,
            moduleNames: this.moduleSelectionNames(job.moduleSelections ?? []),
            finishesAt: job.finishesAt,
            stoppedAt: job.stoppedAt,
            status: job.status,
          };
        }),
        shipyardQueue: shipBuildQueue.map((job) => {
          const mode = job.mode ?? ColonyShipBuildQueueMode.BUILD;
          const shipClass = shipyardShipClassMap.get(job.shipClassId);
          const hasMatchingRepairShipyard =
            mode !== ColonyShipBuildQueueMode.REPAIR ||
            (!!shipClass &&
              (() => {
                try {
                  this.assertShipyardCompatibility(
                    shipClass,
                    activeShipyardFunctionIds,
                  );
                  return true;
                } catch {
                  return false;
                }
              })());
          const canReactivate =
            mode === ColonyShipBuildQueueMode.REPAIR &&
            job.status === ColonyShipBuildQueueStatus.PAUSED &&
            !changeable.isBlockaded &&
            hasMatchingRepairShipyard &&
            this.getActiveRepairSlotCount(colony) > 0;
          const reactivationBlockedReason =
            mode !== ColonyShipBuildQueueMode.REPAIR
              ? 'Nur Reparaturjobs können reaktiviert werden.'
              : job.status !== ColonyShipBuildQueueStatus.PAUSED
                ? 'Nur pausierte Reparaturjobs können reaktiviert werden.'
                : changeable.isBlockaded
                  ? 'Reparaturen sind während einer Blockade gesperrt.'
                  : !hasMatchingRepairShipyard
                    ? 'Aktive passende Werft erforderlich.'
                    : this.getActiveRepairSlotCount(colony) <= 0
                      ? 'Aktive passende Werft erforderlich.'
                      : null;
          return {
            id: job.id,
            shipClassId: job.shipClassId,
            spacecraftId: job.spacecraftId,
            buildingFunctionId: job.buildingFunctionId ?? null,
            mode,
            name: job.name,
            canReactivate,
            reactivationBlockedReason,
            buildPlanName: job.buildPlanName,
            buildPlanId: job.buildPlanId,
            buildPlanSignature: job.buildPlanSignature,
            moduleSelections: job.moduleSelections,
            moduleCommodityIds: job.moduleCommodityIds,
            moduleTypes: job.moduleTypes,
            repairSnapshot: job.repairSnapshot,
            retrofitSnapshot: job.retrofitSnapshot,
            moduleNames: this.moduleSelectionNames(job.moduleSelections ?? []),
            finishesAt: job.finishesAt,
            stoppedAt: job.stoppedAt,
            status: job.status,
          };
        }),
        availableShipModules,
        buildplans,
        fabricationQueue: fabricationQueue.map((job) => {
          const item = this.gameData.getFabricationItem(job.itemKey);
          return {
            id: job.id,
            queueType: job.queueType,
            itemKey: job.itemKey,
            displayName: item?.displayName ?? job.itemKey,
            amount: job.amount,
            outputCommodityId: item?.outputCommodityId ?? null,
            outputAmount: item ? item.outputAmount * job.amount : 0,
            buildingFunctionId: job.buildingFunctionId,
            functionName:
              this.gameData.getBuildingFunction(job.buildingFunctionId)?.name ??
              String(job.buildingFunctionId),
            finishesAt: job.finishesAt,
            status: job.status,
          };
        }),
        fabricationCatalog: this.gameData
          .getAllFabricationItems()
          .filter(
            (item) =>
              (item.faction == null || item.faction === userFaction) &&
              (this.gameData.researchRequirementMet(item, completedTechIds, userFaction)) &&
              item.buildingFunctionIds.some((functionId) =>
                presentFabricationFunctionIdSet.has(functionId),
              ),
          )
          .map((item) => ({
            ...item,
            available: item.buildingFunctionIds.some((functionId) =>
              activeFabricationFunctionIdSet.has(functionId),
            ),
            compatibleShipClassIds: item.shipyardType
              ? shipyardShipClasses
                  .filter((shipClass) =>
                    this.gameData.isShipyardModuleAllowedForShipClass(
                      item,
                      shipClass,
                    ),
                  )
                  .map((shipClass) => shipClass.id)
              : [],
          })),
        activeFabricationFunctionIds,
        social: this.colonySocialService.buildSocialSummary(colony, summary, {
          globalCrewLimit,
          crewOnShips: Math.max(0, assignedTotal - assignedToColony),
          availableCrewOnColony: assignedToColony,
          inTraining,
          trainableRemaining: remainingGlobal,
        }, userFaction ?? undefined, accountLifeStandard),
        crew: {
          available: assignedToColony,
          assignedToColony,
          inTraining,
          localLimit: localCrewLimit,
          globalLimit: globalCrewLimit,
          remainingGlobal,
          trainableNow: this.getColonyTrainableCrewNow(
            colony,
            trainableGlobal,
            inTraining,
          ),
          trainingFacility: (() => {
            const facility =
              this.colonyEconomyService.getCrewTrainingFacility(colony);
            return {
              ...facility,
              maxConcurrent: Number.isFinite(facility.maxConcurrent)
                ? facility.maxConcurrent
                : null,
            };
          })(),
          trainingQueue: crewTrainingQueue.map((job) => ({
            id: job.id,
            amount: job.amount,
            finishesAt: job.finishesAt,
            status: job.status,
          })),
        },
        hangar: {
          hasAirfield,
          hasFighterShipyard,
          inventory: hangarInventory,
          buildable: startableHangarShips
            .filter(
              ({ shipClass, hangarDef, unlocked }) =>
                unlocked &&
                !hangarDef.salvageOnly &&
                !this.gameData.isDesignerOnlyFighter?.(shipClass) &&
                this.unlockResolver.isShipClassBuildableForFaction(
                  shipClass.key,
                  userFaction,
                ) &&
                // Fighters and shuttles belong to the Jägerwerft, the rest to the Landefeld.
                (isFighterYardClass(shipClass)
                  ? hasFighterShipyard
                  : hasAirfield || hasFighterShipyard),
            )
            .map(({ shipClass, hangarDef }) => ({
              shipClassId: shipClass.id,
              shipClassKey: shipClass.key,
              shipClassName: shipClass.name,
              hangarCommodityId: hangarDef.hangarCommodityId,
              displayName: hangarDef.displayName,
              buildEnergyCost: hangarDef.buildEnergyCost,
              startEnergyCost: hangarDef.startEnergyCost,
              startCosts: hangarDef.startCosts ?? [],
              buildCosts: this.getHangarBuildCosts(hangarDef, 1),
              defaultModules: this.defaultModuleSummaries(hangarDef),
              maxBuildable: this.maxBuildableHangarAmount(colony, hangarDef),
              crewRequired: hangarCrewRequired(this.gameData, shipClass),
              massProduced: this.gameData.isMassProduced?.(shipClass) ?? false,
              ...this.hangarShipStrength(shipClass),
            })),
          startable: startableHangarShips.map(
            ({ shipClass, hangarDef, amount, landedShips }) => ({
              shipClassId: shipClass.id,
              shipClassKey: shipClass.key,
              shipClassName: shipClass.name,
              hangarCommodityId: hangarDef.hangarCommodityId,
              displayName: hangarDef.displayName,
              amount,
              // The ship stays on the ground while the colony cannot crew it, like the server refuses the start.
              startLockReason: hangarStartLockReason({
                colonizerLockReason: shipClass.isColonizer
                  ? colonizerLockReason
                  : null,
                crewAvailable: assignedToColony,
                crewRequired: hangarCrewRequired(this.gameData, shipClass),
              }),
              // Ships that landed here, part of `amount`; they start as they were.
              landedShips: landedShips.map((ship) => ({
                key: ship.key,
                name: ship.name,
                modules: ship.fit.map(({ moduleType, level }) => ({ name: moduleType, level })),
                crewRequired: ship.crewRequired,
                startLockReason: ship.refitting
                  ? 'Wird gerade umgerüstet'
                  : hangarStartLockReason({
                      colonizerLockReason: shipClass.isColonizer ? colonizerLockReason : null,
                      crewAvailable: assignedToColony,
                      crewRequired: ship.crewRequired,
                    }),
              })),
              startEnergyCost: hangarDef.startEnergyCost,
              startCosts: hangarDef.startCosts ?? [],
              defaultModules: this.defaultModuleSummaries(hangarDef),
              crewRequired: hangarCrewRequired(this.gameData, shipClass),
            }),
          ),
          refittable: startableHangarShips.flatMap(({ shipClass, amount, landedShips }) =>
            this.refittableHangarShips(shipClass, amount, landedShips, activeShipyardFunctionIds),
          ),
          landableOrbitShips: orbitShips
            .filter((ship) => {
              const shipClass = orbitShipClassMap.get(ship.shipClassId);
              return (
                this.colonyOrbitService.canManageOrbitShip(colony, ship) &&
                hasAirfield &&
                !!shipClass &&
                !!this.getHangarDefForShipClass(shipClass)
              );
            })
            .map((ship) => ({
              id: ship.id,
              name: ship.name,
              shipClassId: ship.shipClassId,
            })),
        },
        orbitBlockers: {
          shuttleManagement: null,
          station:
            'Blocked: SWU has no station entity attached to colony orbit; only general station influence types exist.',
          defense: null,
        },
        orbitAssignments: orbitAssignments.map((assignment) => ({
          id: assignment.id,
          mode: assignment.mode,
          fleetId: assignment.fleetId,
          spacecraftId: assignment.spacecraftId,
          createdAt: assignment.createdAt,
        })),
        shipyard: {
          unlocked: shipyardUnlocked,
          completed: hasCompletedShipyard,
          inProgress: hasShipyardInProgress,
          buildingId: shipyardBuilding?.id ?? null,
          buildingName: shipyardBuilding?.name ?? null,
          hasAirfield:
            featureAccess.functions.groups.airfield.presentFunctionIds.length >
            0,
          airfieldPresentFunctionIds:
            featureAccess.functions.groups.airfield.presentFunctionIds,
          airfieldActiveFunctionIds:
            featureAccess.functions.groups.airfield.activeFunctionIds,
          airfield: {
            present:
              featureAccess.functions.groups.airfield.presentFunctionIds
                .length > 0,
            active:
              featureAccess.functions.groups.airfield.activeFunctionIds.length >
              0,
            buildableCount: startableHangarShips.filter(
              ({ shipClass, unlocked }) =>
                unlocked && !this.gameData.isDesignerOnlyFighter?.(shipClass),
            ).length,
            startableCount: startableHangarShips.filter(
              ({ amount }) => amount > 0,
            ).length,
            landableCount: orbitShips.filter((ship) => {
              const shipClass = orbitShipClassMap.get(ship.shipClassId);
              return (
                this.colonyOrbitService.canManageOrbitShip(colony, ship) &&
                hasAirfield &&
                !!shipClass &&
                !!this.getHangarDefForShipClass(shipClass)
              );
            }).length,
          },
          orbitalMaintenance: effectiveState.orbitalMaintenance,
          fighterPresentFunctionIds:
            featureAccess.functions.groups.fighterShipyards.presentFunctionIds,
          fighterActiveFunctionIds:
            featureAccess.functions.groups.fighterShipyards.activeFunctionIds,
          presentFunctionIds:
            featureAccess.functions.groups.shipyards.presentFunctionIds,
          activeFunctionIds:
            featureAccess.functions.groups.shipyards.activeFunctionIds,
          repairPresentFunctionIds:
            featureAccess.functions.groups.repairShipyards.presentFunctionIds,
          repairActiveFunctionIds:
            featureAccess.functions.groups.repairShipyards.activeFunctionIds,
          shipClassLayouts: shipyardShipClasses
            .filter(
              (shipClass) =>
                !this.gameData.getShipClassDefByKey(shipClass.key)
                  ?.hiddenInYard && !this.gameData.isMassProduced?.(shipClass),
            )
            .map((shipClass) => {
              const hangarDef = this.getHangarDefForShipClass(shipClass);
              const isFighterYardHull = isFighterYardClass(shipClass);
              const isDesignFighter =
                this.gameData.buildsLikeFighterInYard?.(shipClass) ??
                this.gameData.isDesignFighter(shipClass);
              const layout =
                this.gameData.getShipClassSlotRuleForShipClass(shipClass);
              return layout
                ? {
                    shipClassId: shipClass.id,
                    // Oldtimer wrecks are salvage-only: never a buildable hull.
                    // Landefeld hulls (freighters, colony ships) are built as hulls, never module by module; fighters keep the designer.
                    unlocked:
                      isPlayerBuildable(shipClass.buildMode) &&
                      !(
                        hangarDef &&
                        !hangarDef.salvageOnly &&
                        !isFighterYardHull
                      ) &&
                      this.unlockResolver.isShipClassBuildableForFaction(
                        shipClass.key,
                        userFaction,
                      ) &&
                      (!shipClass.unlockTechId ||
                        completedTechIds.has(shipClass.unlockTechId)),
                    inUseCount: hullInUse.get(shipClass.id) ?? 0,
                    buildplanCount: buildplans.filter(
                      (plan) => plan.shipClassId === shipClass.id,
                    ).length,
                    imageKey: layout.imageKey,
                    layoutKey: layout.layoutKey,
                    slots: layout.slots,
                    fixedModuleCommodityIds:
                      hangarDef && !isDesignFighter
                        ? (hangarDef.defaultModuleCommodityIds ?? null)
                        : null,
                    // Base modules this hull takes several times (the same module each time); special slots stay single.
                    baseModuleCount: moduleCount(shipClass.sizeClass, 'HULL'),
                    fixedBuildCosts:
                      hangarDef && !isDesignFighter
                        ? this.getHangarBuildCosts(hangarDef, 1)
                        : null,
                    hullBuildCosts: hullMaterialCosts(this.gameData, shipClass.key).map(({ commodityId, amount }) => ({ commodityId, amount })),
                    resourceOnly: this.gameData.getShipyardRumpStats?.(shipClass.key)?.resourceOnly ?? false,
                    baseStats: this.shipyardBaseStats(shipClass),
                  }
                : null;
            })
            .filter((layout): layout is NonNullable<typeof layout> => !!layout),
        },
      },
    });
  }

  private buildSurfaceInfo(colony: Colony, fields: ColonyField[]) {
    const layers = Array.from(
      new Set(
        fields
          .map((field) => field.layer)
          .filter((layer): layer is 'ORBIT' | 'SURFACE' | 'UNDERGROUND' =>
            Boolean(layer),
          ),
      ),
    );
    return {
      width: colony.surfaceWidth ?? 10,
      rotationFactor: colony.rotationFactor ?? null,
      layers,
      hasUnderground: layers.includes('UNDERGROUND'),
    };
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

  private buildEffectSummary(summary: ColonyInternalSummary) {
    const effects: Array<{ label: string; value: number; source: string }> = [];
    for (const field of summary.activeFields) {
      const definition = this.gameData.getBuilding(field.buildingId!);
      if (!definition) continue;
      if (definition.epsProc) {
        effects.push({
          label: 'Energie',
          value: definition.epsProc,
          source: definition.name,
        });
      }
      if (definition.bonuses.population !== 0) {
        effects.push({
          label: 'Bevoelkerung',
          value: definition.bonuses.population,
          source: definition.name,
        });
      }
      for (const output of definition.production) {
        const commodity = this.gameData.getCommodity(output.commodityId);
        if (commodity?.isTradeOnly) {
          effects.push({
            label: commodity.name,
            value: output.amount,
            source: definition.name,
          });
        }
      }
      if (definition.researchPoints) {
        effects.push({
          label: 'Forschungspunkte',
          value: definition.researchPoints,
          source: definition.name,
        });
      }
    }
    effects.unshift({
      label: 'Basis-Forschung',
      value: summary.researchPoints > 0 ? 1 : 0,
      source: 'Kolonie',
    });
    return effects;
  }

  private getActiveBuildingFunctionIds(colony: Colony): number[] {
    return this.colonyEconomyService.getActiveFunctionIds(colony);
  }

  private getMaxShields(colony: Colony): number {
    return this.colonyDefenseService.calculateMaxShieldsByFunctions(
      this.getActiveBuildingFunctionIds(colony),
    );
  }

  private hasCompletedBuildingFunction(
    colony: Colony,
    functionId: number,
  ): boolean {
    return (colony.fields ?? []).some(
      (field) =>
        field.buildingId &&
        !field.isBuilding &&
        this.gameData
          .getBuildingFunctions(field.buildingId)
          .includes(functionId),
    );
  }

  /** Shared designer basis, without equipment deltas. */
  private shipyardBaseStats(
    shipClass: ShipClassDef,
  ) {
    return shipyardBaseStats(this.gameData, shipClass);
  }

  private getHangarDefForShipClass(
    shipClass: ShipClassDef,
  ): HangarShipDef | undefined {
    return this.gameData.getHangarShipDef(shipClass.key);
  }

  private async getHangarInventory(colony: Colony): Promise<
    Array<{
      shipClassKey: string;
      hangarCommodityId: number;
      displayName: string;
      amount: number;
    }>
  > {
    const inventory = [];
    for (const def of this.gameData.getAllHangarShipDefs()) {
      const storage = await this.storageRepo.findOne({
        where: { colonyId: colony.id, commodityId: def.hangarCommodityId },
      });
      inventory.push({
        shipClassKey: def.shipClassKey,
        hangarCommodityId: def.hangarCommodityId,
        displayName: def.displayName,
        amount: storage?.amount ?? 0,
      });
    }
    return inventory;
  }

  /** Ships in the hangar a yard here can refit: every landed one, and one entry for the new hulls. */
  private refittableHangarShips(
    shipClass: ShipClassDef,
    amount: number,
    landedShips: LandedShip[],
    activeShipyardFunctionIds: number[],
  ) {
    // Every other hangar hull has a fixed fit, like in `ShipbuildingCoreService.prepare`.
    if (amount <= 0 || this.gameData.isMassProduced?.(shipClass) || !this.gameData.buildsLikeFighterInYard?.(shipClass)) return [];
    try {
      this.assertShipyardCompatibility(shipClass, activeShipyardFunctionIds);
    } catch {
      return [];
    }
    const fresh = newHulls({ amount, landedShips });
    return [
      ...landedShips.filter(({ refitting }) => !refitting),
      ...(fresh > 0 ? [{ ...newHullAsShip(this.gameData, shipClass), key: null }] : []),
    ].map((ship) => ({
      key: ship.key,
      name: ship.name,
      amount: ship.key ? 1 : fresh,
      shipClassId: shipClass.id,
      shipClassName: shipClass.name,
      modules: this.normalizeInstalledModuleSelections(shipClass, landedModules(ship)),
    }));
  }

  private async getStartableHangarShips(
    userId: number,
    colony: Colony,
  ): Promise<
    Array<{
      shipClass: ShipClassDef;
      hangarDef: HangarShipDef;
      amount: number;
      landedShips: LandedShip[];
      unlocked: boolean;
    }>
  > {
    const result = [];
    for (const def of this.gameData.getAllHangarShipDefs()) {
      const shipClass = await this.shipClassRepo.findOne({
        where: { key: def.shipClassKey },
      });
      if (!shipClass || shipClass.isNpc) continue;
      // Building needs the research; starting a stored hull does not (STU StartAirfieldShip), e.g. a bought one.
      const unlocked = await this.unlockResolver.isShipClassUnlocked(
        userId,
        shipClass.id,
      );
      const storage = await this.storageRepo.findOne({
        where: { colonyId: colony.id, commodityId: def.hangarCommodityId },
      });
      const amount = storage?.amount ?? 0;
      if (!unlocked && amount <= 0) continue;
      result.push({ shipClass, hangarDef: def, amount, landedShips: storage?.landedShips ?? [], unlocked });
    }
    return result;
  }

  private isShipRepairNeeded(
    ship: Spacecraft,
    modules: SpacecraftModule[] = [],
  ): boolean {
    return (
      ship.hull < ship.hullMax ||
      modules.some((module) => module.integrity < 100)
    );
  }

  private describeShipyardModuleEffects(
    item: {
      moduleType?: string;
      moduleLevel?: number | null;
      shipyardType?: string | null;
      shipyardModuleStats?: {
        crew?: number;
        level?: number;
        defaultFactor: number;
        energyCost: number;
      };
    },
    baseStats?: { baseEvadeChance: number } | null,
  ): string[] {
    const stats = item.shipyardModuleStats;
    if (!stats) return [];

    const effects: string[] = [];
    const definition = this.findModuleDefinition(item.moduleType);
    const level = item.moduleLevel ?? stats.level ?? 1;

    if (definition) {
      const runtimeEffect = this.describeRuntimeModuleEffect(
        item.shipyardType,
        definition,
        level,
      );
      if (runtimeEffect) effects.push(runtimeEffect);
    }

    if (effects.length === 0) {
      const modifier = this.formatSignedPercent(stats.defaultFactor);
      switch (item.shipyardType) {
        case 'SUBLIGHT_DRIVE': {
          const baseEvadeChance = baseStats?.baseEvadeChance ?? 0;
          const value =
            (1 - baseEvadeChance / 100) / (1 + stats.defaultFactor / 100);
          const evadeChance = Math.round((1 - value) * 100);
          effects.push(`Ausweichchance: ${evadeChance}%`);
          break;
        }
        case 'HULL':
          effects.push(`Hüllenstärke: ${modifier}`);
          break;
        case 'SHIELDS':
          effects.push(`Schildkapazität: ${modifier}`);
          break;
        case 'SENSORS':
          effects.push(
            `Sensorreichweite: ${stats.defaultFactor >= 0 ? '+' : ''}${stats.defaultFactor}`,
          );
          break;
        case 'HYPERDRIVE':
          effects.push(`Warp/Hyperdrive: ${modifier}`);
          break;
        case 'REACTOR':
          effects.push(`Reaktorleistung: ${modifier}`);
          break;
        case 'EPS':
          effects.push(`Energieleistung: ${modifier}`);
          break;
        case 'ENERGY_WEAPON':
          effects.push(`Energiewaffenschaden: ${modifier}`);
          break;
        case 'TORPEDO_BANK':
          effects.push(`Torpedoleistung: ${modifier}`);
          break;
      }
    }

    if (stats.energyCost > 0)
      effects.push(`Energiekosten: ${stats.energyCost}`);
    return effects;
  }

  private describeRuntimeModuleEffect(
    shipyardType: string | null | undefined,
    definition: ModuleDef,
    level: number,
  ): string | null {
    switch (shipyardType) {
      case 'SHIELDS':
        return this.describePercentEffect('Schildkapazität', definition.secret.baseShieldStrength);
      case 'ENERGY_WEAPON':
        return this.describeWeaponRuntimeEffect(definition, level);
      case 'SENSORS':
        return this.describeScaledRuntimeValue(
          'Sensorreichweite',
          definition,
          'public',
          'baseSensorRange',
          level,
          'Sensorphalanx',
          'Standard',
        );
      case 'SUBLIGHT_DRIVE':
        return this.describeScaledRuntimeValue(
          'Ausweichchance',
          definition,
          'public',
          'baseEvadeChance',
          level,
          'Sublicht-Ionenantrieb',
          'Basis',
        );
      case 'HYPERDRIVE':
        return this.describeScaledRuntimeValue(
          'Warpdrive',
          definition,
          'public',
          'baseWarpdriveCapacity',
          level,
          'Standard-Hyperantrieb',
          'Standard',
        );
      case 'REACTOR':
        return this.describeScaledRuntimeValue(
          'Reaktorleistung',
          definition,
          'public',
          'baseReactorOutput',
          level,
          'Hypermaterie-Reaktor',
          'Standard',
        );
      case 'EPS':
        return this.describeEpsRuntimeEffect(definition, level);
      case 'HULL':
        return this.describeHullRuntimeEffect(definition);
      default:
        return null;
    }
  }

  private describeWeaponRuntimeEffect(
    definition: ModuleDef,
    level: number,
  ): string | null {
    const effects: string[] = [];
    const damageEffect = this.describeScaledRuntimeValue(
      'Waffenschaden',
      definition,
      'secret',
      'baseDamage',
      level,
      'Leichter Turbolaser',
      'Leicht',
    );
    if (damageEffect) effects.push(damageEffect);

    const multiplier = definition.secret.projectileDamageMultiplier;
    if (typeof multiplier === 'number' && Number.isFinite(multiplier)) {
      const percent = Math.round((multiplier - 1) * 100);
      effects.push(`Torpedoleistung: ${this.formatSignedPercent(percent)}`);
    }
    // Deviations from the normal 100 %.
    for (const [key, label] of [
      ['fighterHitFactor', 'Trefferchance großer Schiffe gegen Jäger'],
      ['shieldDamageFactor', 'Schaden an Schilden'],
      ['hullDamageFactor', 'Schaden an der Hülle'],
    ]) {
      const factor = definition.secret[key];
      if (typeof factor === 'number' && factor !== 100) effects.push(`${label}: ${this.formatSignedPercent(factor - 100)}`);
    }

    return effects.length > 0 ? effects.join('; ') : null;
  }

  private describeEpsRuntimeEffect(
    definition: ModuleDef,
    level: number,
  ): string | null {
    const effects: string[] = [];
    const epsCapacity = this.describeScaledRuntimeValue(
      'Energiespeicher',
      definition,
      'public',
      'baseEpsCapacity',
      level,
      'Energieverteiler',
      'Standard',
    );
    if (epsCapacity) effects.push(epsCapacity);

    const batteryCapacity = this.scaledModuleStat(
      definition.public.baseBatteryCapacity,
      level,
    );
    if (batteryCapacity != null) {
      effects.push(`Ersatzbatterie: +${batteryCapacity}`);
    }

    return effects.length > 0 ? effects.join('; ') : null;
  }

  /** Armour and shields work in percent of the ship class, see percentOfHull. */
  private describePercentEffect(label: string, percent: unknown): string | null {
    return typeof percent === 'number'
      ? `${label}: ${this.formatSignedPercent(percent)} (±${PERCENT_PER_LEVEL}% je Stufe über/unter der Schiffsgröße)`
      : null;
  }

  private describeHullRuntimeEffect(definition: ModuleDef): string | null {
    const effects: string[] = [];
    const hullEffect = this.describePercentEffect('Hüllenstärke', definition.public.baseHullPoints);
    if (hullEffect) effects.push(hullEffect);

    const projectileResistances = definition.secret.projectileResistances;
    if (projectileResistances && typeof projectileResistances === 'object') {
      const labels: Record<string, string> = {
        PROTON: 'Proton',
        QUANTUM: 'Quantum',
        HEAVY_QUANTUM: 'Schweres Quantum',
        PLASMA: 'Plasma',
        HEAVY_PLASMA: 'Schweres Plasma',
      };
      const parts = Object.entries(labels).flatMap(([type, label]) => {
        const value = (projectileResistances as Record<string, unknown>)[type];
        return typeof value === 'number' &&
          Number.isFinite(value) &&
          value > 0 &&
          value <= 100
          ? [`${label} -${value}%`]
          : [];
      });
      if (parts.length > 0) {
        effects.push(`Torpedoschutz: ${parts.join(', ')}`);
      }
    }

    return effects.length > 0 ? effects.join('; ') : null;
  }

  private describeScaledRuntimeValue(
    label: string,
    definition: ModuleDef,
    statVisibility: 'public' | 'secret',
    statKey: string,
    level: number,
    baselineModuleName: string,
    baselineLabel: string,
  ): string | null {
    const value = this.scaledModuleStat(
      definition[statVisibility][statKey],
      level,
    );
    if (value == null) return null;

    const baseline = this.findModuleDefinition(baselineModuleName);
    const baselineValue = baseline
      ? this.scaledModuleStat(baseline[statVisibility][statKey], level)
      : null;
    if (!baselineValue) return `${label}: ${value}`;

    const deltaPercent = Math.round((value / baselineValue - 1) * 100);
    return `${label}: ${value} (${this.formatSignedPercent(deltaPercent)} ggü. ${baselineLabel})`;
  }

  private scaledModuleStat(value: unknown, level: number): number | null {
    if (typeof value !== 'number') return null;
    const levelScale = 1 + (Math.max(1, level) - 1) * 0.2;
    return Math.round(value * levelScale);
  }

  private moduleDeltas(moduleType: string | undefined, level: number) {
    const definition = this.findModuleDefinition(moduleType);
    return definition ? moduleStatDeltas(definition, level) : {};
  }

  private formatSignedPercent(value: number): string {
    return value >= 0 ? `+${value}%` : `${value}%`;
  }

  private findModuleDefinition(
    moduleType: string | undefined,
  ): ModuleDef | undefined {
    if (!moduleType) return undefined;
    return this.gameData
      .getAllModules()
      .find((definition) => definition.name === moduleType);
  }

  private getActiveRepairStationCount(colony: Colony): number {
    return (colony.fields ?? []).filter(
      (field) =>
        field.buildingId &&
        !field.isBuilding &&
        field.isActive &&
        this.gameData
          .getBuildingFunctions(field.buildingId)
          .includes(this.repairStationFunctionId),
    ).length;
  }

  private getActiveRepairSlotCount(colony: Colony): number {
    const activeShipyardCount = (colony.fields ?? []).filter(
      (field) => this.isShipyardField(field, false) && field.isActive,
    ).length;
    if (activeShipyardCount <= 0) return 0;
    return activeShipyardCount + this.getActiveRepairStationCount(colony) * 2;
  }

  private resolveModuleCommodityId(module: SpacecraftModule): number | null {
    const item = this.gameData
      .getAllFabricationItems()
      .find(
        (candidate) =>
          candidate.queueType === ColonyFabricationQueueType.MODULE &&
          candidate.moduleType === module.moduleType &&
          (candidate.shipyardType ?? module.category) === module.category &&
          (candidate.moduleLevel ?? module.level) === module.level,
      );
    return item?.outputCommodityId ?? null;
  }

  private getActiveShipyardFunctionIds(
    colony: Colony,
    includeInactive = false,
  ): number[] {
    return [
      ...new Set(
        (colony.fields ?? [])
          .filter(
            (field) =>
              this.isShipyardField(field, false) &&
              (includeInactive || field.isActive),
          )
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
    const allowedIds = classOverride?.allowedBuildingFunctionIds;
    if (!allowedIds) return;
    const hasCompatibleShipyard = allowedIds.some((functionId) =>
      activeShipyardFunctionIds.includes(functionId),
    );
    if (!hasCompatibleShipyard) {
      throw new BadRequestException(
        `${shipClass.category} cannot be built by the active shipyard`,
      );
    }
  }

  private getPrimaryShipyardBuilding() {
    return (
      this.gameData.getBuilding(800300567) ??
      this.gameData.getBuilding(800300569) ??
      null
    );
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
