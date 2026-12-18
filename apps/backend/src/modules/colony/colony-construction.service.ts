import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  DOME_BUILD_SECONDS,
  DOME_COSTS,
  isDomeTerrainTile,
} from '@swuniverse/shared';
import { BuildingDef, GameDataService } from '../game-data/game-data.service';
import { findArchetypeBySwuClassId } from '../starmap/generator/swu-archetype-registry';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import { BuildingLifecycleService } from './building-lifecycle.service';
import { ColonyBuildingEffectsService } from './colony-building-effects.service';
import { ColonyBuildingManagementService } from './colony-building-management.service';
import { BuildingMassActionMode } from './colony-building-management.types';
import { ColonyEventService } from '../messaging/colony-event.service';
import { ColonyOwnershipService } from './colony-ownership.service';
import {
  ColonyStatsService,
  ColonyCapacity,
  deductColonyEnergy,
  getColonyChangeable,
} from './colony-stats.service';
import { ColonyStorageService } from './colony-storage.service';
import { ColonyTimingService } from './colony-timing.service';
import { COLONY_BUILDING_ID_SETS } from './colony.constants';
import { colonyWreckRepairPlan, isWreckColonyField } from './wreck-repair';
import {
  ColonyEventSeverity,
  ColonyEventType,
} from '../messaging/colony-event.types';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { Colony } from './entities/colony.entity';

@Injectable()
export class ColonyConstructionService {
  private readonly headquartersBuildingIds =
    COLONY_BUILDING_ID_SETS.HEADQUARTERS;

  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyField)
    private readonly fieldRepo: Repository<ColonyField>,
    @InjectRepository(ColonyStorage)
    private readonly storageRepo: Repository<ColonyStorage>,
    private readonly gameData: GameDataService,
    private readonly unlockResolver: UnlockResolverService,
    private readonly colonyStatsService: ColonyStatsService,
    private readonly colonyStorageService: ColonyStorageService,
    private readonly buildingLifecycleService: BuildingLifecycleService,
    private readonly buildingManagementService: ColonyBuildingManagementService,
    private readonly colonyEventService: ColonyEventService,
    private readonly ownership: ColonyOwnershipService,
    private readonly timing: ColonyTimingService,
    private readonly buildingEffectsService?: ColonyBuildingEffectsService,
    @Optional()
    @InjectDataSource()
    private readonly dataSource?: DataSource,
  ) {}

  private async findOne(colonyId: number, userId: number): Promise<Colony> {
    return this.ownership.findOwnedColony(colonyId, userId);
  }

  /**
   * Freigeschaltete Gebaeude. Mit colonyId nur solche, die auf dieser Kolonie
   * zumindest ueber Terraforming baubar sind (aktuelles Feld oder eine
   * Terraforming-Kette dorthin) und nicht an der fehlenden Atmosphaere
   * scheitern.
   */
  async getAvailableBuildings(
    userId: number,
    fieldType?: number,
    colonyId?: number,
  ) {
    let buildings = fieldType
      ? this.gameData.getBuildingsForFieldTypes(
          this.getFieldTypeCandidatesFromType(fieldType),
        )
      : this.gameData
          .getAllBuildings()
          .filter(
            (building) =>
              building.visible !== false &&
              building.allowedFieldTypes.length > 0,
          );
    if (colonyId != null) {
      const colony = await this.findOne(colonyId, userId);
      const reachable = this.getReachableFieldIdentities(colony);
      const domedFields = (colony.fields ?? []).filter((f) => f.hasDome);
      buildings = buildings.filter(
        (building) =>
          (!this.lacksRequiredAtmosphere(colony, building) &&
            reachable.some((identity) =>
              this.isBuildingAllowedOnFieldIdentity(
                building,
                identity.fieldType,
                identity.terrainTileId,
              ),
            )) ||
          domedFields.some((f) => this.isBuildingAllowedOnField(building, f)),
      );
    }
    const result = [];
    for (const building of buildings) {
      if (await this.unlockResolver.isBuildingUnlocked(userId, building.id)) {
        result.push(building);
      }
    }
    return result;
  }

  /** Alle Feld-Identitaeten der Kolonie plus alles, was per Terraforming-Kette daraus entstehen kann. */
  private getReachableFieldIdentities(
    colony: Colony,
  ): Array<{ fieldType: number | null; terrainTileId: string | null }> {
    const result = new Map<
      string,
      { fieldType: number | null; terrainTileId: string | null }
    >();
    const queue: string[] = [];
    const visit = (
      key: string,
      fieldType: number | null,
      terrainTileId: string | null,
    ) => {
      if (result.has(key)) return;
      result.set(key, { fieldType, terrainTileId });
    };
    for (const field of colony.fields ?? []) {
      visit(
        `${field.fieldType}|${field.terrainTileId ?? ''}`,
        field.fieldType,
        field.terrainTileId ?? null,
      );
      // Terraforming-Quellen sind je nach Datensatz Tile-Code oder numerischer Feldtyp.
      for (const source of [field.terrainTileId, String(field.fieldType)]) {
        if (source) queue.push(source);
      }
    }
    const seenSources = new Set<string>();
    while (queue.length > 0) {
      const source = queue.shift() as string;
      if (seenSources.has(source)) continue;
      seenSources.add(source);
      for (const option of this.gameData.getTerraformingForFieldType(source)) {
        const target = option.toFieldType;
        const numeric = /^\d+$/.test(target) ? Number(target) : null;
        visit(`t|${target}`, numeric, target);
        queue.push(target);
      }
    }
    return Array.from(result.values());
  }

  async activateBuildings(
    colonyId: number,
    userId: number,
    mode: BuildingMassActionMode,
    options: { fieldIndexes?: number[]; commodityId?: number } = {},
  ) {
    const colony = await this.findOne(colonyId, userId);
    return this.buildingManagementService.activateBuildings(
      colony,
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
    const colony = await this.findOne(colonyId, userId);
    return this.buildingManagementService.deactivateBuildings(
      colony,
      mode,
      options,
    );
  }

  async build(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    buildingId: number,
    activateAfterBuild = true,
  ): Promise<ColonyField> {
    if (this.dataSource) {
      return this.dataSource.transaction((manager) =>
        this.buildWithManager(
          colonyId,
          userId,
          fieldIndex,
          buildingId,
          activateAfterBuild,
          manager,
        ),
      );
    }
    return this.buildWithManager(
      colonyId,
      userId,
      fieldIndex,
      buildingId,
      activateAfterBuild,
    );
  }

  private async buildWithManager(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    buildingId: number,
    activateAfterBuild: boolean,
    manager?: EntityManager,
  ): Promise<ColonyField> {
    let colony: Colony | null;
    if (manager) {
      const repository = manager.getRepository(Colony);
      const lockedColony = await repository.findOne({
        where: { id: colonyId, userId, isAbandoned: false },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedColony) throw new NotFoundException('Colony not found');
      colony = await repository.findOne({
        where: { id: colonyId, userId, isAbandoned: false },
        // celestialObject: fuer die Atmosphaeren-Pruefung (Planetenklasse).
        relations: [
          'fields',
          'storage',
          'stats',
          'changeable',
          'celestialObject',
        ],
      });
    } else {
      colony = await this.findOne(colonyId, userId);
    }
    if (!colony) throw new NotFoundException('Colony not found');
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    const actualDef = await this.validateBuildPlacement(
      colony, userId, field, buildingId, manager,
    );
    const actualBuildingId = actualDef.id;

    const currentDefinition = field.buildingId
      ? (this.gameData.getBuilding(field.buildingId) ?? null)
      : null;
    if (field.buildingId && !currentDefinition) {
      throw new BadRequestException('Unknown existing building');
    }

    await this.assertReplacementCostsAvailable(
      colony,
      field,
      actualDef,
      currentDefinition,
      manager,
    );
    this.assertReplacementEnergyAvailable(
      colony,
      field,
      actualDef,
      currentDefinition,
    );

    if (currentDefinition) {
      await this.removeBuilding(
        colony,
        field,
        currentDefinition,
        userId,
        true,
        manager,
      );
    }

    // ponytail: deposit check removed — balanceAndProduce() deactivates if deposits insufficient
    this.deductBuildEnergy(colony, actualDef);
    await this.deductBuildCosts(colony, actualDef.resourceCosts ?? [], manager);
    await (manager?.getRepository(Colony) ?? this.colonyRepo).save(colony);

    this.buildingLifecycleService.prepareBuildJob(
      field,
      actualBuildingId,
      actualDef.costs.buildTime,
      activateAfterBuild,
      await this.timing.colonyWorkTimeFactor(colony.userId),
    );

    return (manager?.getRepository(ColonyField) ?? this.fieldRepo).save(field);
  }

  /** Placement/research/limits only: safe for an independent planning context. */
  async validateBuildPlacement(
    colony: Colony,
    userId: number,
    field: ColonyField,
    buildingId: number,
    manager?: EntityManager,
    options: { upgrade?: boolean; userColonies?: Colony[] } = {},
  ): Promise<BuildingDef> {
    if (field.terraformingId) {
      throw new BadRequestException(
        'Cannot build on a field being terraformed',
      );
    }
    if (!options.upgrade && field.buildingId && this.isHeadquartersField(field)) {
      throw new BadRequestException('Cannot replace headquarters');
    }

    const buildingDef = this.gameData.getBuilding(buildingId);
    if (!buildingDef) {
      throw new BadRequestException('Unknown building type');
    }

    // Upgrade-Ziele haben oft keine allowedFieldTypes; das Quellgebaeude steht bereits auf dem Feld.
    if (!options.upgrade && !this.isBuildingAllowedOnField(buildingDef, field)) {
      throw new BadRequestException(
        'Building cannot be placed on this terrain',
      );
    }
    this.assertOrbitAllowed(colony, field, 'build in orbit');
    this.assertAtmosphereAllowed(colony, buildingDef, field);

    if (buildingDef && (buildingDef.researchId != null || buildingDef.researchRequirements?.length)) {
      const unlocked = await this.unlockResolver.isBuildingUnlocked(
        userId,
        buildingId,
      );
      if (!unlocked) {
        throw new BadRequestException(
          `Research required: ${buildingDef.researchRequired || buildingDef.researchId}`,
        );
      }
    }

    const fieldBuildRule = this.gameData.getFieldBuildRuleForFieldTypes(
      buildingId,
      this.getFieldTypeCandidates(field),
    );
    if (fieldBuildRule && (fieldBuildRule.researchId != null || fieldBuildRule.researchRequirements?.length)) {
      const hasFieldResearch = await this.unlockResolver.hasResearchRequirement(userId, fieldBuildRule);
      if (!hasFieldResearch) {
        throw new BadRequestException(
          `Research required for this terrain: ${fieldBuildRule.researchId}`,
        );
      }
    }

    const actualBuildingId = this.resolveFieldAlternative(buildingDef, field);
    const actualDef =
      actualBuildingId !== buildingId
        ? (this.gameData.getBuilding(actualBuildingId) ?? buildingDef)
        : buildingDef;

    await this.checkBuildingLimits(colony, userId, actualDef, manager, options.userColonies);

    return actualDef;
  }

  /** Wohn- und Farmgebaeude brauchen eine Atmosphaere - auf Planeten ohne (z.B. Mondartig, Lavaplanet) nie baubar, auch nicht auf "standard"-Feldern. */
  private lacksRequiredAtmosphere(
    colony: Colony,
    buildingDef: BuildingDef,
    field?: ColonyField,
  ): boolean {
    if (!buildingDef.requiresAtmosphere) return false;
    // Eine fertige Kuppel gibt dem Feld Atmosphaere.
    if (field?.hasDome) return false;
    const classId = colony.celestialObject?.classId;
    const archetype = classId ? findArchetypeBySwuClassId(classId) : null;
    return archetype?.atmosphere === 'Keine';
  }

  private assertAtmosphereAllowed(
    colony: Colony,
    buildingDef: BuildingDef,
    field?: ColonyField,
  ): void {
    if (this.lacksRequiredAtmosphere(colony, buildingDef, field)) {
      throw new BadRequestException(
        'This building requires an atmosphere, which this planet does not have',
      );
    }
  }

  private async checkBuildingLimits(
    colony: Colony,
    userId: number,
    buildingDef: BuildingDef,
    manager?: EntityManager,
    simulatedColonies?: Colony[],
  ): Promise<void> {
    const colonyLimit = buildingDef.colonyLimit ?? 0;
    const globalLimit = buildingDef.globalLimit ?? 0;

    if (colonyLimit > 0) {
      const colonyCount = (colony.fields ?? []).filter(
        (field) => field.buildingId === buildingDef.id,
      ).length;
      if (colonyCount >= colonyLimit) {
        throw new BadRequestException(
          `This building is limited to ${colonyLimit} per colony`,
        );
      }
    }

    if (globalLimit > 0) {
      const userColonies = simulatedColonies ?? await (
        manager?.getRepository(Colony) ?? this.colonyRepo
      ).find({
        where: { userId },
        relations: ['fields'],
      });
      const userCount = userColonies.reduce(
        (count, userColony) =>
          count +
          (userColony.fields ?? []).filter(
            (field) => field.buildingId === buildingDef.id,
          ).length,
        0,
      );
      if (userCount >= globalLimit) {
        throw new BadRequestException(
          `This building is limited to ${globalLimit} per user`,
        );
      }
    }
  }

  private async assertReplacementCostsAvailable(
    colony: Colony,
    field: ColonyField,
    buildingDef: BuildingDef,
    currentDefinition: BuildingDef | null,
    manager?: EntityManager,
  ): Promise<void> {
    const refunds = currentDefinition
      ? this.getDemolitionRefunds(currentDefinition)
      : [];
    const maxStorage = this.colonyStatsService.calculateSummary(
      colony,
      currentDefinition ? new Set([field.id]) : new Set(),
    ).effectiveStorageMax;
    let freeStorage = Math.max(
      0,
      maxStorage -
        (await this.colonyStorageService.getStorageUsed(colony.id, manager)),
    );
    const availableRefunds = new Map<number, number>();
    for (const refund of refunds) {
      const amount = Math.min(refund.amount, freeStorage);
      availableRefunds.set(refund.commodityId, amount);
      freeStorage -= amount;
    }

    for (const cost of buildingDef.resourceCosts ?? []) {
      if (cost.amount <= 0) continue;
      const storage = await (
        manager?.getRepository(ColonyStorage) ?? this.storageRepo
      ).findOne({
        where: { colonyId: colony.id, commodityId: cost.commodityId },
      });
      const available =
        (storage?.amount ?? 0) + (availableRefunds.get(cost.commodityId) ?? 0);
      if (available < cost.amount) {
        const commodity = this.gameData.getCommodity(cost.commodityId);
        throw new BadRequestException(
          `Not enough ${commodity?.name || `resource #${cost.commodityId}`}: need ${cost.amount}, have ${available}`,
        );
      }
    }
  }

  private assertReplacementEnergyAvailable(
    colony: Colony,
    field: ColonyField,
    buildingDef: BuildingDef,
    currentDefinition: BuildingDef | null,
  ): void {
    const energyCost = buildingDef.epsCost || 0;
    const changeable = getColonyChangeable(colony);
    if (changeable.energy < energyCost) {
      throw new BadRequestException(
        `Not enough energy: need ${energyCost}, have ${changeable.energy}`,
      );
    }
    if (!currentDefinition) return;

    const energyMaxAfterRemoval = this.colonyStatsService.calculateSummary(
      colony,
      new Set([field.id]),
    ).effectiveState.energy.max;
    if (
      changeable.energy > energyMaxAfterRemoval &&
      energyMaxAfterRemoval < energyCost
    ) {
      throw new BadRequestException(
        'Not enough energy remains after demolishing the existing building',
      );
    }
  }

  private deductBuildEnergy(colony: Colony, buildingDef: BuildingDef): void {
    const epsCost = buildingDef.epsCost || 0;
    if (epsCost <= 0) return;
    const changeable = getColonyChangeable(colony);
    deductColonyEnergy(
      colony,
      epsCost,
      `Not enough energy: need ${epsCost}, have ${changeable.energy}`,
    );
  }

  private async deductBuildCosts(
    colony: Colony,
    resourceCosts: Array<{ commodityId: number; amount: number }>,
    manager?: EntityManager,
  ): Promise<void> {
    const costMap: [number, number][] = resourceCosts.map((cost) => [
      cost.commodityId,
      cost.amount,
    ]);

    for (const [commodityId, required] of costMap) {
      if (required <= 0) continue;
      const storage = await (
        manager?.getRepository(ColonyStorage) ?? this.storageRepo
      ).findOne({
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

    for (const [commodityId, required] of costMap) {
      if (required <= 0) continue;
      await this.colonyStorageService.lowerStorage(
        colony,
        commodityId,
        required,
        manager,
      );
    }
  }

  private getFieldTypeCandidates(field: ColonyField): number[] {
    return this.getFieldTypeCandidatesFromType(
      field.fieldType,
      field.terrainTileId ?? undefined,
    );
  }

  private getFieldTypeCandidatesFromType(
    fieldType: number,
    terrainTileId?: string,
  ): number[] {
    const normalizedFieldType = this.normalizeFieldTypeCandidate(fieldType);
    // terrainTileId ist ein String (SWU-Codes wie "A540" sind nicht numerisch) -
    // nur einbeziehen, wenn es sich (wie bei alten STU-Feldern) um eine reine Zahl handelt.
    const terrainTileIdAsNumber =
      terrainTileId != null && /^\d+$/.test(terrainTileId)
        ? Number(terrainTileId)
        : undefined;
    return [terrainTileIdAsNumber, fieldType, normalizedFieldType].filter(
      (candidate, index, values): candidate is number =>
        candidate != null && values.indexOf(candidate) === index,
    );
  }

  /** Numerische Terraforming-Ziele über die gespeicherte Kachel-Metadaten normalisieren. */
  private normalizeTerraformingTarget(toFieldType: string): string {
    if (!/^\d+$/.test(toFieldType)) return toFieldType;
    return String(this.normalizeFieldTypeCandidate(Number(toFieldType)));
  }

  normalizeFieldTypeCandidate(fieldType: number): number {
    return fieldType === 0 ? 0 : this.gameData.getSurfaceCatalog().normalize(fieldType);
  }

  /** Bauregeln (Terrain, Atmosphaere) ohne Forschung, Kosten und Limits - fuer die Kolonie-Umwandlung. */
  canStand(colony: Colony, buildingDef: BuildingDef, field: ColonyField): boolean {
    return (
      this.isBuildingAllowedOnField(buildingDef, field) &&
      !this.lacksRequiredAtmosphere(colony, buildingDef, field)
    );
  }

  private isBuildingAllowedOnField(
    buildingDef: BuildingDef,
    field: ColonyField,
  ): boolean {
    return this.isBuildingAllowedOnFieldIdentity(
      buildingDef,
      field.fieldType,
      field.terrainTileId ?? null,
      field.hasDome,
    );
  }

  private isBuildingAllowedOnFieldIdentity(
    buildingDef: BuildingDef,
    fieldType: number | null,
    terrainTileId: string | null,
    domed = false,
  ): boolean {
    if (
      fieldType != null &&
      this.getFieldTypeCandidatesFromType(
        fieldType,
        terrainTileId ?? undefined,
      ).some((candidate) => buildingDef.allowedFieldTypes.includes(candidate))
    ) {
      return true;
    }
    // SWU-Tiles: Baubarkeit zusaetzlich ueber die Feldkategorien pruefen
    // (terrainTileId -> Kategorien wie "standard"/"bergbau"/"orbit", siehe
    // swu-field-build-categories.yaml). "any"-Kategorien erlauben jedes
    // Gebaeude (gegated ueber dessen eigene researchId, siehe build()).
    if (!terrainTileId) return false;
    const tileCategories =
      this.gameData.getCategoriesForTerrainTile(terrainTileId);
    // Ueberkuppeltes Feld hat Atmosphaere: alle "standard"-Gebaeude sind baubar.
    const categories =
      domed && !tileCategories.includes('standard')
        ? [...tileCategories, 'standard']
        : tileCategories;
    return categories.some(
      (category) =>
        this.gameData.isCategoryOpenToAnyBuilding(category) ||
        buildingDef.allowedFieldTypes.includes(category),
    );
  }

  /** Numerische Feldtyp-Kandidaten plus roher terrainTileId-String (auch nicht-numerisch, z.B. "E432"), fuer Terraforming-Matching. */
  private getFieldIdentityCandidates(field: ColonyField): string[] {
    const candidates = this.getFieldTypeCandidates(field).map((candidate) =>
      String(candidate),
    );
    if (
      field.terrainTileId != null &&
      !candidates.includes(field.terrainTileId)
    ) {
      candidates.push(field.terrainTileId);
    }
    return candidates;
  }

  private resolveFieldAlternative(
    buildingDef: BuildingDef,
    field: ColonyField,
  ): number {
    if (!buildingDef.fieldAlternatives?.length) return buildingDef.id;
    for (const fieldType of this.getFieldTypeCandidates(field)) {
      const alt = buildingDef.fieldAlternatives.find(
        (alternative) => alternative.fieldtype === fieldType,
      );
      if (alt) return alt.alternateBuildingId;
    }
    return buildingDef.id;
  }

  private getDemolitionRefunds(
    definition: BuildingDef,
  ): Array<{ commodityId: number; amount: number }> {
    return (definition.resourceCosts ?? [])
      .map((cost) => ({
        commodityId: cost.commodityId,
        amount: Math.ceil(cost.amount / 2),
      }))
      .filter((cost) => cost.amount > 0);
  }

  private getUnavailableEffectCommodity(
    summary: ColonyCapacity,
    definition: BuildingDef,
  ): { commodityId: number; available: number } | null {
    for (const production of definition.production ?? []) {
      if (production.amount >= 0) continue;
      const commodity = this.gameData.getCommodity(production.commodityId);
      if (!commodity || commodity.isSaveable || commodity.isDeposit) continue;

      const available = summary.effectDelta.get(production.commodityId) ?? 0;
      if (available + production.amount < 0) {
        return { commodityId: production.commodityId, available };
      }
    }

    return null;
  }

  assertCanActivateBuilding(
    colony: Colony,
    field: ColonyField,
    _definition: BuildingDef,
  ): void {
    const result = this.buildingEffectsService?.canActivateField(colony, field);
    if (result && !result.ok) {
      throw new BadRequestException(
        result.reason ?? 'Aktivierung fehlgeschlagen',
      );
    }
    if (result?.ok) return;

    const summaryWithoutField = this.colonyStatsService.calculateSummary(
      colony,
      new Set([field.id]),
    );
    const availableWorkers =
      summaryWithoutField.effectiveState.population.available;
    if ((_definition.bevUse || 0) > availableWorkers) {
      throw new BadRequestException('Nicht genug freie Arbeiter');
    }

    const energyAfter =
      summaryWithoutField.energyDelta +
      this.colonyStatsService.getFieldEpsProc(colony, field, _definition);
    if (
      energyAfter < 0 &&
      getColonyChangeable(colony).energy + energyAfter < 0
    ) {
      throw new BadRequestException('Nicht genug Energie');
    }

    const missingEffectCommodity = this.getUnavailableEffectCommodity(
      summaryWithoutField,
      _definition,
    );
    if (missingEffectCommodity) {
      const commodity = this.gameData.getCommodity(
        missingEffectCommodity.commodityId,
      );
      throw new BadRequestException(
        `Nicht genug ${commodity?.name ?? 'Effekt-Ressource'} verfügbar (${missingEffectCommodity.available} vorhanden)`,
      );
    }
  }

  getDependentFields(
    colony: Colony,
    definition: BuildingDef,
    commodityIds: ReadonlySet<number> = new Set([800000256, 800000257]),
  ): ColonyField[] {
    const result: ColonyField[] = [];
    const dependentCommodityIds = new Set(
      (definition.production ?? [])
        .filter(
          (production) =>
            production.amount > 0 &&
            commodityIds.has(production.commodityId),
        )
        .map((production) => production.commodityId),
    );

    if (dependentCommodityIds.size === 0) return [];

    for (const victim of colony.fields ?? []) {
      if (
        !victim.isActive ||
        victim.isBuilding ||
        this.isHeadquartersField(victim)
      ) {
        continue;
      }
      const victimDefinition = this.gameData.getBuilding(victim.buildingId!);
      if (
        !victimDefinition ||
        !victimDefinition.production.some(
          (production) =>
            production.amount < 0 &&
            dependentCommodityIds.has(production.commodityId),
        )
      ) {
        continue;
      }
      result.push(victim);
    }
    return result;
  }

  private async deactivateDependentBuildings(
    colony: Colony,
    definition: BuildingDef,
    manager?: EntityManager,
    upgradedFieldId?: number,
  ): Promise<ColonyField[]> {
    const deactivated: ColonyField[] = [];
    for (const victim of this.getDependentFields(
      colony,
      definition,
      upgradedFieldId == null ? undefined : new Set([800000256]),
    )) {
      if (upgradedFieldId != null && victim.id === upgradedFieldId) continue;
      if (upgradedFieldId != null) {
        victim.reactivateAfterUpgrade = upgradedFieldId;
      }
      const victimDefinition = this.gameData.getBuilding(victim.buildingId!)!;
      await this.buildingLifecycleService.deactivateBuilding(
        colony,
        victim,
        victimDefinition,
        manager,
      );
      deactivated.push(victim);
    }

    return deactivated;
  }

  validateDemolition(field: ColonyField): BuildingDef {
    if (!field.buildingId) {
      throw new BadRequestException('No building on this field');
    }
    if (this.isHeadquartersField(field)) {
      throw new BadRequestException('Cannot demolish headquarters');
    }
    if (field.isBuilding) {
      throw new BadRequestException(
        'Cannot demolish a building under construction',
      );
    }

    const definition = this.gameData.getBuilding(field.buildingId);
    if (!definition) {
      throw new BadRequestException('Unknown building');
    }

    return definition;
  }

  async demolish(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    const definition = this.validateDemolition(field);

    return this.removeBuilding(colony, field, definition, userId, false);
  }

  /**
   * Removes a building that game-data no longer offers (e.g. the paused leisure
   * chains). Unlike a demolition the full construction cost is refunded, also
   * beyond the storage limit, and buildings under construction go as well.
   */
  async retireBuilding(
    colony: Colony,
    field: ColonyField,
    definition: BuildingDef,
  ): Promise<ColonyField> {
    return this.removeBuilding(
      colony,
      field,
      definition,
      colony.userId!,
      true,
      undefined,
      { fullRefund: true },
    );
  }

  private async removeBuilding(
    colony: Colony,
    field: ColonyField,
    definition: BuildingDef,
    userId: number,
    allowUnderConstruction: boolean,
    manager?: EntityManager,
    options: { fullRefund?: boolean } = {},
  ): Promise<ColonyField> {
    if (field.isBuilding && !allowUnderConstruction) {
      throw new BadRequestException(
        'Cannot demolish a building under construction',
      );
    }

    const deactivatedFields: ColonyField[] = [];
    if (!field.isBuilding && field.isActive) {
      await this.buildingLifecycleService.deactivateBuilding(
        colony,
        field,
        definition,
        manager,
      );
      deactivatedFields.push(field);
    }
    if (!field.isBuilding) {
      deactivatedFields.push(
        ...(await this.deactivateDependentBuildings(
          colony,
          definition,
          manager,
        )),
      );
    }

    await this.buildingLifecycleService.clearUpgradeReactivationMarkers(
      colony,
      field.id,
      manager,
    );
    await this.buildingLifecycleService.destructBuilding(
      colony,
      field,
      definition,
    );
    this.buildingLifecycleService.clearBuilding(field);
    const saved = await (
      manager?.getRepository(ColonyField) ?? this.fieldRepo
    ).save(field);
    const storageMax = options.fullRefund
      ? Number.MAX_SAFE_INTEGER
      : this.colonyStatsService.calculateSummary(colony).effectiveStorageMax;
    const recycled: Array<{ commodityId: number; amount: number }> = [];
    let currentStored = await this.colonyStorageService.getStorageUsed(
      colony.id,
      manager,
    );
    const refunds = options.fullRefund
      ? (definition.resourceCosts ?? []).filter((cost) => cost.amount > 0)
      : this.getDemolitionRefunds(definition);
    for (const refund of refunds) {
      const stored = await this.colonyStorageService.upperStorage(
        colony,
        refund.commodityId,
        refund.amount,
        storageMax,
        manager,
      );
      if (stored > 0) {
        recycled.push({ commodityId: refund.commodityId, amount: stored });
        currentStored += stored;
      }
    }
    colony.storageUsed = currentStored;
    await (manager?.getRepository(Colony) ?? this.colonyRepo).save(colony);
    const event = {
      colonyId: colony.id,
      userId,
      type: ColonyEventType.BUILDING_DESTROYED,
      severity: ColonyEventSeverity.INFO,
      title: options.fullRefund ? 'Gebäude stillgelegt' : 'Gebäude abgerissen',
      message: options.fullRefund
        ? `${definition.name} auf Feld ${field.fieldIndex} wird nicht mehr angeboten und wurde abgerissen. Die Baukosten wurden vollständig erstattet.`
        : `${definition.name} auf Feld ${field.fieldIndex} wurde abgerissen.`,
      payload: {
        fieldIndex: field.fieldIndex,
        buildingId: definition.id,
        recycled,
        deactivatedFieldIndexes: deactivatedFields
          .filter((entry) => entry.id !== field.id)
          .map((entry) => entry.fieldIndex),
      },
    };
    if (manager) {
      await this.colonyEventService.createActionEvent(event, manager);
    } else {
      await this.colonyEventService.createActionEvent(event);
    }

    return saved;
  }

  async repairBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    if (!field.buildingId || field.isBuilding) {
      throw new BadRequestException('No completed building on this field');
    }
    if (field.maxIntegrity <= 0 || field.integrity >= field.maxIntegrity) {
      throw new BadRequestException('Building is not damaged');
    }
    this.assertOrbitAllowed(colony, field, 'repair orbital buildings');

    const repairPlan = this.buildingManagementService.calculateRepairPlan(
      colony,
      field,
      { checkStorageAvailability: false },
    );
    if (!repairPlan.repairable) {
      throw new BadRequestException(
        repairPlan.reason ?? 'Building is not repairable',
      );
    }
    await this.deductBuildCosts(colony, repairPlan.costs);

    deductColonyEnergy(colony, repairPlan.energyCost);
    await this.colonyRepo.save(colony);

    this.buildingLifecycleService.repairBuilding(field);
    const saved = await this.fieldRepo.save(field);
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId,
      type: ColonyEventType.BUILDING_REPAIRED,
      severity: ColonyEventSeverity.INFO,
      message: `${repairPlan.buildingName} auf Feld ${field.fieldIndex} wurde repariert.`,
      payload: { fieldIndex: field.fieldIndex, buildingId: field.buildingId },
    });
    return saved;
  }

  async getBuildingRepairPreview(
    colonyId: number,
    userId: number,
    fieldIndexes?: number[],
  ) {
    const colony = await this.findOne(colonyId, userId);
    return this.buildingManagementService.getRepairPreview(
      colony,
      fieldIndexes,
    );
  }

  async repairDamagedBuildings(
    colonyId: number,
    userId: number,
    fieldIndexes?: number[],
  ) {
    const colony = await this.findOne(colonyId, userId);
    const result = await this.buildingManagementService.repairDamagedBuildings(
      colony,
      fieldIndexes,
    );
    await this.colonyRepo.save(colony);
    await this.colonyEventService.createActionEvent({
      colonyId: colony.id,
      userId,
      type: ColonyEventType.BUILDINGS_REPAIRED,
      severity:
        result.skipped.length > 0
          ? ColonyEventSeverity.WARNING
          : ColonyEventSeverity.INFO,
      message: `${result.repaired.length} Gebäude repariert, ${result.skipped.length} übersprungen.`,
      payload: result as unknown as Record<string, unknown>,
    });
    return result;
  }

  async validateTerraforming(userId: number, field: ColonyField, terraformingId: string) {
    if (field.buildingId || field.isBuilding) {
      throw new BadRequestException('Cannot terraform a field with a building');
    }
    if (field.terraformingId) {
      throw new BadRequestException('Field is already being terraformed');
    }
    if (field.domeFinishesAt && !field.hasDome) {
      throw new BadRequestException(
        'Cannot terraform a field while its dome is being built',
      );
    }

    const selectedTerraforming = this.gameData.getTerraforming(terraformingId);
    if (
      !selectedTerraforming ||
      !this.getFieldIdentityCandidates(field).includes(
        selectedTerraforming.fromFieldType,
      )
    ) {
      throw new BadRequestException('Invalid terraforming option');
    }
    const terraforming =
      this.gameData
        .getTerraformingForFieldType(field.terrainTileId ?? field.fieldType)
        .find(
          (option) =>
            this.normalizeTerraformingTarget(option.toFieldType) ===
            this.normalizeTerraformingTarget(selectedTerraforming.toFieldType),
        ) ?? selectedTerraforming;
    if (terraforming && (terraforming.researchId != null || terraforming.researchRequirements?.length)) {
      const hasResearch = await this.unlockResolver.hasResearchRequirement(userId, terraforming);
      if (!hasResearch) {
        throw new BadRequestException(
          `Research required: ${terraforming.researchId}`,
        );
      }
    }
    return terraforming;
  }

  async terraformField(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    terraformingId: string,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    const terraforming = await this.validateTerraforming(userId, field, terraformingId);
    const changeable = getColonyChangeable(colony);
    if (terraforming.energyCost > changeable.energy) {
      throw new BadRequestException(
        `Not enough energy: need ${terraforming.energyCost}, have ${changeable.energy}`,
      );
    }

    await this.deductBuildCosts(colony, terraforming.costs);
    deductColonyEnergy(colony, terraforming.energyCost);
    field.terraformingId = terraforming.id;
    field.terraformingFinishesAt = this.timing.dateAfterScaledSeconds(
      terraforming.duration * (await this.timing.colonyWorkTimeFactor(userId)),
    );
    await this.colonyRepo.save(colony);
    return this.fieldRepo.save(field);
  }

  /**
   * Kuppel ueber einem geraeumten Krater. Liegt als Overlay ueber Feld und
   * Gebaeude, das Feld bleibt waehrenddessen normal nutzbar.
   */
  async buildDome(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    if (!isDomeTerrainTile(field.terrainTileId)) {
      throw new BadRequestException('A dome cannot be built on this terrain');
    }
    if (field.hasDome || field.domeFinishesAt) {
      throw new BadRequestException('This field already has a dome');
    }
    if (field.terraformingId) {
      throw new BadRequestException(
        'Cannot build a dome on a field being terraformed',
      );
    }

    await this.deductBuildCosts(colony, [...DOME_COSTS]);
    await this.colonyRepo.save(colony);
    field.domeFinishesAt =
      this.timing.dateAfterScaledSeconds(DOME_BUILD_SECONDS);
    return this.fieldRepo.save(field);
  }

  /** Repariert ein abgestuerztes Wrack (Kategorie "wrack"); Ergebnis: Schiff im Inventar. */
  async repairWreck(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    if (!isWreckColonyField(this.gameData, field)) {
      throw new BadRequestException('This field is not a wreck');
    }
    if (field.wreckRepaired || field.wreckRepairFinishesAt) {
      throw new BadRequestException('This wreck is already repaired');
    }

    const plan = colonyWreckRepairPlan(this.gameData, colony, field);
    await this.deductBuildCosts(colony, plan.costs);
    await this.colonyRepo.save(colony);
    field.wreckRepairFinishesAt = this.timing.dateAfterScaledMinutes(
      plan.durationMinutes,
    );
    return this.fieldRepo.save(field);
  }

  async validateUpgrade(colony: Colony, userId: number, field: ColonyField, upgradeId: number, userColonies?: Colony[]) {
    if (!field.buildingId || field.isBuilding) {
      throw new BadRequestException('No completed building on this field');
    }

    this.assertOrbitAllowed(colony, field, 'upgrade orbital buildings');

    const upgrade = this.gameData.getBuildingUpgrade(upgradeId);
    if (!upgrade || upgrade.fromBuildingId !== field.buildingId) {
      throw new BadRequestException('Invalid building upgrade');
    }
    if (upgrade && (upgrade.researchId != null || upgrade.researchRequirements?.length)) {
      const hasResearch = await this.unlockResolver.hasResearchRequirement(userId, upgrade);
      if (!hasResearch) {
        throw new BadRequestException(
          `Research required: ${upgrade.researchId}`,
        );
      }
    }

    const currentDefinition = this.gameData.getBuilding(field.buildingId);
    const targetDefinition = this.gameData.getBuilding(upgrade.toBuildingId);
    if (!currentDefinition || !targetDefinition) {
      throw new BadRequestException('Unknown building upgrade target');
    }
    const context = { ...colony, fields: colony.fields.filter((entry) => entry.id !== field.id) };
    const simulated = userColonies?.map((entry) => entry === colony ? context : entry);
    await this.validateBuildPlacement(context, userId, field, targetDefinition.id, undefined, { upgrade: true, userColonies: simulated });
    return { upgrade, currentDefinition, targetDefinition };
  }

  async upgradeBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    upgradeId: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    const { upgrade, currentDefinition, targetDefinition } = await this.validateUpgrade(colony, userId, field, upgradeId);
    const changeable = getColonyChangeable(colony);
    if (upgrade.energyCost > changeable.energy) {
      throw new BadRequestException(
        `Not enough energy: need ${upgrade.energyCost}, have ${changeable.energy}`,
      );
    }

    await this.deductBuildCosts(colony, upgrade.costs);
    deductColonyEnergy(colony, upgrade.energyCost);

    const wasActive = field.isActive;
    if (wasActive) {
      await this.buildingLifecycleService.deactivateBuilding(
        colony,
        field,
        currentDefinition,
      );
      await this.deactivateDependentBuildings(
        colony,
        currentDefinition,
        undefined,
        field.id,
      );
    }

    field.activateAfterBuild = wasActive;
    field.reactivateAfterUpgrade = null;
    this.buildingLifecycleService.prepareBuildJob(
      field,
      upgrade.toBuildingId,
      targetDefinition.costs.buildTime,
      true,
      await this.timing.colonyWorkTimeFactor(colony.userId),
    );
    field.activateAfterBuild = wasActive;
    await this.colonyRepo.save(colony);
    return this.fieldRepo.save(field);
  }

  /** One conditional update, so a concurrent minute-tick completion cannot be overwritten. */
  async setActivateAfterBuild(
    colonyId: number,
    userId: number,
    fieldIndex: number,
    activateAfterBuild: boolean,
  ): Promise<void> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    const result = await this.fieldRepo.update(
      { id: field.id, isBuilding: true },
      { activateAfterBuild },
    );
    if (!result.affected) {
      throw new BadRequestException('Auf diesem Feld wird nicht gebaut');
    }
  }

  async toggleBuilding(
    colonyId: number,
    userId: number,
    fieldIndex: number,
  ): Promise<ColonyField> {
    const colony = await this.findOne(colonyId, userId);
    const field = colony.fields.find((f) => f.fieldIndex === fieldIndex);
    if (!field) throw new NotFoundException('Field not found');
    if (!field.buildingId || field.isBuilding) {
      throw new BadRequestException('No completed building on this field');
    }
    if (this.isHeadquartersField(field)) {
      throw new BadRequestException('Cannot deactivate headquarters');
    }

    const definition = this.gameData.getBuilding(field.buildingId);
    if (!definition) {
      throw new BadRequestException('Unknown building');
    }

    if (field.isActive) {
      await this.buildingLifecycleService.deactivateBuilding(
        colony,
        field,
        definition,
      );
      await this.deactivateDependentBuildings(colony, definition);
      return field;
    } else {
      this.assertCanActivateBuilding(colony, field, definition);

      return this.buildingLifecycleService.activateBuilding(
        colony,
        field,
        definition,
      );
    }
  }

  private assertOrbitAllowed(
    colony: Colony,
    field: ColonyField,
    action: string,
  ): void {
    if (this.isOrbitField(field) && colony.stats?.isBlockaded) {
      throw new BadRequestException(
        `Cannot ${action} while colony is blockaded`,
      );
    }
  }

  private isOrbitField(field: ColonyField): boolean {
    return field.layer === 'ORBIT' || this.gameData.getSurfaceCatalog().tiles.get(String(field.fieldType))?.layer === 'ORBIT';
  }

  isHeadquartersField(field: ColonyField): boolean {
    return (
      !!field.buildingId && this.headquartersBuildingIds.has(field.buildingId)
    );
  }
}
