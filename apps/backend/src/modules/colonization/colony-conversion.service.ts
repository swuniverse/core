import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  applyBonusMarkerYield,
  type ColonyConversionBuildingDto,
  type ColonyConversionDto,
  type ColonyConversionPreviewDto,
  type ColonyConversionZoneDto,
} from '@swuniverse/shared';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { BuildingLifecycleService } from '../colony/building-lifecycle.service';
import { ColonyConstructionService } from '../colony/colony-construction.service';
import { ColonySeedService } from '../colony/colony-seed.service';
import {
  ColonyStatsService,
  setColonyMaxPopulation,
  setColonyPopulationParts,
} from '../colony/colony-stats.service';
import { ColonyStorageService } from '../colony/colony-storage.service';
import { COLONY_BUILDING_ID_SETS } from '../colony/colony.constants';
import { isWreckColonyField } from '../colony/wreck-repair';
import { BuildingDef, GameDataService } from '../game-data/game-data.service';
import { ColonyEventService } from '../messaging/colony-event.service';
import {
  ColonyEventSeverity,
  ColonyEventType,
} from '../messaging/colony-event.types';
import {
  CelestialObject,
  CelestialObjectType,
} from '../starmap/entities/celestial-object.entity';
import {
  findArchetypeBySwuClassId,
  foundSwuColony,
  getColonizationProposals,
} from '../starmap/generator/swu-archetype-registry';
import {
  resolveSwuInstance,
  type SwuZoneSlot,
} from '../starmap/generator/swu-planet-archetypes.generator';
import { solarOutputTJ } from '../starmap/generator/swu-solar';
import { convertObjectToSwu } from '../starmap/generator/swu-stu-class-mapping';
import { planBuildingPlacement, planSurfacePlacement } from './colony-conversion.planner';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import { ColonizationService } from './colonization.service';

const MOON_ORBIT_WIDTH = 7;

/**
 * Umwandlung einer alten STU-Kolonie (ohne swuZoneSlot) in eine SWU-Kolonie:
 * neue Oberflaeche der gewaehlten Zone, Gebaeude werden umgesetzt, was nirgends
 * passt wird mit vollen Baukosten erstattet. Vorschau und Ausfuehrung rechnen
 * mit demselben deterministischen Plan.
 */
@Injectable()
export class ColonyConversionService {
  private readonly logger = new Logger(ColonyConversionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly colonization: ColonizationService,
    private readonly seed: ColonySeedService,
    private readonly construction: ColonyConstructionService,
    private readonly stats: ColonyStatsService,
    private readonly storage: ColonyStorageService,
    private readonly lifecycle: BuildingLifecycleService,
    private readonly events: ColonyEventService,
    private readonly unlocks: UnlockResolverService,
  ) {}

  async describe(
    userId: number,
    colonyId: number,
    zoneSlot?: number,
  ): Promise<ColonyConversionDto> {
    const colony = await this.load(this.dataSource.manager, userId, colonyId);
    const target = this.target(colony);
    if (typeof target === 'string')
      return { eligible: false, reason: target, archetype: null, zones: [], preview: null };
    const zones = await this.zones(userId, target.object);
    const blocked = this.blockedReason(colony);
    let preview: ColonyConversionPreviewDto | null = null;
    if (zoneSlot != null) {
      this.assertZone(zones, zoneSlot);
      preview = (await this.plan(userId, colony, target.object, zoneSlot as SwuZoneSlot)).preview;
    }
    return {
      eligible: blocked == null,
      reason: blocked,
      archetype: target.archetype.typeName,
      zones,
      preview,
    };
  }

  async convert(
    userId: number,
    colonyId: number,
    zoneSlot: number,
  ): Promise<ColonyConversionPreviewDto> {
    const done = await this.dataSource.transaction(async (manager) => {
      await manager.findOne(Colony, {
        where: { id: colonyId },
        lock: { mode: 'pessimistic_write' },
      });
      await manager.findOne(ColonyChangeable, {
        where: { colonyId },
        lock: { mode: 'pessimistic_write' },
      });
      const colony = await this.load(manager, userId, colonyId);
      const target = this.target(colony);
      if (typeof target === 'string') throw new BadRequestException(target);
      const blocked = this.blockedReason(colony);
      if (blocked) throw new BadRequestException(blocked);
      this.assertZone(await this.zones(userId, target.object), zoneSlot);
      const plan = await this.plan(userId, colony, target.object, zoneSlot as SwuZoneSlot);
      if (!plan.preview.possible)
        throw new BadRequestException(
          'In dieser Zone findet die Kommandozentrale kein Feld',
        );
      await this.apply(manager, colony, target.object, zoneSlot as SwuZoneSlot, plan);
      return { colony, plan };
    });

    // Aussenwirkungen erst nach dem Commit: Vorkommen, Werft-/Fabrikauftraege, Ereignis.
    const { colony, plan } = done;
    const owned = colony as Colony & { userId: number };
    await this.seed.createInitialDepositMining(owned, colony.celestialObject);
    // Auftraege nur stornieren, wenn kein umgesetztes Gebaeude die Funktion weiter anbietet.
    const remaining = new Set(
      plan.fields.flatMap((field) =>
        field.buildingId ? this.gameData.getBuildingFunctions(field.buildingId) : [],
      ),
    );
    for (const removed of plan.removed) {
      if (this.gameData.getBuildingFunctions(removed.definition.id).some((id) => remaining.has(id)))
        continue;
      try {
        await this.lifecycle.destructBuilding(colony, removed.field, removed.definition);
      } catch (error) {
        this.logger.error(`Aufräumen nach Umwandlung, Kolonie ${colonyId}: ${String(error)}`);
      }
    }
    await this.events.createActionEvent({
      colonyId,
      userId,
      type: ColonyEventType.COLONY_FOUNDED,
      severity: ColonyEventSeverity.INFO,
      message: `${colony.name} wurde in eine SWU-Kolonie umgewandelt.`,
      payload: { converted: true, zoneSlot, refunds: plan.preview.refunds },
    });
    return plan.preview;
  }

  private async load(
    manager: EntityManager,
    userId: number,
    colonyId: number,
  ): Promise<Colony> {
    const colony = await manager.findOne(Colony, {
      where: { id: colonyId, userId, isAbandoned: false },
      relations: {
        fields: true,
        changeable: true,
        celestialObject: { starSystem: true },
      },
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    colony.fields.sort((a, b) => a.fieldIndex - b.fieldIndex);
    return colony;
  }

  /** Planet als SWU-Objekt (Kopie, noch ungespeichert) oder der Grund, warum es nicht geht. */
  private target(colony: Colony) {
    if (colony.swuZoneSlot != null) return 'Die Kolonie ist bereits eine SWU-Kolonie';
    const original = colony.celestialObject;
    if (!original || original.objectType === CelestialObjectType.ASTEROID)
      return 'Nur Planeten- und Mondkolonien können umgewandelt werden';
    const object = Object.assign(new CelestialObject(), original);
    let archetype = object.classId != null ? findArchetypeBySwuClassId(object.classId) : null;
    if (!archetype && convertObjectToSwu(object, this.gameData.getSurfaceCatalog()))
      archetype = findArchetypeBySwuClassId(object.classId!);
    if (!archetype) return 'Für diese Planetenklasse gibt es keine SWU-Entsprechung';
    return { object, archetype };
  }

  private blockedReason(colony: Colony): string | null {
    if (colony.changeable?.isBlockaded) return 'Die Kolonie wird blockiert';
    const busy = colony.fields.some(
      (field) =>
        field.isBuilding ||
        field.terraformingId != null ||
        (field.domeFinishesAt != null && !field.hasDome),
    );
    return busy ? 'Warte, bis Bau, Terraforming und Kuppelbau abgeschlossen sind' : null;
  }

  private assertZone(zones: ColonyConversionZoneDto[], zoneSlot: number) {
    if (!zones.some((zone) => zone.zoneSlot === zoneSlot && zone.colonizable))
      throw new BadRequestException('Gewählte Zone ist nicht kolonisierbar');
  }

  private async zones(
    userId: number,
    object: CelestialObject,
  ): Promise<ColonyConversionZoneDto[]> {
    const archetype = findArchetypeBySwuClassId(object.classId!)!;
    const instance = resolveSwuInstance(object);
    const isMoon = object.objectType === CelestialObjectType.MOON;
    return getColonizationProposals(archetype, instance.rotation, {
      seed: `colony-${userId}-${object.id}`,
      bodyFeature: instance.bodyFeature,
      orbitDistance: await this.colonization.computeSwuOrbitDistance(object),
      classify: (tile) => this.gameData.getCategoriesForTerrainTile(tile),
    }).map((proposal) => ({
      zoneSlot: proposal.zoneSlot,
      label: proposal.label,
      primaryBiome: proposal.primaryBiome,
      secondaryBiome: proposal.secondaryBiome,
      temperatureRangeK: proposal.temperatureRangeK,
      solarOutputTJ: proposal.solarOutputTJ,
      colonizable: proposal.colonizable,
      ores: proposal.colonizable
        ? this.colonization
            .getSwuZoneOres(
              archetype,
              proposal.zoneSlot,
              instance.rotation,
              instance.bodyFeature,
              isMoon,
              proposal.bonusMarkers.filter((marker) => marker.type === 'KYBER').length,
            )
            .map(({ name, sources }) => ({ name, sources }))
        : [],
    }));
  }

  private async plan(
    userId: number,
    colony: Colony,
    object: CelestialObject,
    zoneSlot: SwuZoneSlot,
  ) {
    const archetype = findArchetypeBySwuClassId(object.classId!)!;
    const instance = resolveSwuInstance(object);
    const isMoon = object.objectType === CelestialObjectType.MOON;
    const founded = foundSwuColony(
      archetype,
      instance.rotation,
      instance.bodyFeature,
      zoneSlot,
      `colony-${userId}-${object.id}`,
      (tile) => this.gameData.getCategoriesForTerrainTile(tile),
      isMoon ? MOON_ORBIT_WIDTH : undefined,
    );
    const solar = solarOutputTJ(
      await this.colonization.computeSwuOrbitDistance(object),
      zoneSlot,
      instance.rotation,
      archetype.typeId,
      archetype.variant,
    );
    const fields = this.seed.flattenSwuFoundedColony(founded, !isMoon).map(
      (field) =>
        ({
          ...field,
          id: -field.fieldIndex - 1,
          colonyId: colony.id,
          bonusMarker: field.bonusMarker ?? null,
          buildingId: null,
          isBuilding: false,
          isActive: true,
          hasDome: false,
          integrity: 0,
          maxIntegrity: 0,
        }) as ColonyField,
    );
    const converted = {
      ...colony,
      celestialObject: object,
      swuZoneSlot: zoneSlot,
      solarOutputTJ: solar,
      fields,
    } as Colony;

    const built = colony.fields.filter((field) => field.buildingId != null);
    const catalog = this.catalogLookups();
    const definitions = built.map((field) => catalog.standing(field.buildingId!));
    const buildings = built.map((field, index) => ({
      buildingId: index,
      layer: field.layer,
      isHeadquarters: COLONY_BUILDING_ID_SETS.HEADQUARTERS.has(definitions[index].id),
    }));
    const fits = (index: number, field: ColonyField) =>
      this.fits(converted, catalog, definitions[index], field, built[index].hasDome);
    // Ohne Untergrund-Wissen ist der Untergrund gesperrt, dort waeren die Gebaeude unerreichbar.
    const underground = await this.unlocks.hasTechByName(userId, 'Untergrund-Wissen');
    const placement = planBuildingPlacement(
      buildings,
      (fields as Array<ColonyField & { layer: string }>).filter((field) => underground || field.layer !== 'UNDERGROUND'),
      fits,
      (index, field) => {
        const definition = definitions[index];
        const boosted = applyBonusMarkerYield(definition, field.bonusMarker);
        return JSON.stringify(boosted) !== JSON.stringify(definition);
      },
    );

    // Was oben keinen Platz hat, bekommt ein geebnetes Feld, statt abgerissen zu werden.
    const unplaced = buildings.filter((_, index) => placement[index] == null);
    this.surfaceSpots(unplaced, fields.filter((field) => !placement.includes(field.fieldIndex)), fits).forEach((spot, at) => {
      if (!spot) return;
      placement[unplaced[at].buildingId] = spot.fieldIndex;
      if (spot.terrainTileId) fields.find((field) => field.fieldIndex === spot.fieldIndex)!.terrainTileId = spot.terrainTileId;
    });

    const removed: Array<{ field: ColonyField; definition: BuildingDef }> = [];
    const kept: BuildingDef[] = [];
    const refunds = new Map<number, number>();
    let headquartersLost = false;
    built.forEach((old, index) => {
      const definition = definitions[index];
      const fieldIndex = placement[index];
      if (fieldIndex == null) {
        removed.push({ field: old, definition });
        headquartersLost ||= COLONY_BUILDING_ID_SETS.HEADQUARTERS.has(definition.id);
        for (const cost of catalog.totalCosts(definition.id))
          refunds.set(cost.commodityId, (refunds.get(cost.commodityId) ?? 0) + cost.amount);
        return;
      }
      kept.push(definition);
      Object.assign(fields.find((field) => field.fieldIndex === fieldIndex)!, {
        buildingId: definition.id,
        isActive: old.isActive,
        integrity: old.integrity,
        maxIntegrity: old.maxIntegrity,
        buildProgress: old.buildProgress,
        activateAfterBuild: old.activateAfterBuild,
        hasDome: old.hasDome,
      });
    });

    const before = this.stats.calculateSummary(colony);
    const after = this.stats.calculateSummary(converted);
    const preview: ColonyConversionPreviewDto = {
      zoneSlot,
      possible: !headquartersLost,
      surfaceWidth: founded.surface[0]?.length ?? 10,
      fields: fields.map((field) => ({
        fieldIndex: field.fieldIndex,
        layer: field.layer!,
        terrainTileId: field.terrainTileId!,
        bonusMarker: field.bonusMarker,
        buildingId: field.buildingId,
        buildingName: field.buildingId
          ? (this.gameData.getBuilding(field.buildingId)?.name ?? null)
          : null,
      })),
      kept: this.countByName(kept),
      refunded: this.countByName(removed.map((entry) => entry.definition)),
      refunds: [...refunds].map(([commodityId, amount]) => ({
        commodityId,
        amount,
        name: this.gameData.getCommodity(commodityId)?.name ?? `Ware #${commodityId}`,
      })),
      energy: { before: before.energyDelta, after: after.energyDelta },
      housing: {
        before: Math.round(before.housingBonus),
        after: Math.round(after.housingBonus),
      },
    };
    return { preview, fields, removed, solar, converted };
  }

  private surfaceSpots(
    buildings: Parameters<typeof planSurfacePlacement>[0],
    freeFields: ColonyField[],
    fits: (index: number, field: ColonyField) => boolean,
  ) {
    return planSurfacePlacement(buildings, freeFields as Array<ColonyField & { layer: string }>, fits, {
      next: (tile) =>
        this.gameData
          .getTerraformingForFieldType(tile)
          .filter((rule) => !rule.condition && rule.autoAfterTicks == null)
          .map((rule) => rule.toFieldType),
      categories: (tile) => this.gameData.getCategoriesForTerrainTile(tile),
    });
  }

  /**
   * Earlier conversions put buildings underground, also for players who have that layer still locked. Moves them to the
   * surface; terrain is levelled for free where needed. A building without any possible field stays and keeps working.
   */
  async raiseUndergroundBuildings(): Promise<{ raised: number; left: number }> {
    const colonies: Array<{ id: number; userId: number }> = await this.dataSource.query(
      `SELECT c.id, c."userId" FROM colonies c
        WHERE c."swuZoneSlot" IS NOT NULL AND c."userId" IS NOT NULL AND c."isAbandoned" = false
          AND EXISTS (SELECT 1 FROM colony_fields f
                       WHERE f."colonyId" = c.id AND f.layer = 'UNDERGROUND' AND f."buildingId" IS NOT NULL)
        ORDER BY c.id`);
    const total = { raised: 0, left: 0 };
    for (const { id, userId } of colonies) {
      if (await this.unlocks.hasTechByName(userId, 'Untergrund-Wissen')) continue;
      try {
        const names = await this.dataSource.transaction((manager) => this.raiseColony(manager, userId, id, total));
        if (names.length)
          await this.events.createActionEvent({
            colonyId: id,
            userId,
            type: ColonyEventType.COLONY_FOUNDED,
            severity: ColonyEventSeverity.INFO,
            message: `Aus dem gesperrten Untergrund an die Oberfläche verlegt: ${names.join(', ')}`,
            payload: { raised: names.length },
          });
      } catch (error) {
        this.logger.error(`Gebäude aus dem Untergrund holen, Kolonie ${id}: ${String(error)}`);
      }
    }
    return total;
  }

  private async raiseColony(
    manager: EntityManager,
    userId: number,
    colonyId: number,
    total: { raised: number; left: number },
  ): Promise<string[]> {
    const lock = { mode: 'pessimistic_write' as const };
    await manager.findOne(Colony, { where: { id: colonyId }, lock });
    await manager.findOne(ColonyChangeable, { where: { colonyId }, lock });
    const colony = await this.load(manager, userId, colonyId);
    const catalog = this.catalogLookups();
    const sources = colony.fields.filter(
      (field) => field.layer === 'UNDERGROUND' && field.buildingId != null && !field.isBuilding,
    );
    const free = colony.fields.filter(
      (field) =>
        field.buildingId == null &&
        !field.isBuilding &&
        field.terraformingId == null &&
        field.domeFinishesAt == null &&
        !isWreckColonyField(this.gameData, field),
    );
    const definitions = sources.map((field) => catalog.definition(field.buildingId!));
    const spots = this.surfaceSpots(
      sources.map((_, index) => ({ buildingId: index, layer: 'SURFACE', isHeadquarters: false })),
      free,
      (index, field) => this.fits(colony, catalog, definitions[index], field, field.hasDome),
    );
    const names: string[] = [];
    for (const [index, spot] of spots.entries()) {
      if (!spot) continue;
      const { id: sourceId, buildingId, isActive, integrity, maxIntegrity, buildProgress, activateAfterBuild } = sources[index];
      const target = free.find((field) => field.fieldIndex === spot.fieldIndex)!;
      await manager.update(ColonyField, target.id, {
        buildingId, isActive, integrity, maxIntegrity, buildProgress, activateAfterBuild,
        ...(spot.terrainTileId ? { terrainTileId: spot.terrainTileId } : {}),
      });
      await manager.update(ColonyField, sourceId, {
        buildingId: null, isActive: true, integrity: 0, maxIntegrity: 0, buildProgress: 0,
      });
      names.push(definitions[index].name);
    }
    total.raised += names.length;
    total.left += sources.length - names.length;
    return names;
  }

  private fits(
    colony: Colony,
    catalog: ReturnType<ColonyConversionService['catalogLookups']>,
    definition: BuildingDef,
    field: ColonyField,
    domed: boolean,
  ): boolean {
    const target = { ...field, hasDome: domed } as ColonyField;
    // Die Zentrale darf wie bei der Gruendung auf jedes "standard"-Feld.
    if (
      COLONY_BUILDING_ID_SETS.HEADQUARTERS.has(definition.id) &&
      field.layer === 'SURFACE' &&
      this.gameData.getCategoriesForTerrainTile(field.terrainTileId!).includes('standard')
    )
      return true;
    return this.construction.canStand(
      colony,
      { ...definition, allowedFieldTypes: catalog.allowedFieldTypes(definition.id) },
      target,
    );
  }

  private catalogLookups() {
    const all = this.gameData.getAllBuildings();
    const baseOfVariant = new Map<number, number>();
    const upgradeInto = new Map<number, { from: number; costs: Array<{ commodityId: number; amount: number }> }>();
    for (const building of all) {
      for (const alternative of building.fieldAlternatives ?? []) {
        if (alternative.alternateBuildingId !== building.id)
          baseOfVariant.set(alternative.alternateBuildingId, building.id);
      }
      for (const upgrade of this.gameData.getBuildingUpgradesForBuilding(building.id)) {
        if (!upgrade.downgrade && !upgradeInto.has(upgrade.toBuildingId))
          upgradeInto.set(upgrade.toBuildingId, { from: building.id, costs: upgrade.costs });
      }
    }
    const definition = (id: number): BuildingDef => {
      const found = this.gameData.getBuilding(id);
      if (!found) throw new BadRequestException(`Unbekanntes Gebäude ${id}`);
      return found;
    };
    const hasCategory = (id: number) =>
      definition(id).allowedFieldTypes.some((type) => typeof type === 'string');
    /** Ausbaustufen ohne eigene Feldregel erben die ihres Ausgangsgebaeudes. */
    const allowedFieldTypes = (id: number): Array<number | string> => {
      const seen = new Set<number>();
      let current = id;
      while (!hasCategory(current) && upgradeInto.has(current) && !seen.has(current)) {
        seen.add(current);
        current = upgradeInto.get(current)!.from;
      }
      return definition(current).allowedFieldTypes;
    };
    /** STU-Feldvarianten ohne eigene SWU-Regel fallen auf ihr Basisgebaeude zurueck. */
    const standing = (id: number): BuildingDef =>
      definition(!hasCategory(id) && baseOfVariant.has(id) ? baseOfVariant.get(id)! : id);
    const totalCosts = (id: number) => {
      const costs: Array<{ commodityId: number; amount: number }> = [];
      const seen = new Set<number>();
      let current = id;
      while (upgradeInto.has(current) && !seen.has(current)) {
        seen.add(current);
        costs.push(...upgradeInto.get(current)!.costs);
        current = upgradeInto.get(current)!.from;
      }
      return [...costs, ...(definition(current).resourceCosts ?? [])];
    };
    return { definition, allowedFieldTypes, standing, totalCosts };
  }

  private countByName(definitions: BuildingDef[]): ColonyConversionBuildingDto[] {
    const counts = new Map<string, number>();
    for (const { name } of definitions) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts].map(([name, count]) => ({ name, count }));
  }

  private async apply(
    manager: EntityManager,
    colony: Colony,
    object: CelestialObject,
    zoneSlot: SwuZoneSlot,
    plan: Awaited<ReturnType<ColonyConversionService['plan']>>,
  ): Promise<void> {
    const original = colony.celestialObject!;
    await manager.query(
      `INSERT INTO "colony_conversion_backups" ("colonyId", "data") VALUES ($1, $2)`,
      [
        colony.id,
        JSON.stringify({
          colonyClassId: colony.colonyClassId,
          surfaceMask: colony.surfaceMask,
          surfaceWidth: colony.surfaceWidth,
          rotationFactor: colony.rotationFactor,
          object: {
            classId: original.classId,
            originalClassId: original.originalClassId,
            name: original.name,
          },
          fields: colony.fields,
        }),
      ],
    );
    await manager.save(CelestialObject, object);
    colony.celestialObject = object;

    await manager.delete(ColonyField, { colonyId: colony.id });
    const rows = plan.fields.map((field) => {
      const { id: _previewId, ...row } = field;
      return manager.create(ColonyField, row);
    });
    await manager.save(ColonyField, rows);

    colony.swuZoneSlot = zoneSlot;
    colony.solarOutputTJ = plan.solar;
    colony.colonyClassId = this.seed.resolveCatalogColonyClass(object);
    colony.fields = rows;

    // Arbeiter und Wohnraum wie im Korrekturlauf neu ableiten.
    const summary = this.stats.calculateSummary(colony);
    const changeable = colony.changeable!;
    const population = changeable.workers + changeable.workless;
    setColonyPopulationParts(colony, summary.workersUsed, population - summary.workersUsed);
    setColonyMaxPopulation(colony, Math.round(summary.housingBonus));
    await manager.save(ColonyChangeable, changeable);

    await manager.update(Colony, colony.id, {
      swuZoneSlot: zoneSlot,
      solarOutputTJ: plan.solar,
      colonyClassId: colony.colonyClassId,
      surfaceWidth: plan.preview.surfaceWidth,
      rotationFactor: 1,
      surfaceMask: Buffer.from(
        JSON.stringify(
          rows.map(({ fieldIndex, fieldType, terrainTileId, layer }) => ({
            fieldIndex,
            fieldType,
            terrainTileId,
            layer,
          })),
        ),
      ).toString('base64'),
      population: colony.population,
      populationMax: colony.populationMax,
    });

    // Erstattung darf ueber die Lagergrenze hinausgehen, sonst ginge sie verloren.
    for (const refund of plan.preview.refunds) {
      await this.storage.upperStorage(
        colony,
        refund.commodityId,
        refund.amount,
        Number.MAX_SAFE_INTEGER,
        manager,
      );
    }
  }
}
