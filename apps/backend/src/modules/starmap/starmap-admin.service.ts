import { nebulaVisualForField } from './nebula-generation';
import { isStuClassColonizable } from './generator/stu-class-colonizable';
import { asteroidClassIdForFieldTypeKey } from './asteroid-field-type';
import {
  TACTICAL_CANON_NAMES,
  pickTacticalSystemNames,
} from './tactical-system-names';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import {
  STARMAP_SYSTEM_TYPE_OPTIONS,
  SYSTEM_TYPE_DEFINITIONS,
  SYSTEM_TYPE_BY_ID,
  RARITY_WEIGHTS,
  type StarmapSystemTypeOption,
} from './starmap-system-types';
import { Layer } from './entities/layer.entity';
import { GalaxyField, FactionZone } from './entities/galaxy-field.entity';
import { GalaxyFieldType } from './entities/galaxy-field-type.entity';
import { StarSystem } from './entities/star-system.entity';
import { SystemField } from './entities/system-field.entity';
import {
  CelestialObject,
  CelestialObjectType,
} from './entities/celestial-object.entity';
import { purgeColonies } from '../colony/colony-purge';
import { DEFAULT_FIELD_STOCK } from '../spacecraft/resource-collection-state';
import {
  convertObjectToSwu,
  getMappedStuClassIds,
  stripSwuNameSuffix,
} from './generator/swu-stu-class-mapping';
import { MapRegion } from './entities/map-region.entity';
import { BorderType } from './entities/border-type.entity';
import { HyperspaceRoute } from './entities/hyperspace-route.entity';
import { HyperspaceRouteSegment } from './entities/hyperspace-route-segment.entity';
import { Wormhole } from './entities/wormhole.entity';
import {
  STAR_WARS_HYPERSPACE_ROUTES,
  STAR_WARS_LANDMARKS,
  type StarWarsHyperspaceRouteSegmentPreset,
  type StarWarsLandmarkPresetEntry,
} from './presets/star-wars-landmarks';
import type {
  ApplyStarWarsPresetOptionsDto,
  ApplyStarWarsPresetResultDto,
  DefaultStarWarsGalaxySeedResultDto,
  StarmapBorderTypeDto,
  StarmapBulkEditFieldsDto,
  StarmapCelestialObjectDto,
  StarmapUpdateCelestialObjectDto,
  StarmapCreateBorderTypeDto,
  StarmapCreateLayerDto,
  StarmapCreateMapRegionDto,
  StarmapCreateSystemDto,
  StarmapFieldTypeDto,
  StarmapFillSectorDto,
  StarmapGalaxyFieldDto,
  StarmapInitializeGridDto,
  StarmapLayerDto,
  StarmapLayerOverviewDto,
  StarmapMapRegionDto,
  StarmapOperationResultDto,
  StarmapGenerateTacticalGalaxyDto,
  StarmapGenerateTacticalGalaxyResultDto,
  StarmapWorldResetTacticalDto,
  StarmapWorldResetTacticalResultDto,
  StarmapRegenerateSystemDto,
  StarmapSectorOverviewEntry,
  StarmapSetEmptyToStuResultDto,
  StarmapResetUninhabitedResultDto,
  StarmapSetEmptyToSwuResultDto,
  StarmapSystemFieldDto,
  StarmapSystemListItemDto,
  StarmapUpdateBorderTypeDto,
  StarmapUpdateGalaxyFieldDto,
  StarmapUpdateMapRegionDto,
  StarmapUpdateSystemFieldDto,
} from '@swuniverse/shared';
import { StarmapSystemGeneratorService } from './generator/starmap-system-generator.service';
import {
  createSwuTestSystemLayout,
  SWU_TEST_SYSTEM_KEY,
} from './generator/swu-system-generator';
import { ensureLayerSystemsAward } from '../awards/database-category-award';

interface StarWarsSystemCatalogEntry {
  name: string;
  sector: string;
  region: string;
  grid: string;
}

const STAR_WARS_SYSTEM_CATALOG = loadStarWarsSystemCatalog(
  'star-wars-systems.json',
);
const STAR_WARS_FULL_SYSTEM_CATALOG = loadStarWarsSystemCatalog(
  'star-wars-systems.full.json',
);
const STAR_WARS_SYSTEM_CATALOG_BY_KEY = new Map(
  STAR_WARS_SYSTEM_CATALOG.map((entry) => [systemKey(entry.name), entry]),
);

function systemKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function loadStarWarsSystemCatalog(
  fileName: string,
): StarWarsSystemCatalogEntry[] {
  const candidates = [
    join(process.cwd(), 'game-data/starmap', fileName),
    join(process.cwd(), '../../game-data/starmap', fileName),
  ];
  const catalogPath = candidates.find((candidate) => existsSync(candidate));
  if (!catalogPath) return [];
  const parsed = JSON.parse(
    readFileSync(catalogPath, 'utf8'),
  ) as StarWarsSystemCatalogEntry[];
  return parsed.filter(
    (entry) => entry.name && entry.sector && entry.region && entry.grid,
  );
}

const AUTO_SYSTEM_NAMES = [
  'Aldoria',
  'Veloran',
  'Tyris',
  'Nexar',
  'Caelum',
  'Orpheon',
  'Seraphis',
  'Draconis',
  'Erebus',
  'Ilyra',
  'Vorash',
  'Rheon',
  'Talora',
  'Xandor',
  'Meridian',
  'Cyrann',
  'Ophira',
  'Kelaris',
  'Damaris',
  'Solara',
  'Nyris',
  'Altairon',
  'Khepri',
  'Novaris',
  'Asteron',
  'Bellatrix',
  'Dione',
  'Eridani',
  'Hyperion',
  'Jandor',
  'Lyonesse',
  'Myrin',
  'Nemoris',
  'Orionis',
  'Perseon',
  'Quintara',
  'Ravena',
  'Siriath',
  'Talos',
  'Umbriel',
];

type SwuInstanceFields = {
  swuRotation?: 'rotating' | 'tidal-locked' | null;
  swuRing?: boolean;
};

@Injectable()
export class StarmapAdminService {
  constructor(
    @InjectRepository(Layer)
    private readonly layerRepo: Repository<Layer>,
    @InjectRepository(GalaxyField)
    private readonly galaxyFieldRepo: Repository<GalaxyField>,
    @InjectRepository(GalaxyFieldType)
    private readonly fieldTypeRepo: Repository<GalaxyFieldType>,
    @InjectRepository(StarSystem)
    private readonly systemRepo: Repository<StarSystem>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    @InjectRepository(CelestialObject)
    private readonly objectRepo: Repository<CelestialObject>,
    @InjectRepository(MapRegion)
    private readonly regionRepo: Repository<MapRegion>,
    @InjectRepository(BorderType)
    private readonly borderTypeRepo: Repository<BorderType>,
    @InjectRepository(HyperspaceRoute)
    private readonly hyperspaceRouteRepo: Repository<HyperspaceRoute>,
    @InjectRepository(HyperspaceRouteSegment)
    private readonly hyperspaceRouteSegmentRepo: Repository<HyperspaceRouteSegment>,
    private readonly systemGenerator: StarmapSystemGeneratorService,
    private readonly entityManager: EntityManager,
  ) {}

  async ensureDefaultFieldTypes(): Promise<StarmapFieldTypeDto[]> {
    const existing = await this.fieldTypeRepo.find();
    const existingKeys = new Set(existing.map((e) => e.key));

    const defaults = [
      {
        key: 'EMPTY_SPACE',
        name: 'Weltraum',
        passable: true,
        energyCost: 1,
        damage: 0,
        isSystem: false,
        isVisible: true,
        effects: [],
        colorKey: 'space',
      },
      {
        key: 'STAR_SYSTEM',
        name: 'Sternensystem',
        passable: true,
        energyCost: 1,
        damage: 0,
        isSystem: true,
        isVisible: true,
        effects: [],
        colorKey: 'system',
      },
      {
        key: 'STAR_CORE',
        name: 'Sternkern',
        passable: false,
        energyCost: 99,
        damage: 5,
        isSystem: true,
        isVisible: true,
        effects: ['RADIATION'],
        colorKey: 'star-core',
      },
      {
        key: 'PLANET_ORBIT',
        name: 'Planetenorbit',
        passable: true,
        energyCost: 1,
        damage: 0,
        isSystem: true,
        isVisible: true,
        effects: [],
        colorKey: 'planet-orbit',
      },
      {
        key: 'MOON_ORBIT',
        name: 'Mondorbit',
        passable: true,
        energyCost: 1,
        damage: 0,
        isSystem: true,
        isVisible: true,
        effects: [],
        colorKey: 'moon-orbit',
      },
      {
        key: 'ASTEROID_CLUSTER',
        name: 'Asteroidencluster',
        passable: true,
        energyCost: 2,
        damage: 1,
        isSystem: true,
        isVisible: true,
        effects: ['COLLISION_RISK'],
        colorKey: 'asteroid',
      },
      {
        key: 'DEEP_SPACE',
        name: 'Tiefer Weltraum',
        passable: true,
        energyCost: 1,
        damage: 0,
        isSystem: true,
        isVisible: true,
        effects: [],
        colorKey: 'space',
      },
      {
        key: 'NEBULA',
        name: 'Nebel',
        passable: true,
        energyCost: 3,
        damage: 0,
        isSystem: false,
        isVisible: true,
        effects: ['SCAN_PENALTY'],
        colorKey: 'nebula',
      },
      {
        key: 'ASTEROID_FIELD',
        name: 'Asteroidenfeld',
        passable: true,
        energyCost: 2,
        damage: 1,
        isSystem: false,
        isVisible: true,
        effects: ['COLLISION_RISK'],
        colorKey: 'asteroid',
      },
      {
        key: 'BLOCKED',
        name: 'Blockiert',
        passable: false,
        energyCost: 99,
        damage: 0,
        isSystem: false,
        isVisible: true,
        effects: [],
        colorKey: 'blocked',
      },
    ];

    const missing = defaults.filter((entry) => !existingKeys.has(entry.key));
    if (missing.length > 0) {
      await this.fieldTypeRepo.save(
        missing.map((entry) => this.fieldTypeRepo.create({ ...entry, miningResources: entry.key === 'NEBULA' ? [{ commodityId: 3, rate: 100, maxStock: DEFAULT_FIELD_STOCK }] : ['ASTEROID_FIELD', 'ASTEROID_CLUSTER'].includes(entry.key) ? [{ commodityId: 9, rate: 100, maxStock: DEFAULT_FIELD_STOCK }, { commodityId: 10, rate: 100, maxStock: DEFAULT_FIELD_STOCK }] : [] })),
      );
    }
    for (const entry of defaults) {
      const fieldType = existing.find(
        (candidate) => candidate.key === entry.key,
      );
      if (fieldType && fieldType.name !== entry.name) {
        fieldType.name = entry.name;
        await this.fieldTypeRepo.save(fieldType);
      }
    }
    return this.listFieldTypes();
  }

  listSystemTypes(): StarmapSystemTypeOption[] {
    return STARMAP_SYSTEM_TYPE_OPTIONS;
  }

  async createLayer(input: StarmapCreateLayerDto): Promise<StarmapLayerDto> {
    const layer = this.layerRepo.create({
      name: input.name,
      width: input.width,
      height: input.height,
      sectorSize: input.sectorSize ?? 20,
      isDefault: input.isDefault ?? false,
      isFinished: input.isFinished ?? false,
      isHidden: input.isHidden ?? false,
      awardKey: input.awardKey?.trim() || null,
    });
    const createdLayer = await this.layerRepo.save(layer);
    await ensureLayerSystemsAward(this.layerRepo.manager, createdLayer);
    return this.toLayerDto(createdLayer);
  }

  async initializeDefaultStarWarsGalaxy(): Promise<DefaultStarWarsGalaxySeedResultDto> {
    const conflicts: string[] = [];
    const fieldTypes = await this.ensureDefaultFieldTypes();

    let layer = await this.layerRepo.findOne({
      where: { name: 'Star Wars Galaxy' },
    });
    let createdLayer = false;
    if (!layer) {
      layer = await this.layerRepo.save(
        this.layerRepo.create({
          name: 'Star Wars Galaxy',
          width: 120,
          height: 120,
          sectorSize: 20,
          isDefault: true,
          isFinished: true,
          isHidden: false,
        }),
      );
      createdLayer = true;
      await ensureLayerSystemsAward(this.layerRepo.manager, layer);
    } else if (
      layer.width !== 120 ||
      layer.height !== 120 ||
      layer.sectorSize !== 20
    ) {
      conflicts.push(
        `Existing Star Wars Galaxy layer has ${layer.width}x${layer.height}/${layer.sectorSize}; expected 120x120/20`,
      );
    }

    const emptyFieldType = await this.fieldTypeRepo.findOne({
      where: { key: 'EMPTY_SPACE' },
    });
    if (!emptyFieldType)
      throw new NotFoundException('EMPTY_SPACE field type not found');

    const existingFields = await this.galaxyFieldRepo.count({
      where: { layerId: layer.id },
    });
    let createdFields = 0;
    if (existingFields === 0) {
      const initialized = await this.initializeLayerGrid(layer.id, {
        defaultFieldTypeId: emptyFieldType.id,
      });
      createdFields = initialized.created ?? 0;
      await this.applyDefaultStarWarsFactionZones(layer.id);
    } else if (existingFields !== layer.width * layer.height) {
      conflicts.push(
        `Layer grid already has ${existingFields} fields; expected ${layer.width * layer.height}`,
      );
    }

    const existingSystems = await this.systemRepo.count({
      where: { layerId: layer.id },
    });
    let preset: ApplyStarWarsPresetResultDto | null = null;
    let skippedPreset = false;
    if (existingSystems === 0) {
      preset = await this.applyStarWarsPreset(layer.id, {
        mode: 'curated',
        recreateRoutes: true,
        overwriteExisting: false,
      });
      conflicts.push(...preset.conflicts);
    } else {
      skippedPreset = true;
      conflicts.push(
        `Preset skipped because layer already contains ${existingSystems} systems`,
      );
    }

    const seededPlayableFields = await this.seedDefaultPlayableSystemFields(
      layer.id,
    );
    const generated = await this.generateSystemsForLayer(
      layer.id,
      seededPlayableFields,
    );
    const generatedPlayableSystems = generated.generated ?? 0;

    return {
      layerId: layer.id,
      createdLayer,
      createdFields,
      fieldTypes: fieldTypes.length,
      seededPlayableFields,
      generatedPlayableSystems,
      preset,
      conflicts,
      skippedPreset,
      created: createdFields,
      generated: generatedPlayableSystems,
    };
  }

  async worldResetTactical(
    input: StarmapWorldResetTacticalDto,
  ): Promise<StarmapWorldResetTacticalResultDto> {
    const seed = input.seed?.trim();
    if (!seed) throw new BadRequestException('Tactical reset requires a seed');
    await this.ensureDefaultFieldTypes();
    return this.entityManager.transaction(async (manager) => {
      await this.deleteWorldState(manager);
      const layerRepo = manager.getRepository(Layer);
      const fieldRepo = manager.getRepository(GalaxyField);
      await layerRepo
        .createQueryBuilder()
        .update(Layer)
        .set({ isDefault: false })
        .execute();
      const layer = await layerRepo.save(
        layerRepo.create({
          name: 'Tactical Season 1',
          width: 48,
          height: 48,
          sectorSize: 12,
          isDefault: true,
          isFinished: true,
          isHidden: false,
        }),
      );
      const empty = await manager
        .getRepository(GalaxyFieldType)
        .findOneBy({ key: 'EMPTY_SPACE' });
      if (!empty)
        throw new NotFoundException('EMPTY_SPACE field type not found');
      const fields: GalaxyField[] = [];
      for (let cy = 1; cy <= 48; cy++) {
        for (let cx = 1; cx <= 48; cx++) {
          fields.push(
            fieldRepo.create({
              layerId: layer.id,
              cx,
              cy,
              fieldTypeId: empty.id,
              systemTypeId: null,
              factionZone: FactionZone.UNKNOWN,
              starSystemId: null,
              isPassable: empty.passable,
              energyCost: empty.energyCost,
              damage: empty.damage,
              effectFlags: empty.effects,
              adminRegionKey: null,
            }),
          );
        }
      }
      await fieldRepo.save(fields, { chunk: 500 });
      const generated = await this.generateTacticalGalaxyInTransaction(
        manager,
        layer.id,
        {
          seed,
          systemCount: 56,
        },
      );
      return {
        layerId: layer.id,
        systems: generated.systems,
        routes: generated.routes,
        wormholes: generated.wormholes,
        seed,
      };
    });
  }

  private async deleteWorldState(manager: EntityManager): Promise<void> {
    await manager.query('DELETE FROM "colony_orbit_assignments"');
    await manager.query('DELETE FROM "crew_assignments"');
    await manager.query('DELETE FROM "escape_pods"');
    await manager.query('DELETE FROM "spacecraft_torpedo_storage"');
    await manager.query('DELETE FROM "spacecraft_modules"');
    await manager.query('DELETE FROM "cargo_items"');
    await manager.query('DELETE FROM "colony_scans"');
    await manager.query('DELETE FROM "colony_ship_build_queue"');
    await manager.query('DELETE FROM "colony_fabrication_queue"');
    await manager.query('DELETE FROM "colony_crew_training_queue"');
    await manager.query('DELETE FROM "colony_ship_buildplans"');
    await manager.query('DELETE FROM "colony_deposit_mining"');
    await manager.query('DELETE FROM "colony_events"');
    await manager.query('DELETE FROM "colony_changeable"');
    await manager.query('DELETE FROM "colony_stats"');
    await manager.query('DELETE FROM "colony_storage"');
    await manager.query('DELETE FROM "asteroid_resource_deposits"');
    await manager.query('DELETE FROM "colony_fields"');
    await manager.query('DELETE FROM "exploration_states"');
    await manager.query('DELETE FROM "system_explorations"');
    await manager.query('DELETE FROM "influence_areas"');
    await manager.query('DELETE FROM "onboarding_selections"');
    await manager.query(
      'UPDATE "users" SET "onboardingCompleted" = false, "starterColonyId" = NULL',
    );
    await manager.query('DELETE FROM "colonies"');
    await manager.query('DELETE FROM "hyperspace_route_segments"');
    await manager.query('DELETE FROM "hyperspace_routes"');
    await manager.query('DELETE FROM "wormholes"');
    await manager.query('DELETE FROM "planet_fields"');
    await manager.query('DELETE FROM "system_fields"');
    await manager.query('DELETE FROM "celestial_objects"');
    await manager.query('DELETE FROM "galaxy_fields"');
    await manager.query('DELETE FROM "map_regions"');
    await manager.query('DELETE FROM "star_systems"');
    await manager.query('DELETE FROM "layers"');
  }

  async deleteLayer(layerId: number): Promise<StarmapOperationResultDto> {
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) {
      throw new NotFoundException('Layer not found');
    }

    await this.entityManager.transaction(async (manager) => {
      // Nullify/delete FK references from other tables. Keep player-owned data,
      // but detach it from the removed map layer/systems/objects.
      await manager.query(
        `DELETE FROM "onboarding_selections"
         WHERE "selectedSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)
            OR "selectedLayerId" = $1`,
        [layerId],
      );
      await manager.query(
        `UPDATE "colonies"
         SET "celestialObjectId" = NULL, "starSystemId" = NULL
         WHERE "starSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)
            OR "celestialObjectId" IN (
              SELECT id FROM "celestial_objects"
              WHERE "systemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)
            )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "crew"
         WHERE "id" IN (
           SELECT "crewId" FROM "crew_assignments"
           WHERE "escapePodId" IN (SELECT id FROM "escape_pods" WHERE "locationId" IN (
           SELECT location.id
           FROM "space_locations" location
           LEFT JOIN "galaxy_fields" galaxy_field
             ON galaxy_field.id = location."galaxyFieldId"
           LEFT JOIN "system_fields" system_field
             ON system_field.id = location."systemFieldId"
           LEFT JOIN "star_systems" system
             ON system.id = system_field."starSystemId"
           WHERE galaxy_field."layerId" = $1 OR system."layerId" = $1
         ))
         )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "escape_pods"
         WHERE "locationId" IN (
           SELECT location.id
           FROM "space_locations" location
           LEFT JOIN "galaxy_fields" galaxy_field
             ON galaxy_field.id = location."galaxyFieldId"
           LEFT JOIN "system_fields" system_field
             ON system_field.id = location."systemFieldId"
           LEFT JOIN "star_systems" system
             ON system.id = system_field."starSystemId"
           WHERE galaxy_field."layerId" = $1 OR system."layerId" = $1
         )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "spacecraft_wrecks"
         WHERE "locationId" IN (
           SELECT location.id
           FROM "space_locations" location
           LEFT JOIN "galaxy_fields" galaxy_field
             ON galaxy_field.id = location."galaxyFieldId"
           LEFT JOIN "system_fields" system_field
             ON system_field.id = location."systemFieldId"
           LEFT JOIN "star_systems" system
             ON system.id = system_field."starSystemId"
           WHERE galaxy_field."layerId" = $1 OR system."layerId" = $1
         )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "spacecraft"
         WHERE "locationId" IN (
           SELECT location.id
           FROM "space_locations" location
           LEFT JOIN "galaxy_fields" galaxy_field
             ON galaxy_field.id = location."galaxyFieldId"
           LEFT JOIN "system_fields" system_field
             ON system_field.id = location."systemFieldId"
           LEFT JOIN "star_systems" system
             ON system.id = system_field."starSystemId"
           WHERE galaxy_field."layerId" = $1 OR system."layerId" = $1
         )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "hyperspace_route_segments"
         WHERE "routeId" IN (SELECT id FROM "hyperspace_routes" WHERE "layerId" = $1)
            OR "fromSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)
            OR "toSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "hyperspace_routes" WHERE "layerId" = $1`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "planet_fields"
         WHERE "celestialObjectId" IN (
           SELECT id FROM "celestial_objects"
           WHERE "systemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)
         )`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "system_fields"
         WHERE "starSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "celestial_objects"
         WHERE "systemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "system_explorations"
         WHERE "starSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = $1)`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "exploration_states" WHERE "layerId" = $1`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "influence_areas" WHERE "layerId" = $1`,
        [layerId],
      );
      await manager.query(
        `DELETE FROM "wormholes" WHERE "entryLayerId" = $1 OR "exitLayerId" = $1`,
        [layerId],
      );
      await manager.query(`DELETE FROM "galaxy_fields" WHERE "layerId" = $1`, [
        layerId,
      ]);
      await manager.query(`DELETE FROM "star_systems" WHERE "layerId" = $1`, [
        layerId,
      ]);
      await manager.query(`DELETE FROM "map_regions" WHERE "layerId" = $1`, [
        layerId,
      ]);
      await manager.query(`DELETE FROM "layers" WHERE id = $1`, [layerId]);
    });

    return { deleted: true };
  }

  async initializeLayerGrid(
    layerId: number,
    input: StarmapInitializeGridDto,
  ): Promise<StarmapOperationResultDto> {
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const fieldType = await this.fieldTypeRepo.findOneBy({
      id: input.defaultFieldTypeId,
    });
    if (!fieldType) throw new NotFoundException('Field type not found');

    const existing = await this.galaxyFieldRepo.count({ where: { layerId } });
    if (existing > 0) {
      throw new BadRequestException('Layer grid already initialized');
    }

    const rows: GalaxyField[] = [];
    for (let cy = 1; cy <= layer.height; cy++) {
      for (let cx = 1; cx <= layer.width; cx++) {
        rows.push(
          this.galaxyFieldRepo.create({
            layerId,
            cx,
            cy,
            fieldTypeId: fieldType.id,
            systemTypeId: null,
            factionZone: FactionZone.UNKNOWN,
            starSystemId: null,
            isPassable: fieldType.passable,
            energyCost: fieldType.energyCost,
            damage: fieldType.damage,
            effectFlags: fieldType.effects,
            adminRegionKey: null,
          }),
        );
      }
    }

    await this.galaxyFieldRepo.save(rows, { chunk: 500 });
    return { created: rows.length };
  }

  async listFieldTypes(): Promise<StarmapFieldTypeDto[]> {
    const fieldTypes = await this.fieldTypeRepo.find({ order: { id: 'ASC' } });
    return fieldTypes.map((fieldType) => this.toFieldTypeDto(fieldType));
  }

  async updateGalaxyField(
    fieldId: number,
    patch: StarmapUpdateGalaxyFieldDto,
  ): Promise<StarmapGalaxyFieldDto> {
    const field = await this.galaxyFieldRepo.findOneBy({ id: fieldId });
    if (!field) throw new NotFoundException('Galaxy field not found');

    if (patch.fieldTypeId !== undefined) {
      const fieldType = await this.fieldTypeRepo.findOneBy({
        id: patch.fieldTypeId,
      });
      if (!fieldType) throw new NotFoundException('Field type not found');
      field.fieldTypeId = fieldType.id;
      field.isPassable = fieldType.passable;
      field.energyCost = fieldType.energyCost;
      field.damage = fieldType.damage;
      field.effectFlags = fieldType.effects;
    }

    if (patch.systemTypeId !== undefined) {
      if (patch.systemTypeId === null) {
        field.systemTypeId = null;
      } else {
        const systemType = STARMAP_SYSTEM_TYPE_OPTIONS.find(
          (entry) => entry.id === patch.systemTypeId,
        );
        if (!systemType) throw new BadRequestException('Invalid system type');
        field.systemTypeId = systemType.id;
      }
    }

    if (patch.factionZone !== undefined)
      field.factionZone = patch.factionZone as FactionZone;
    if (patch.adminRegionKey !== undefined)
      field.adminRegionKey = patch.adminRegionKey;
    if (patch.starSystemId !== undefined)
      field.starSystemId = patch.starSystemId;
    if (patch.regionId !== undefined) field.regionId = patch.regionId;
    if (patch.borderTypeId !== undefined)
      field.borderTypeId = patch.borderTypeId;
    if (patch.effects !== undefined) field.effects = patch.effects;
    if (patch.passableOverride !== undefined)
      field.passableOverride = patch.passableOverride;

    const updatedField = await this.galaxyFieldRepo.save(field);
    const hydratedField = await this.galaxyFieldRepo.findOne({
      where: { id: updatedField.id },
      relations: ['fieldType', 'starSystem'],
    });
    if (!hydratedField) throw new NotFoundException('Galaxy field not found');

    return this.toGalaxyFieldDto(hydratedField);
  }

  // --- Bulk Edit ---

  async bulkEditFields(
    input: StarmapBulkEditFieldsDto,
  ): Promise<StarmapOperationResultDto> {
    if (!input.fieldIds.length) return { updated: 0 };

    const fields = await this.galaxyFieldRepo.find({
      where: { id: In(input.fieldIds) },
    });
    if (!fields.length) throw new NotFoundException('No fields found');

    let fieldType: GalaxyFieldType | null = null;
    if (input.fieldTypeId !== undefined) {
      fieldType = await this.fieldTypeRepo.findOneBy({ id: input.fieldTypeId });
      if (!fieldType) throw new NotFoundException('Field type not found');
    }

    const assignRandomSystemType =
      fieldType?.key === 'STAR_SYSTEM' && input.systemTypeId === undefined;

    for (const field of fields) {
      if (fieldType) {
        field.fieldTypeId = fieldType.id;
        field.isPassable = fieldType.passable;
        field.energyCost = fieldType.energyCost;
        field.damage = fieldType.damage;
        field.effectFlags = fieldType.effects;
      }
      if (assignRandomSystemType) {
        field.systemTypeId = this.pickWeightedSystemType();
      }
      if (input.factionZone !== undefined)
        field.factionZone = input.factionZone as FactionZone;
      if (input.regionId !== undefined) field.regionId = input.regionId;
      if (input.borderTypeId !== undefined)
        field.borderTypeId = input.borderTypeId;
      if (input.adminRegionKey !== undefined)
        field.adminRegionKey = input.adminRegionKey;
      if (input.systemTypeId !== undefined)
        field.systemTypeId = input.systemTypeId;
      if (input.effects !== undefined) field.effects = input.effects;
      if (input.passableOverride !== undefined)
        field.passableOverride = input.passableOverride;
    }

    await this.galaxyFieldRepo.save(fields, { chunk: 500 });
    return { updated: fields.length };
  }

  // --- Map Regions CRUD ---

  async listRegions(layerId: number): Promise<StarmapMapRegionDto[]> {
    const regions = await this.regionRepo.find({
      where: { layerId },
      order: { name: 'ASC' },
    });
    return regions.map((r) => this.toRegionDto(r));
  }

  async createRegion(
    input: StarmapCreateMapRegionDto,
  ): Promise<StarmapMapRegionDto> {
    const layer = await this.layerRepo.findOneBy({ id: input.layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const region = await this.regionRepo.save(
      this.regionRepo.create({
        layerId: input.layerId,
        name: input.name,
        description: input.description ?? null,
        colorKey: input.colorKey ?? 'neutral',
      }),
    );
    return this.toRegionDto(region);
  }

  async updateRegion(
    regionId: number,
    patch: StarmapUpdateMapRegionDto,
  ): Promise<StarmapMapRegionDto> {
    const region = await this.regionRepo.findOneBy({ id: regionId });
    if (!region) throw new NotFoundException('Region not found');

    if (patch.name !== undefined) region.name = patch.name;
    if (patch.description !== undefined) region.description = patch.description;
    if (patch.colorKey !== undefined) region.colorKey = patch.colorKey;

    const updated = await this.regionRepo.save(region);
    return this.toRegionDto(updated);
  }

  async deleteRegion(regionId: number): Promise<StarmapOperationResultDto> {
    const region = await this.regionRepo.findOneBy({ id: regionId });
    if (!region) throw new NotFoundException('Region not found');

    await this.galaxyFieldRepo.update({ regionId }, { regionId: null });
    await this.regionRepo.delete({ id: regionId });
    return { deleted: true };
  }

  // --- Border Types CRUD ---

  async listBorderTypes(): Promise<StarmapBorderTypeDto[]> {
    const types = await this.borderTypeRepo.find({ order: { name: 'ASC' } });
    return types.map((bt) => this.toBorderTypeDto(bt));
  }

  async createBorderType(
    input: StarmapCreateBorderTypeDto,
  ): Promise<StarmapBorderTypeDto> {
    const bt = await this.borderTypeRepo.save(
      this.borderTypeRepo.create({
        name: input.name,
        colorKey: input.colorKey ?? 'border-default',
        style: input.style ?? 'solid',
      }),
    );
    return this.toBorderTypeDto(bt);
  }

  async updateBorderType(
    id: number,
    patch: StarmapUpdateBorderTypeDto,
  ): Promise<StarmapBorderTypeDto> {
    const bt = await this.borderTypeRepo.findOneBy({ id });
    if (!bt) throw new NotFoundException('Border type not found');

    if (patch.name !== undefined) bt.name = patch.name;
    if (patch.colorKey !== undefined) bt.colorKey = patch.colorKey;
    if (patch.style !== undefined) bt.style = patch.style;

    const updated = await this.borderTypeRepo.save(bt);
    return this.toBorderTypeDto(updated);
  }

  async deleteBorderType(id: number): Promise<StarmapOperationResultDto> {
    const bt = await this.borderTypeRepo.findOneBy({ id });
    if (!bt) throw new NotFoundException('Border type not found');

    await this.galaxyFieldRepo.update(
      { borderTypeId: id },
      { borderTypeId: null },
    );
    await this.borderTypeRepo.delete({ id });
    return { deleted: true };
  }

  // --- Layer Overview ---

  async getLayerOverview(layerId: number): Promise<StarmapLayerOverviewDto> {
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const rawData = await this.galaxyFieldRepo
      .createQueryBuilder('f')
      .select([
        `FLOOR((f.cx - 1) / ${layer.sectorSize})::int AS "sectorX"`,
        `FLOOR((f.cy - 1) / ${layer.sectorSize})::int AS "sectorY"`,
        'COUNT(*)::int AS "fieldCount"',
        'COUNT(f."starSystemId")::int AS "systemCount"',
        'MODE() WITHIN GROUP (ORDER BY f."factionZone") AS "dominantFactionZone"',
        'MODE() WITHIN GROUP (ORDER BY f."regionId") AS "dominantRegionId"',
      ])
      .where('f."layerId" = :layerId', { layerId })
      .groupBy('"sectorX"')
      .addGroupBy('"sectorY"')
      .getRawMany();

    const regionIds = rawData
      .map((r) => r.dominantRegionId)
      .filter((id): id is number => id !== null);
    const regions =
      regionIds.length > 0
        ? await this.regionRepo.find({ where: { id: In(regionIds) } })
        : [];
    const regionMap = new Map(regions.map((r) => [r.id, r.name]));

    const sectors: StarmapSectorOverviewEntry[] = rawData.map((r) => ({
      sectorX: r.sectorX,
      sectorY: r.sectorY,
      fieldCount: r.fieldCount,
      systemCount: r.systemCount,
      dominantFactionZone: r.dominantFactionZone ?? 'UNKNOWN',
      dominantRegionId: r.dominantRegionId ?? null,
      dominantRegionName: regionMap.get(r.dominantRegionId) ?? null,
    }));

    return { layerId, sectors };
  }

  async bulkUpdateSectorFields(
    input: StarmapFillSectorDto,
  ): Promise<StarmapOperationResultDto> {
    const layer = await this.layerRepo.findOneBy({ id: input.layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const minX = input.sectorX * layer.sectorSize + 1;
    const maxX = Math.min((input.sectorX + 1) * layer.sectorSize, layer.width);
    const minY = input.sectorY * layer.sectorSize + 1;
    const maxY = Math.min((input.sectorY + 1) * layer.sectorSize, layer.height);
    const fields = await this.galaxyFieldRepo
      .createQueryBuilder('field')
      .where('field.layerId = :layerId', { layerId: input.layerId })
      .andWhere('field.cx BETWEEN :minX AND :maxX', { minX, maxX })
      .andWhere('field.cy BETWEEN :minY AND :maxY', { minY, maxY })
      .getMany();

    let fieldType: GalaxyFieldType | null = null;
    if (input.fieldTypeId !== undefined) {
      fieldType = await this.fieldTypeRepo.findOneBy({ id: input.fieldTypeId });
      if (!fieldType) throw new NotFoundException('Field type not found');
    }
    for (const field of fields) {
      if (fieldType) {
        field.fieldTypeId = fieldType.id;
        field.isPassable = fieldType.passable;
        field.energyCost = fieldType.energyCost;
        field.damage = fieldType.damage;
        field.effectFlags = fieldType.effects;
      }
      if (input.systemTypeId !== undefined)
        field.systemTypeId = input.systemTypeId;
      if (input.factionZone !== undefined)
        field.factionZone = input.factionZone as FactionZone;
      if (input.adminRegionKey !== undefined)
        field.adminRegionKey = input.adminRegionKey;
    }
    await this.galaxyFieldRepo.save(fields, { chunk: 500 });
    return { updated: fields.length };
  }

  async createStarSystem(
    input: StarmapCreateSystemDto,
  ): Promise<StarmapSystemListItemDto> {
    const existing = await this.systemRepo.findOneBy({
      layerId: input.layerId,
      cx: input.cx,
      cy: input.cy,
    });
    if (existing) {
      throw new BadRequestException(
        'Star system already exists at coordinates',
      );
    }

    const systemType = this.requireSystemType(input.systemTypeId);
    const systemName = input.name.trim() || (await this.generateSystemName());
    const system = await this.systemRepo.save(
      this.systemRepo.create({
        name: systemName,
        layerId: input.layerId,
        cx: input.cx,
        cy: input.cy,
        systemTypeId: input.systemTypeId,
        inDatabaseCatalog: input.inDatabaseCatalog ?? true,
        maxX: input.maxX ?? 22,
        maxY: input.maxY ?? 22,
        bonusFields: this.rollBonusFieldAmount(),
      }),
    );

    await this.attachSystemToGalaxyField(system, input.systemTypeId);
    await this.generateSystemContent(system, systemType);

    return this.toSystemListItemDto(system);
  }
  async generateTacticalGalaxy(
    layerId: number,
    options: StarmapGenerateTacticalGalaxyDto = {},
  ): Promise<StarmapGenerateTacticalGalaxyResultDto> {
    return this.entityManager.transaction((manager) =>
      this.generateTacticalGalaxyInTransaction(manager, layerId, options),
    );
  }

  private async generateTacticalGalaxyInTransaction(
    manager: EntityManager,
    layerId: number,
    options: StarmapGenerateTacticalGalaxyDto,
  ): Promise<StarmapGenerateTacticalGalaxyResultDto> {
    const layerRepo = manager.getRepository(Layer);
    const fieldRepo = manager.getRepository(GalaxyField);
    const systemRepo = manager.getRepository(StarSystem);
    const layer = await layerRepo.findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Layer not found');
    if (layer.width !== 48 || layer.height !== 48 || layer.sectorSize !== 12) {
      throw new BadRequestException(
        'Tactical generation requires a 48x48 layer with sector size 12',
      );
    }
    if (await systemRepo.count({ where: { layerId } })) {
      throw new BadRequestException(
        'Tactical generation requires an empty layer without star systems',
      );
    }

    await this.ensureDefaultFieldTypes();
    const fieldTypes = await manager.getRepository(GalaxyFieldType).find();
    const typeByKey = new Map(fieldTypes.map((type) => [type.key, type]));
    const empty = typeByKey.get('EMPTY_SPACE');
    if (!empty) {
      throw new NotFoundException('EMPTY_SPACE field type not found');
    }

    const fields = await fieldRepo.find({
      where: { layerId },
      order: { cy: 'ASC', cx: 'ASC' },
    });
    if (fields.length !== 48 * 48) {
      throw new BadRequestException(
        'Initialize the layer grid before generating',
      );
    }

    const seed = options.seed?.trim() || `tactical-${layer.id}`;
    const systemCount = Math.max(24, Math.min(options.systemCount ?? 56, 64));
    const positions = this.createTacticalSystemPositions(
      48,
      48,
      systemCount,
      seed,
    );
    const byCoordinate = new Map(
      fields.map((field) => [`${field.cx},${field.cy}`, field]),
    );
    for (const field of fields) {
      field.fieldTypeId = empty.id;
      field.systemTypeId = null;
      field.starSystemId = null;
      field.isPassable = empty.passable;
      field.energyCost = empty.energyCost;
      field.damage = empty.damage;
      field.effectFlags = null;
      field.effects = null;
      field.passableOverride = null;
      field.adminRegionKey = this.tacticalRegionFor(field.cx, field.cy, 48, 48);
      field.factionZone = this.tacticalFactionZoneFor(
        field.cx,
        field.cy,
        48,
        48,
      );
    }
    const roles = this.tacticalSystemRoles(positions.length);
    for (let index = 0; index < positions.length; index++) {
      const field = byCoordinate.get(
        `${positions[index].x},${positions[index].y}`,
      );
      if (!field) continue;
      field.fieldTypeId = empty.id;
      field.systemTypeId = this.tacticalSystemTypeFor(
        roles[index],
        seed,
        index,
      );
      field.isPassable = empty.passable;
      field.energyCost = empty.energyCost;
      field.damage = empty.damage;
    }
    await fieldRepo.save(fields, { chunk: 500 });

    const systems: StarSystem[] = [];
    const systemNames = pickTacticalSystemNames(
      [
        ...STAR_WARS_SYSTEM_CATALOG.map((entry) => entry.name),
        ...TACTICAL_CANON_NAMES,
      ],
      positions.length,
      seed,
      (value) => this.hashString(value),
    );
    for (let index = 0; index < positions.length; index++) {
      const position = positions[index];
      const systemTypeId = this.tacticalSystemTypeFor(
        roles[index],
        seed,
        index,
      );
      const name = systemNames[index];
      const layout = this.systemGenerator.createLayout(
        name,
        systemTypeId,
        `${seed}:${index}`,
      );
      const system = await systemRepo.save(
        systemRepo.create({
          name,
          layerId,
          cx: position.x,
          cy: position.y,
          systemTypeId,
          maxX: layout.width,
          maxY: layout.height,
          bonusFields: this.rollBonusFieldAmount(),
        }),
      );
      const field = byCoordinate.get(`${position.x},${position.y}`);
      if (!field)
        throw new BadRequestException(
          'Tactical system position is outside the layer',
        );
      field.starSystemId = system.id;
      field.adminRegionKey = `TACTICAL_${roles[index]}`;
      systems.push(system);
      await this.persistGeneratedLayoutInTransaction(manager, system, layout);
    }
    await fieldRepo.save(fields, { chunk: 500 });
    await this.createTacticalRoutes(manager, layerId, systems, roles, seed);
    const reachableSystems = this.validateTacticalReachability(
      fields,
      systems,
      roles,
    );
    return {
      generated: systems.length,
      seed,
      systems: systems.length,
      routes: 3,
      wormholes: 1,
      reachableSystems,
      nebulaFields: 0,
      regions: 5,
    };
  }

  private async createTacticalRoutes(
    manager: EntityManager,
    layerId: number,
    systems: StarSystem[],
    roles: string[],
    seed: string,
  ): Promise<void> {
    const routeRepo = manager.getRepository(HyperspaceRoute);
    const segmentRepo = manager.getRepository(HyperspaceRouteSegment);
    const wormholeRepo = manager.getRepository(Wormhole);
    const systemsForRole = (role: string) =>
      systems.filter((_, index) => roles[index] === role);
    const distance = (a: StarSystem, b: StarSystem) =>
      Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);
    const closest = (from: StarSystem, candidates: StarSystem[]) =>
      [...candidates].sort(
        (a, b) => distance(from, a) - distance(from, b) || a.id - b.id,
      )[0];
    const chain = (initial: StarSystem, remaining: StarSystem[]) => {
      const ordered = [initial];
      const candidates = [...remaining];
      while (candidates.length) {
        const next = closest(ordered[ordered.length - 1], candidates);
        ordered.push(next);
        candidates.splice(candidates.indexOf(next), 1);
      }
      return ordered;
    };
    const expansion = systemsForRole('EXPANSION');
    const startExpansion = [...systemsForRole('START'), ...expansion];
    const trade = systemsForRole('TRADE');
    const border = systemsForRole('BORDER');
    const anomaly = systemsForRole('ANOMALY');
    if (
      trade.length < 8 ||
      expansion.length < 15 ||
      border.length < 5 ||
      anomaly.length < 2 ||
      !startExpansion.length
    ) {
      throw new BadRequestException(
        'Tactical topology requires all tactical roles',
      );
    }
    const leftExpansion = [...expansion].sort(
      (a, b) => a.cx - b.cx || a.id - b.id,
    )[0];
    const rightExpansion = [...expansion].sort(
      (a, b) => b.cx - a.cx || a.id - b.id,
    )[0];
    const rimBorder = closest(leftExpansion, border);
    const frontierSystems = border.filter(
      (system) => system.id !== rimBorder.id,
    );
    const routeSpecs = [
      {
        key: 'corellian-trade-spine',
        name: 'Corellian Trade Spine',
        color: '#facc15',
        systems: chain(closest(trade[0], startExpansion), trade),
      },
      {
        key: 'rimward-passage',
        name: 'Rimward Passage',
        color: '#60a5fa',
        systems: [leftExpansion, rimBorder, rightExpansion],
      },
      {
        key: 'frontier-run',
        name: 'Frontier Run',
        color: '#a78bfa',
        systems: chain(frontierSystems[0], [
          ...frontierSystems.slice(1),
          ...anomaly,
        ]),
      },
    ];
    for (let routeIndex = 0; routeIndex < routeSpecs.length; routeIndex++) {
      const spec = routeSpecs[routeIndex];
      const route = await routeRepo.save(
        routeRepo.create({
          layerId,
          key: spec.key,
          name: spec.name,
          color: spec.color,
          sortOrder: routeIndex,
        }),
      );
      await segmentRepo.save(
        spec.systems.slice(1).map((to, index) =>
          segmentRepo.create({
            routeId: route.id,
            fromSystemId: spec.systems[index].id,
            toSystemId: to.id,
            sortOrder: index,
            controlPointJson: [],
          }),
        ),
      );
    }
    await wormholeRepo.save(
      wormholeRepo.create({
        entryLayerId: layerId,
        entryCx: anomaly[0].cx,
        entryCy: anomaly[0].cy,
        exitLayerId: layerId,
        exitCx: anomaly[1].cx,
        exitCy: anomaly[1].cy,
        isBidirectional: true,
        isRandomExit: false,
        name: `Tactical Anomaly ${seed}`,
        isActive: true,
      }),
    );
  }

  private validateTacticalReachability(
    fields: GalaxyField[],
    systems: StarSystem[],
    roles: string[],
  ): number {
    const passable = new Set(
      fields
        .filter((field) => field.isPassable)
        .map((field) => `${field.cx},${field.cy}`),
    );
    const start = systems[roles.indexOf('START')];
    if (!start)
      throw new BadRequestException(
        'Tactical topology requires a start system',
      );
    const seen = new Set([`${start.cx},${start.cy}`]);
    const pending = [{ x: start.cx, y: start.cy }];
    while (pending.length) {
      const current = pending.shift()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const key = `${current.x + dx},${current.y + dy}`;
        if (passable.has(key) && !seen.has(key)) {
          seen.add(key);
          pending.push({ x: current.x + dx, y: current.y + dy });
        }
      }
    }
    const reachable = systems.filter((system) =>
      seen.has(`${system.cx},${system.cy}`),
    ).length;
    if (reachable !== systems.length)
      throw new BadRequestException(
        'Tactical topology has unreachable systems',
      );
    return reachable;
  }

  private async persistGeneratedLayoutInTransaction(
    manager: EntityManager,
    system: StarSystem,
    layout: ReturnType<StarmapSystemGeneratorService['createLayout']>,
  ): Promise<void> {
    const fieldTypeRepo = manager.getRepository(GalaxyFieldType);
    const objectRepo = manager.getRepository(CelestialObject);
    const systemFieldRepo = manager.getRepository(SystemField);
    const fieldTypes = await fieldTypeRepo.find();
    const fieldTypeByKey = new Map(
      fieldTypes.map((fieldType) => [fieldType.key, fieldType]),
    );
    const fieldTypeById = new Map(
      fieldTypes.map((fieldType) => [fieldType.id, fieldType]),
    );
    const objects = await objectRepo.save(
      layout.objects.map((object) =>
        objectRepo.create({
          systemId: system.id,
          objectType: object.objectType,
          name: object.name,
          posX: object.posX,
          posY: object.posY,
          classId: object.classId,
          isColonizable: object.isColonizable,
          swuRotation: (object as SwuInstanceFields).swuRotation ?? null,
          swuRing: (object as SwuInstanceFields).swuRing ?? false,
        }),
      ),
    );
    const objectByKey = new Map<string, CelestialObject>();
    layout.objects.forEach((object, index) => {
      const savedObject = objects[index];
      if (savedObject) objectByKey.set(object.key, savedObject);
    });
    const rows = layout.fields.map((field) => {
      const fieldType = field.fieldTypeId
        ? fieldTypeById.get(field.fieldTypeId)
        : (fieldTypeByKey.get(field.fieldTypeKey) ??
          fieldTypeByKey.get('EMPTY_SPACE'));
      if (!fieldType)
        throw new NotFoundException(
          `Field type ${field.fieldTypeId ?? field.fieldTypeKey} not found`,
        );
      const celestialObject = field.objectKey
        ? (objectByKey.get(field.objectKey) ?? null)
        : null;
      return systemFieldRepo.create({
        starSystemId: system.id,
        sx: field.sx,
        sy: field.sy,
        fieldTypeId: fieldType.id,
        celestialObjectId: celestialObject?.id ?? null,
        isPassable: fieldType.passable,
        energyCost: fieldType.energyCost,
        damage: fieldType.damage,
        effects: fieldType.effects,
        regionKey: field.regionKey ?? null,
        adminRegionKey: field.adminRegionKey ?? null,
        influenceAreaId: field.influenceAreaId ?? null,
        borderMask: field.borderMask ?? null,
      });
    });
    await systemFieldRepo.save(rows, { chunk: 500 });
  }

  private createTacticalSystemPositions(
    width: number,
    height: number,
    target: number,
    seed: string,
  ): Array<{ x: number; y: number }> {
    const clusters = [
      { x: 0.3, y: 0.34, weight: 8 },
      { x: 0.67, y: 0.35, weight: 8 },
      { x: 0.46, y: 0.62, weight: 8 },
      { x: 0.22, y: 0.74, weight: 5 },
      { x: 0.78, y: 0.72, weight: 5 },
    ];
    const result: Array<{ x: number; y: number }> = [];
    const hash = (value: string) => this.hashString(`${seed}:${value}`);
    const addCandidate = (x: number, y: number) => {
      const clamped = {
        x: Math.max(2, Math.min(width - 1, x)),
        y: Math.max(2, Math.min(height - 1, y)),
      };
      if (
        result.some(
          (existing) =>
            Math.abs(existing.x - clamped.x) +
              Math.abs(existing.y - clamped.y) <
            3,
        )
      )
        return;
      result.push(clamped);
    };

    for (
      let index = 0;
      result.length < target && index < target * 30;
      index++
    ) {
      const cluster = clusters[index % clusters.length];
      const h1 = hash(`system:${index}:x`);
      const h2 = hash(`system:${index}:y`);
      const spread = result.length < 18 ? 7 : 11;
      const x = Math.round(
        cluster.x * width + ((h1 % (spread * 2 + 1)) - spread),
      );
      const y = Math.round(
        cluster.y * height + ((h2 % (spread * 2 + 1)) - spread),
      );
      addCandidate(x, y);
    }
    return result;
  }

  private tacticalRegionFor(
    x: number,
    y: number,
    width: number,
    height: number,
  ): string {
    const nx = x / width;
    const ny = y / height;
    if (nx < 0.1 || nx > 0.9 || ny < 0.1 || ny > 0.9) return 'WILD_SPACE';
    if (nx < 0.2 || nx > 0.8 || ny < 0.18 || ny > 0.82) return 'OUTER_RIM';
    if (nx > 0.4 && nx < 0.6 && ny > 0.35 && ny < 0.65) return 'CORE';
    return 'MID_RIM';
  }

  private tacticalFactionZoneFor(
    x: number,
    y: number,
    width: number,
    height: number,
  ): FactionZone {
    if (x < width * 0.35 && y < height * 0.55) return FactionZone.REBEL;
    if (x > width * 0.65 && y > height * 0.55) return FactionZone.EMPIRE;
    if (x > width * 0.35 && x < width * 0.65) return FactionZone.CONTESTED;
    return FactionZone.NEUTRAL;
  }

  private tacticalSystemRoles(count: number): string[] {
    const roles = [
      ...Array(12).fill('START'),
      ...Array(count >= 56 ? 20 : 15).fill('EXPANSION'),
      ...Array(count >= 56 ? 12 : 8).fill('TRADE'),
      ...Array(count >= 56 ? 8 : 5).fill('BORDER'),
      ...Array(count >= 56 ? 4 : 2).fill('ANOMALY'),
    ];
    return roles.slice(0, count);
  }

  private tacticalSystemTypeFor(
    role: string,
    seed: string,
    index: number,
  ): number {
    const picks: Record<string, number[]> = {
      START: [1057, 1058, 1059, 1060],
      EXPANSION: [1049, 1050, 1051, 1052, 1031, 1032, 1033],
      TRADE: [1050, 1051, 1023, 1024, 1025],
      BORDER: [1069, 1070, 1041, 1042, 1043],
      ANOMALY: [1061, 1062, 1063, 1067, 1071, 1072],
    };
    const candidates = picks[role] ?? picks.EXPANSION;
    return candidates[
      this.hashString(`${seed}:${role}:${index}`) % candidates.length
    ];
  }

  async generateSystemsForLayer(
    layerId: number,
    limit = 10,
  ): Promise<StarmapOperationResultDto> {
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const candidateFields = await this.galaxyFieldRepo.find({
      where: { layerId },
      order: { cy: 'ASC', cx: 'ASC' },
    });
    const seedFields = candidateFields.filter(
      (field) => field.systemTypeId !== null && field.starSystemId === null,
    );

    let generated = 0;

    for (const field of seedFields) {
      if (generated >= Math.max(1, limit)) break;

      const systemType = this.requireSystemType(field.systemTypeId as number);
      const systemName = await this.generateSystemName();
      const layout = this.systemGenerator.createLayout(
        systemName,
        systemType.id,
      );

      const system = await this.systemRepo.save(
        this.systemRepo.create({
          name: systemName,
          layerId,
          cx: field.cx,
          cy: field.cy,
          systemTypeId: systemType.id,
          maxX: layout.width,
          maxY: layout.height,
          bonusFields: this.rollBonusFieldAmount(),
        }),
      );

      await this.attachSystemToGalaxyField(system, systemType.id);
      await this.persistGeneratedLayout(system, layout);
      generated++;
    }

    return { generated };
  }

  async applyStarWarsPreset(
    layerId: number,
    options: ApplyStarWarsPresetOptionsDto = {},
  ): Promise<ApplyStarWarsPresetResultDto> {
    const layer = await this.layerRepo.findOneBy({ id: layerId });
    if (!layer) throw new NotFoundException('Layer not found');

    const systemFieldType = await this.fieldTypeRepo.findOne({
      where: { key: 'STAR_SYSTEM' },
    });
    if (!systemFieldType)
      throw new NotFoundException('STAR_SYSTEM field type not found');

    const emptyFieldType = await this.fieldTypeRepo.findOne({
      where: { key: 'EMPTY_SPACE' },
    });
    if (!emptyFieldType)
      throw new NotFoundException('EMPTY_SPACE field type not found');

    const mode = options.mode ?? 'curated';
    const recreateRoutes = options.recreateRoutes ?? true;
    const overwriteExisting = options.overwriteExisting ?? true;
    const fullLimitInput = Number.isFinite(options.fullLimit)
      ? Number(options.fullLimit)
      : 500;
    const fullOffsetInput = Number.isFinite(options.fullOffset)
      ? Number(options.fullOffset)
      : 0;
    const fullLimit = Math.max(1, Math.min(fullLimitInput, 5000));
    const fullOffset = Math.max(0, fullOffsetInput);
    const normalizedRegionFilter = options.regionFilter?.trim().toLowerCase();
    const fullCatalog = normalizedRegionFilter
      ? STAR_WARS_FULL_SYSTEM_CATALOG.filter((entry) =>
          entry.region.toLowerCase().includes(normalizedRegionFilter),
        )
      : STAR_WARS_FULL_SYSTEM_CATALOG;
    const selectedCatalog =
      mode === 'full'
        ? fullCatalog.slice(fullOffset, fullOffset + fullLimit)
        : STAR_WARS_SYSTEM_CATALOG;
    const selectedCatalogByKey = new Map(
      selectedCatalog.map((entry) => [systemKey(entry.name), entry]),
    );

    const landmarkByKey = new Map<string, StarSystem>();
    let createdLandmarks = 0;
    let updatedLandmarks = 0;
    const conflicts: string[] = [];

    for (const entry of STAR_WARS_LANDMARKS) {
      const target = this.resolvePresetCoordinate(layer, entry);
      const placement = await this.findLandmarkPlacement(
        layer.id,
        target.cx,
        target.cy,
        entry.key,
      );
      if (placement.cx !== target.cx || placement.cy !== target.cy) {
        conflicts.push(
          `${entry.name}: moved from ${target.cx}|${target.cy} to ${placement.cx}|${placement.cy}`,
        );
      }

      const atlasKey = `atlas:${entry.key}`;
      let system = await this.systemRepo.findOne({
        where: { layerId, landmarkKey: In([entry.key, atlasKey]) },
      });

      if (system && !overwriteExisting) {
        system.isLandmark = false;
        system.landmarkKey = atlasKey;
        system.landmarkCategory = entry.category;
        system = await this.systemRepo.save(system);
        updatedLandmarks++;
        await this.attachLandmarkToGalaxyField(
          system,
          systemFieldType,
          emptyFieldType,
        );
        await this.purgeSystemContent(system.id);
        landmarkByKey.set(entry.key, system);
        continue;
      }

      if (!system) {
        system = await this.systemRepo.save(
          this.systemRepo.create({
            name: entry.name,
            layerId,
            cx: placement.cx,
            cy: placement.cy,
            systemTypeId: entry.systemTypeId,
            maxX: 22,
            maxY: 22,
            isLandmark: false,
            landmarkKey: atlasKey,
            landmarkCategory: entry.category,
          }),
        );
        createdLandmarks++;
      } else {
        system.name = entry.name;
        system.cx = placement.cx;
        system.cy = placement.cy;
        system.systemTypeId = entry.systemTypeId;
        system.isLandmark = false;
        system.landmarkKey = atlasKey;
        system.landmarkCategory = entry.category;
        system = await this.systemRepo.save(system);
        updatedLandmarks++;
      }

      await this.attachLandmarkToGalaxyField(
        system,
        systemFieldType,
        emptyFieldType,
      );
      await this.purgeSystemContent(system.id);
      landmarkByKey.set(entry.key, system);
    }

    const ensureSeedSystem = async (
      waypointKey: string,
      mapOnly = true,
    ): Promise<StarSystem | null> => {
      const existing = landmarkByKey.get(waypointKey);
      if (existing) return existing;

      const catalogEntry =
        selectedCatalogByKey.get(waypointKey) ??
        STAR_WARS_SYSTEM_CATALOG_BY_KEY.get(waypointKey);
      if (!catalogEntry) return null;

      const seedEntry: StarWarsLandmarkPresetEntry = {
        key: waypointKey,
        name: catalogEntry.name,
        grid: catalogEntry.grid,
        sector: catalogEntry.sector,
        region: catalogEntry.region,
        category: this.starWarsCategoryFromRegion(catalogEntry.region),
        systemTypeId: this.starWarsSystemTypeFromRegion(catalogEntry.region),
        seedSystem: true,
      };
      const target = this.resolvePresetCoordinate(layer, seedEntry);
      const placement = await this.findLandmarkPlacement(
        layer.id,
        target.cx,
        target.cy,
        seedEntry.key,
      );

      const atlasKey = `atlas:${seedEntry.key}`;
      let system = await this.systemRepo.findOne({
        where: { layerId, landmarkKey: mapOnly ? atlasKey : seedEntry.key },
      });
      if (!system) {
        system = await this.systemRepo.findOne({
          where: { layerId, name: seedEntry.name },
        });
      }

      if (system && !overwriteExisting && mapOnly) {
        system.isLandmark = false;
        system.landmarkKey = atlasKey;
        system.landmarkCategory = seedEntry.category;
        system = await this.systemRepo.save(system);
        updatedLandmarks++;
        await this.attachLandmarkToGalaxyField(
          system,
          systemFieldType,
          emptyFieldType,
        );
        await this.purgeSystemContent(system.id);
        landmarkByKey.set(seedEntry.key, system);
        return system;
      }

      if (system && !overwriteExisting) {
        landmarkByKey.set(seedEntry.key, system);
        return system;
      }

      if (!system) {
        system = await this.systemRepo.save(
          this.systemRepo.create({
            name: seedEntry.name,
            layerId,
            cx: placement.cx,
            cy: placement.cy,
            systemTypeId: seedEntry.systemTypeId,
            maxX: 22,
            maxY: 22,
            isLandmark: !mapOnly,
            landmarkKey: mapOnly ? atlasKey : seedEntry.key,
            landmarkCategory: seedEntry.category,
          }),
        );
        createdLandmarks++;
      } else {
        system.name = seedEntry.name;
        system.cx = placement.cx;
        system.cy = placement.cy;
        system.systemTypeId = seedEntry.systemTypeId;
        system.isLandmark = !mapOnly;
        system.landmarkKey = mapOnly ? atlasKey : seedEntry.key;
        system.landmarkCategory = seedEntry.category;
        system = await this.systemRepo.save(system);
        updatedLandmarks++;
      }

      await this.attachLandmarkToGalaxyField(
        system,
        systemFieldType,
        emptyFieldType,
      );
      if (mapOnly) {
        await this.purgeSystemContent(system.id);
      } else {
        await this.ensureLandmarkSystemContent(system, seedEntry.systemTypeId);
      }
      landmarkByKey.set(seedEntry.key, system);
      return system;
    };

    if (mode !== 'landmarks') {
      for (const catalogEntry of selectedCatalog) {
        await ensureSeedSystem(systemKey(catalogEntry.name), true);
      }
    }

    let createdRoutes = 0;
    if (recreateRoutes) {
      await this.hyperspaceRouteSegmentRepo
        .createQueryBuilder()
        .delete()
        .where(
          '"routeId" IN (SELECT id FROM "hyperspace_routes" WHERE "layerId" = :layerId)',
          { layerId },
        )
        .execute();
      await this.hyperspaceRouteRepo.delete({ layerId });

      for (
        let routeIndex = 0;
        routeIndex < STAR_WARS_HYPERSPACE_ROUTES.length;
        routeIndex++
      ) {
        const presetRoute = STAR_WARS_HYPERSPACE_ROUTES[routeIndex];
        const route = await this.hyperspaceRouteRepo.save(
          this.hyperspaceRouteRepo.create({
            layerId,
            key: presetRoute.key,
            name: presetRoute.name,
            color: presetRoute.color,
            sortOrder: routeIndex,
          }),
        );
        const segments: HyperspaceRouteSegment[] = [];
        for (
          let segmentIndex = 0;
          segmentIndex < presetRoute.segments.length;
          segmentIndex++
        ) {
          const presetSegment: StarWarsHyperspaceRouteSegmentPreset =
            presetRoute.segments[segmentIndex];
          const fromAllowed =
            landmarkByKey.has(presetSegment.fromKey) ||
            selectedCatalogByKey.has(presetSegment.fromKey);
          const toAllowed =
            landmarkByKey.has(presetSegment.toKey) ||
            selectedCatalogByKey.has(presetSegment.toKey);
          if (mode === 'full' && (!fromAllowed || !toAllowed)) {
            conflicts.push(
              `${presetRoute.name}: skipped segment ${presetSegment.fromKey} -> ${presetSegment.toKey} outside selected full-atlas batch`,
            );
            continue;
          }
          const fromSystem = await ensureSeedSystem(presetSegment.fromKey);
          const toSystem = await ensureSeedSystem(presetSegment.toKey);
          if (!fromSystem || !toSystem) {
            conflicts.push(
              `${presetRoute.name}: missing segment ${presetSegment.fromKey} -> ${presetSegment.toKey}`,
            );
            continue;
          }
          segments.push(
            this.hyperspaceRouteSegmentRepo.create({
              routeId: route.id,
              fromSystemId: fromSystem.id,
              toSystemId: toSystem.id,
              sortOrder: segmentIndex,
              controlPointJson: (presetSegment.controlPoints ?? []).map(
                (point) => {
                  const coord = this.resolveGridCoordinate(
                    layer,
                    point.grid,
                    `${presetRoute.key}-${segmentIndex}-${point.grid}`,
                  );
                  return { x: coord.cx, y: coord.cy };
                },
              ),
            }),
          );
        }
        await this.hyperspaceRouteSegmentRepo.save(segments);
        createdRoutes++;
      }
    }

    return {
      createdLandmarks,
      updatedLandmarks,
      createdRoutes,
      conflicts,
      created: createdLandmarks,
      updated: updatedLandmarks,
    };
  }

  async regenerateSystem(
    systemId: number,
    input: StarmapRegenerateSystemDto = {},
  ): Promise<StarmapOperationResultDto> {
    const system = await this.systemRepo.findOneBy({ id: systemId });
    if (!system) throw new NotFoundException('Star system not found');

    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId: system.layerId, cx: system.cx, cy: system.cy },
    });

    const targetSystemTypeId =
      input.systemTypeId ?? galaxyField?.systemTypeId ?? system.systemTypeId;
    const systemType = this.requireSystemType(targetSystemTypeId);

    await this.systemFieldRepo.delete({ starSystemId: system.id });
    await this.objectRepo.delete({ systemId: system.id });

    system.systemTypeId = systemType.id;
    const layout = this.systemGenerator.createLayout(
      system.name,
      systemType.id,
      input.seed,
    );
    system.maxX = layout.width;
    system.maxY = layout.height;
    await this.systemRepo.save(system);

    if (galaxyField) {
      galaxyField.systemTypeId = systemType.id;
      galaxyField.starSystemId = system.id;
      await this.galaxyFieldRepo.save(galaxyField);
    }

    await this.persistGeneratedLayout(system, layout);
    return { generated: 1, updated: 1 };
  }

  /**
   * Ueberschreibt ein BESTEHENDES System komplett mit dem SWU-Testsystem-Layout
   * (alle 18 SWU-Planeten-Archetypen einmal, siehe swu-system-generator.ts).
   * Beruehrt NICHT den regulaeren STU-Generator/-Pfad - das System muss vorher
   * ganz normal auf der Karte angelegt worden sein (z.B. per createStarSystem),
   * diese Methode ersetzt danach nur seinen Inhalt.
   */
  /** Includes or excludes a system from the database catalog (tmw-D5c). */
  async setSystemDatabaseCatalog(
    systemId: number,
    inDatabaseCatalog: boolean,
  ): Promise<{ id: number; inDatabaseCatalog: boolean }> {
    if (typeof inDatabaseCatalog !== 'boolean') {
      throw new BadRequestException('inDatabaseCatalog muss true oder false sein');
    }
    const system = await this.systemRepo.findOneBy({ id: systemId });
    if (!system) throw new NotFoundException('Star system not found');
    await this.systemRepo.update(system.id, { inDatabaseCatalog });
    return { id: system.id, inDatabaseCatalog };
  }

  async regenerateSwuTestSystem(
    systemId: number,
  ): Promise<StarmapOperationResultDto> {
    const system = await this.systemRepo.findOneBy({ id: systemId });
    if (!system) throw new NotFoundException('Star system not found');

    await this.systemFieldRepo.delete({ starSystemId: system.id });
    await this.objectRepo.delete({ systemId: system.id });

    const layout = createSwuTestSystemLayout(system.name);
    system.maxX = layout.width;
    system.maxY = layout.height;
    system.isLandmark = true;
    system.landmarkKey = SWU_TEST_SYSTEM_KEY;
    // A test system never counts towards the database catalog.
    system.inDatabaseCatalog = false;
    await this.systemRepo.save(system);

    await this.persistGeneratedLayout(system, layout);
    return { generated: 1, updated: 1 };
  }

  /**
   * Stellt ALLE unbewohnten (keine aktive Kolonie) Planeten/Monde mit einer
   * bekannten STU-classId (siehe swu-stu-class-mapping.ts) auf ihren
   * zugeordneten SWU-Archetyp um. Unkolonisierte Objekte haben noch keine
   * generierten Felder (die entstehen erst bei der Kolonisierung selbst) -
   * es reicht daher, nur die classId zu tauschen. Die urspruengliche classId
   * wird in originalClassId gesichert, damit setEmptyPlanetsToStu() exakt
   * zurueckstellen kann.
   */
  async setEmptyPlanetsToSwu(): Promise<StarmapSetEmptyToSwuResultDto> {
    const mappedClassIds = getMappedStuClassIds();
    if (mappedClassIds.length === 0) {
      return { converted: 0, skippedInhabited: 0, skippedNoMapping: 0 };
    }

    const matchingObjectTypes = this.objectRepo
      .createQueryBuilder('object')
      .where('object.objectType IN (:...objectTypes)', {
        objectTypes: [CelestialObjectType.PLANET, CelestialObjectType.MOON],
      })
      .andWhere('object.classId IN (:...classIds)', {
        classIds: mappedClassIds,
      });

    const skippedInhabited = await matchingObjectTypes
      .clone()
      .andWhere(
        `EXISTS (SELECT 1 FROM colonies c WHERE c."celestialObjectId" = object.id AND c."isAbandoned" = false)`,
      )
      .getCount();

    const candidates = await matchingObjectTypes
      .clone()
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM colonies c WHERE c."celestialObjectId" = object.id AND c."isAbandoned" = false)`,
      )
      .getMany();

    let converted = 0;
    let skippedNoMapping = 0;
    for (const object of candidates) {
      if (!convertObjectToSwu(object)) {
        skippedNoMapping++;
        continue;
      }
      converted++;
    }
    if (converted > 0) {
      await this.objectRepo.save(
        candidates.filter((o) => o.originalClassId != null),
      );
    }

    return {
      converted,
      skippedInhabited,
      skippedNoMapping,
      updated: converted,
    };
  }

  /**
   * Kehrt setEmptyPlanetsToSwu() um: alle Objekte mit gesetzter
   * originalClassId (und weiterhin unbewohnt) bekommen ihre urspruengliche
   * STU-classId zurueck. Objekte, die inzwischen kolonisiert wurden, bleiben
   * unangetastet (originalClassId bleibt gesetzt, damit sie spaeter -
   * z.B. nach Aufgabe der Kolonie - immer noch zurueckgestellt werden koennen).
   */
  async setEmptyPlanetsToStu(): Promise<StarmapSetEmptyToStuResultDto> {
    const hasOriginal = this.objectRepo
      .createQueryBuilder('object')
      .where('object."originalClassId" IS NOT NULL');

    const skippedInhabited = await hasOriginal
      .clone()
      .andWhere(
        `EXISTS (SELECT 1 FROM colonies c WHERE c."celestialObjectId" = object.id AND c."isAbandoned" = false)`,
      )
      .getCount();

    const candidates = await hasOriginal
      .clone()
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM colonies c WHERE c."celestialObjectId" = object.id AND c."isAbandoned" = false)`,
      )
      .getMany();

    for (const object of candidates) {
      object.classId = object.originalClassId;
      object.isColonizable = isStuClassColonizable(object.originalClassId);
      object.originalClassId = null;
      object.swuRotation = null;
      object.swuRing = false;
      object.name = stripSwuNameSuffix(object.name);
    }
    if (candidates.length > 0) {
      await this.objectRepo.save(candidates);
    }

    return {
      reverted: candidates.length,
      skippedInhabited,
      updated: candidates.length,
    };
  }

  /**
   * Setzt alle Planeten/Monde/Asteroiden zurueck, die gerade nicht aktiv
   * bewohnt sind (aufgegebene oder besitzerlose Kolonien): Kolonie samt
   * Gebaeuden, Lager, Queues, Scans und Asteroiden-Vorkommen wird geloescht,
   * sodass der Himmelskoerper wieder als nie bespielt gilt. Aktiv bewohnte
   * Kolonien und Starter-Kolonien bleiben unangetastet.
   */
  async resetUninhabitedColonies(): Promise<StarmapResetUninhabitedResultDto> {
    const inactive = `c."id" NOT IN (SELECT "starterColonyId" FROM "users" WHERE "starterColonyId" IS NOT NULL)
       AND (c."isAbandoned" = true OR c."userId" IS NULL)`;
    return this.entityManager.transaction(async (manager) => {
      const rows: { id: number; celestialObjectId: number | null }[] =
        await manager.query(
          `SELECT c."id", c."celestialObjectId" FROM "colonies" c WHERE ${inactive}`,
        );
      const skippedInhabited: { count: string }[] = await manager.query(
        `SELECT COUNT(*) AS count FROM "colonies" c WHERE NOT (${inactive})`,
      );
      const colonyIds = rows.map((r) => r.id);
      const objectIds = [
        ...new Set(
          rows
            .map((r) => r.celestialObjectId)
            .filter((id): id is number => id != null),
        ),
      ];
      await purgeColonies(manager, colonyIds);
      // Vorkommen nur fuer Objekte loeschen, die keine aktive Kolonie mehr tragen.
      if (objectIds.length > 0) {
        await manager.query(
          `DELETE FROM "asteroid_resource_deposits" d
           WHERE d."celestialObjectId" = ANY($1)
             AND NOT EXISTS (
               SELECT 1 FROM "colonies" c WHERE c."celestialObjectId" = d."celestialObjectId"
             )`,
          [objectIds],
        );
      }
      return {
        removedColonies: colonyIds.length,
        resetObjects: objectIds.length,
        skippedInhabited: Number(skippedInhabited[0]?.count ?? 0),
      };
    });
  }

  async initializeSystemGrid(
    systemId: number,
    input: StarmapInitializeGridDto,
  ): Promise<StarmapOperationResultDto> {
    const system = await this.systemRepo.findOneBy({ id: systemId });
    if (!system) throw new NotFoundException('Star system not found');

    const fieldType = await this.fieldTypeRepo.findOneBy({
      id: input.defaultFieldTypeId,
    });
    if (!fieldType) throw new NotFoundException('Field type not found');
    if (fieldType.category === 'nebula' || fieldType.category === 'system_nebula' || fieldType.key === 'NEBULA') throw new BadRequestException('Nebelfelder sind nur auf der Galaxiekarte erlaubt');

    const existing = await this.systemFieldRepo.count({
      where: { starSystemId: systemId },
    });
    if (existing > 0) {
      throw new BadRequestException('System grid already initialized');
    }

    const rows: SystemField[] = [];
    for (let sy = 1; sy <= system.maxY; sy++) {
      for (let sx = 1; sx <= system.maxX; sx++) {
        rows.push(
          this.systemFieldRepo.create({
            starSystemId: systemId,
            sx,
            sy,
            fieldTypeId: fieldType.id,
            celestialObjectId: null,
            isPassable: fieldType.passable,
            energyCost: fieldType.energyCost,
            damage: fieldType.damage,
            effects: fieldType.effects,
            regionKey: null,
            adminRegionKey: null,
            influenceAreaId: null,
            borderMask: null,
          }),
        );
      }
    }

    await this.systemFieldRepo.save(rows, { chunk: 500 });
    return { created: rows.length };
  }

  async updateSystemField(
    fieldId: number,
    patch: StarmapUpdateSystemFieldDto,
  ): Promise<StarmapSystemFieldDto> {
    const field = await this.systemFieldRepo.findOneBy({ id: fieldId });
    if (!field) throw new NotFoundException('System field not found');

    const previousFieldType = await this.fieldTypeRepo.findOneBy({
      id: field.fieldTypeId,
    });
    let fieldType = previousFieldType;
    if (patch.fieldTypeId !== undefined) {
      const requested = await this.fieldTypeRepo.findOneBy({
        id: patch.fieldTypeId,
      });
      if (!requested) throw new NotFoundException('Field type not found');
      if (requested.category === 'nebula' || requested.category === 'system_nebula' || requested.key === 'NEBULA') throw new BadRequestException('Nebelfelder sind nur auf der Galaxiekarte erlaubt');
      fieldType = requested;
      field.fieldTypeId = requested.id;
      field.isPassable = requested.passable;
      field.energyCost = requested.energyCost;
      field.damage = requested.damage;
      field.effects = requested.effects;
    }

    if (patch.celestialObjectId !== undefined) {
      field.celestialObjectId = patch.celestialObjectId;
    }

    await this.reconcileAsteroidField(
      field,
      asteroidClassIdForFieldTypeKey(fieldType?.key),
      asteroidClassIdForFieldTypeKey(previousFieldType?.key) != null,
    );
    if (patch.regionKey !== undefined) {
      field.regionKey = patch.regionKey;
    }
    if (patch.adminRegionKey !== undefined) {
      field.adminRegionKey = patch.adminRegionKey;
    }
    if (patch.influenceAreaId !== undefined) {
      field.influenceAreaId = patch.influenceAreaId;
    }
    if (patch.borderMask !== undefined) {
      field.borderMask = patch.borderMask;
    }

    const updatedField = await this.systemFieldRepo.save(field);
    const hydratedField = await this.systemFieldRepo.findOne({
      where: { id: updatedField.id },
      relations: ['fieldType', 'celestialObject'],
    });
    if (!hydratedField) throw new NotFoundException('System field not found');

    return this.toSystemFieldDto(hydratedField);
  }

  /**
   * Haelt Asteroiden-Feldtyp und Himmelsobjekt konsistent: Ein Asteroidenfeld
   * bekommt automatisch ein kolonisierbares Asteroiden-Objekt, ein Planet oder
   * Mond kann nicht auf einem Asteroidenfeld liegen (und umgekehrt).
   */
  private async reconcileAsteroidField(
    field: SystemField,
    asteroidClassId: number | null,
    wasAsteroidField: boolean,
  ): Promise<void> {
    const current = field.celestialObjectId
      ? await this.objectRepo.findOneBy({ id: field.celestialObjectId })
      : null;
    const isAsteroid = current?.objectType === CelestialObjectType.ASTEROID;

    if (asteroidClassId == null) {
      // Feld verliert den Asteroiden-Typ: das automatisch angelegte Objekt geht mit.
      if (wasAsteroidField && current && isAsteroid) {
        const [{ count }] = await this.entityManager.query(
          `SELECT COUNT(*)::int AS count FROM "colonies" WHERE "celestialObjectId" = $1`,
          [current.id],
        );
        if (count > 0) {
          throw new BadRequestException(
            'Asteroid ist besiedelt, der Feldtyp kann nicht geaendert werden',
          );
        }
        field.celestialObjectId = null;
        await this.objectRepo.delete({ id: current.id });
      }
      return;
    }

    if (current && !isAsteroid) {
      throw new BadRequestException(
        'Planeten und Monde koennen kein Asteroidenfeld sein: ein Feld traegt entweder ein Asteroidenfeld oder einen Planeten/Mond',
      );
    }
    if (current) return;
    const created = await this.objectRepo.save(
      this.objectRepo.create({
        systemId: field.starSystemId,
        objectType: CelestialObjectType.ASTEROID,
        name: null,
        posX: field.sx,
        posY: field.sy,
        classId: asteroidClassId,
        isColonizable: true,
      }),
    );
    field.celestialObjectId = created.id;
  }

  async updateCelestialObject(
    objectId: number,
    patch: StarmapUpdateCelestialObjectDto,
  ): Promise<StarmapCelestialObjectDto> {
    const object = await this.objectRepo.findOneBy({ id: objectId });
    if (!object) throw new NotFoundException('Celestial object not found');

    if (patch.name !== undefined) {
      object.name = patch.name?.trim() || null;
    }
    if (patch.description !== undefined) {
      if (patch.description && patch.description.length > 2000) {
        throw new BadRequestException(
          'Celestial object description is too long',
        );
      }
      object.description = patch.description?.trim() || null;
    }

    const updatedObject = await this.objectRepo.save(object);
    return this.toCelestialObjectDto(updatedObject);
  }

  private async generateSystemContent(
    system: StarSystem,
    systemType: StarmapSystemTypeOption,
  ): Promise<void> {
    const existingGrid = await this.systemFieldRepo.count({
      where: { starSystemId: system.id },
    });
    if (existingGrid > 0) return;

    const layout = this.systemGenerator.createLayout(
      system.name,
      systemType.id,
    );
    system.maxX = layout.width;
    system.maxY = layout.height;
    await this.systemRepo.save(system);
    await this.persistGeneratedLayout(system, layout);
  }

  private async persistGeneratedLayout(
    system: StarSystem,
    layout: ReturnType<StarmapSystemGeneratorService['createLayout']>,
  ): Promise<void> {
    const fieldTypes = await this.fieldTypeRepo.find();
    const fieldTypeByKey = new Map(
      fieldTypes.map((fieldType) => [fieldType.key, fieldType]),
    );

    const objects = await this.objectRepo.save(
      layout.objects.map((object) =>
        this.objectRepo.create({
          systemId: system.id,
          objectType: object.objectType,
          name: object.name,
          posX: object.posX,
          posY: object.posY,
          classId: object.classId,
          isColonizable: object.isColonizable,
        }),
      ),
    );

    const objectByKey = new Map<string, CelestialObject>();
    layout.objects.forEach((object, index) => {
      const savedObject = objects[index];
      if (savedObject) objectByKey.set(object.key, savedObject);
    });

    const fieldTypeById = new Map(fieldTypes.map((ft) => [ft.id, ft]));

    const rows = layout.fields.map((field) => {
      const fieldType = field.fieldTypeId
        ? fieldTypeById.get(field.fieldTypeId)
        : (fieldTypeByKey.get(field.fieldTypeKey) ??
          fieldTypeByKey.get('EMPTY_SPACE'));
      if (!fieldType) {
        throw new NotFoundException(
          `Field type ${field.fieldTypeId ?? field.fieldTypeKey} not found`,
        );
      }
      const celestialObject = field.objectKey
        ? (objectByKey.get(field.objectKey) ?? null)
        : null;

      return this.systemFieldRepo.create({
        starSystemId: system.id,
        sx: field.sx,
        sy: field.sy,
        fieldTypeId: fieldType.id,
        celestialObjectId: celestialObject?.id ?? null,
        isPassable: fieldType.passable,
        energyCost: fieldType.energyCost,
        damage: fieldType.damage,
        effects: fieldType.effects,
        regionKey: field.regionKey ?? null,
        adminRegionKey: field.adminRegionKey ?? null,
        influenceAreaId: field.influenceAreaId ?? null,
        borderMask: field.borderMask ?? null,
      });
    });

    await this.systemFieldRepo.save(rows, { chunk: 500 });
  }

  private async attachSystemToGalaxyField(
    system: StarSystem,
    systemTypeId: number,
  ): Promise<void> {
    const systemFieldType = await this.fieldTypeRepo.findOne({
      where: { key: 'STAR_SYSTEM' },
    });
    const galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId: system.layerId, cx: system.cx, cy: system.cy },
    });
    if (galaxyField && systemFieldType) {
      galaxyField.systemTypeId = systemTypeId;
      galaxyField.starSystemId = system.id;
      galaxyField.fieldTypeId = systemFieldType.id;
      galaxyField.isPassable = systemFieldType.passable;
      galaxyField.energyCost = systemFieldType.energyCost;
      galaxyField.damage = systemFieldType.damage;
      galaxyField.effectFlags = systemFieldType.effects;
      await this.galaxyFieldRepo.save(galaxyField);
    }
  }

  private async applyDefaultStarWarsFactionZones(
    layerId: number,
  ): Promise<void> {
    await this.entityManager.query(
      `UPDATE "galaxy_fields"
       SET "factionZone" = CASE
         WHEN cx <= 40 AND cy <= 60 THEN 'REBEL'
         WHEN cx >= 81 AND cy >= 61 THEN 'EMPIRE'
         WHEN cx BETWEEN 41 AND 80 OR cy BETWEEN 41 AND 80 THEN 'CONTESTED'
         ELSE 'UNKNOWN'
       END
       WHERE "layerId" = $1`,
      [layerId],
    );
  }

  private async seedDefaultPlayableSystemFields(
    layerId: number,
  ): Promise<number> {
    const systemFieldType = await this.fieldTypeRepo.findOne({
      where: { key: 'STAR_SYSTEM' },
    });
    if (!systemFieldType)
      throw new NotFoundException('STAR_SYSTEM field type not found');

    const existingPlayableSystems = await this.systemRepo.count({
      where: { layerId, landmarkKey: IsNull() },
    });
    if (existingPlayableSystems > 0) return 0;

    const perFaction = 36;
    const [rebelCandidates, empireCandidates] = await Promise.all([
      this.getPlayableFieldCandidates(layerId, FactionZone.REBEL),
      this.getPlayableFieldCandidates(layerId, FactionZone.EMPIRE),
    ]);

    const rebelFields = this.pickSpreadOutFields(
      rebelCandidates,
      perFaction,
      'rebel-starter-systems',
    );
    const empireFields = this.pickSpreadOutFields(
      empireCandidates,
      perFaction,
      'empire-starter-systems',
    );
    const fields = [...rebelFields, ...empireFields];

    for (const field of fields) {
      field.fieldTypeId = systemFieldType.id;
      field.systemTypeId = this.pickWeightedSystemType();
      field.isPassable = systemFieldType.passable;
      field.energyCost = systemFieldType.energyCost;
      field.damage = systemFieldType.damage;
      field.effectFlags = systemFieldType.effects;
    }

    await this.galaxyFieldRepo.save(fields, { chunk: 500 });
    return fields.length;
  }

  private getPlayableFieldCandidates(
    layerId: number,
    factionZone: FactionZone,
  ): Promise<GalaxyField[]> {
    return this.galaxyFieldRepo
      .createQueryBuilder('field')
      .where('field.layerId = :layerId', { layerId })
      .andWhere('field.starSystemId IS NULL')
      .andWhere('field.systemTypeId IS NULL')
      .andWhere('field.factionZone = :factionZone', { factionZone })
      .orderBy('field.cy', 'ASC')
      .addOrderBy('field.cx', 'ASC')
      .getMany();
  }

  private pickSpreadOutFields(
    candidates: GalaxyField[],
    targetCount: number,
    salt: string,
  ): GalaxyField[] {
    const shuffled = [...candidates].sort(
      (a, b) =>
        this.hashString(`${salt}:${a.cx}:${a.cy}`) -
        this.hashString(`${salt}:${b.cx}:${b.cy}`),
    );
    const selected: GalaxyField[] = [];
    let minDistance = 6;

    while (selected.length < targetCount && minDistance >= 1) {
      for (const field of shuffled) {
        if (selected.length >= targetCount) break;
        if (selected.some((entry) => entry.id === field.id)) continue;
        const tooClose = selected.some(
          (entry) =>
            Math.abs(entry.cx - field.cx) + Math.abs(entry.cy - field.cy) <
            minDistance,
        );
        if (!tooClose) selected.push(field);
      }
      minDistance--;
    }

    return selected.slice(0, targetCount);
  }

  private async generateSystemName(): Promise<string> {
    const usedSystems = await this.systemRepo.find({ select: { name: true } });
    const usedNames = new Set(
      usedSystems.map((system) => system.name.toLowerCase()),
    );
    const nextName = AUTO_SYSTEM_NAMES.find(
      (name) => !usedNames.has(name.toLowerCase()),
    );
    if (nextName) return nextName;
    return `System-${usedSystems.length + 1}`;
  }

  private resolvePresetCoordinate(
    layer: Layer,
    entry: Pick<StarWarsLandmarkPresetEntry, 'grid' | 'key' | 'name'>,
  ): { cx: number; cy: number } {
    return this.resolveGridCoordinate(
      layer,
      entry.grid,
      entry.key || entry.name,
    );
  }

  private resolveGridCoordinate(
    layer: Layer,
    grid: string,
    salt: string,
  ): { cx: number; cy: number } {
    const match = /^([A-W])-(\d{1,2})$/i.exec(grid.trim());
    if (!match)
      return {
        cx: Math.ceil(layer.width / 2),
        cy: Math.ceil(layer.height / 2),
      };

    const column = match[1].toUpperCase().charCodeAt(0) - 'A'.charCodeAt(0);
    const row = Number(match[2]) - 1;
    const columns = 23;
    const rows = 21;
    const cellWidth = layer.width / columns;
    const cellHeight = layer.height / rows;
    const hash = this.hashString(salt);
    const offsetX = ((hash % 997) / 996 - 0.5) * 0.68;
    const offsetY = (((hash >> 10) % 997) / 996 - 0.5) * 0.68;
    const rawX = (column + 0.5 + offsetX) * cellWidth;
    const rawY = (row + 0.5 + offsetY) * cellHeight;

    return {
      cx: Math.max(1, Math.min(layer.width, Math.round(rawX))),
      cy: Math.max(1, Math.min(layer.height, Math.round(rawY))),
    };
  }

  private hashString(value: string): number {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index++) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  private starWarsCategoryFromRegion(
    region: string,
  ): StarWarsLandmarkPresetEntry['category'] {
    const normalized = region.toLowerCase();
    if (normalized.includes('core')) return 'CORE';
    if (normalized.includes('colonies')) return 'COLONIES';
    if (normalized.includes('inner')) return 'INNER_RIM';
    if (normalized.includes('mid')) return 'MID_RIM';
    if (normalized.includes('expansion')) return 'EXPANSION_REGION';
    if (normalized.includes('unknown')) return 'UNKNOWN_REGIONS';
    if (normalized.includes('hutt')) return 'HUTT_SPACE';
    if (normalized.includes('wild')) return 'WILD_SPACE';
    return 'OUTER_RIM';
  }

  private starWarsSystemTypeFromRegion(region: string): number {
    const category = this.starWarsCategoryFromRegion(region);
    if (category === 'CORE' || category === 'COLONIES') return 1050;
    if (category === 'UNKNOWN_REGIONS') return 1067;
    if (category === 'HUTT_SPACE') return 1058;
    if (category === 'WILD_SPACE') return 1068;
    if (category === 'OUTER_RIM') return 1057;
    return 1058;
  }

  private factionZoneForStarWarsCategory(category: string | null): FactionZone {
    if (category === 'CORE' || category === 'COLONIES')
      return FactionZone.EMPIRE;
    if (category === 'HUTT_SPACE') return FactionZone.CONTESTED;
    if (category === 'UNKNOWN_REGIONS' || category === 'WILD_SPACE') {
      return FactionZone.UNKNOWN;
    }
    return FactionZone.NEUTRAL;
  }

  private async findLandmarkPlacement(
    layerId: number,
    targetCx: number,
    targetCy: number,
    landmarkKey: string,
  ): Promise<{ cx: number; cy: number }> {
    const existingAtTarget = await this.systemRepo.findOneBy({
      layerId,
      cx: targetCx,
      cy: targetCy,
    });
    if (!existingAtTarget || existingAtTarget.landmarkKey === landmarkKey) {
      return { cx: targetCx, cy: targetCy };
    }

    for (let radius = 1; radius <= 4; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          const cx = targetCx + dx;
          const cy = targetCy + dy;
          if (cx < 1 || cy < 1) continue;
          const existing = await this.systemRepo.findOneBy({ layerId, cx, cy });
          if (!existing) return { cx, cy };
        }
      }
    }

    return { cx: targetCx, cy: targetCy };
  }

  private async attachLandmarkToGalaxyField(
    system: StarSystem,
    systemFieldType: GalaxyFieldType,
    emptyFieldType: GalaxyFieldType,
  ): Promise<void> {
    await this.galaxyFieldRepo.update(
      { layerId: system.layerId, starSystemId: system.id },
      { starSystemId: null },
    );

    let galaxyField = await this.galaxyFieldRepo.findOne({
      where: { layerId: system.layerId, cx: system.cx, cy: system.cy },
    });

    if (!galaxyField) {
      galaxyField = this.galaxyFieldRepo.create({
        layerId: system.layerId,
        cx: system.cx,
        cy: system.cy,
        fieldTypeId: emptyFieldType.id,
        factionZone: FactionZone.NEUTRAL,
        systemTypeId: null,
        starSystemId: null,
        isPassable: emptyFieldType.passable,
        energyCost: emptyFieldType.energyCost,
        damage: emptyFieldType.damage,
        effectFlags: emptyFieldType.effects,
        effects: emptyFieldType.effects,
      });
    }

    galaxyField.fieldTypeId = systemFieldType.id;
    galaxyField.systemTypeId = system.systemTypeId;
    galaxyField.starSystemId = system.id;
    galaxyField.factionZone = this.factionZoneForStarWarsCategory(
      system.landmarkCategory,
    );
    if (!galaxyField.adminRegionKey && system.landmarkCategory) {
      galaxyField.adminRegionKey = `SW_${system.landmarkCategory}`;
    }
    galaxyField.isPassable = systemFieldType.passable;
    galaxyField.energyCost = systemFieldType.energyCost;
    galaxyField.damage = systemFieldType.damage;
    galaxyField.effectFlags = systemFieldType.effects;
    galaxyField.effects = systemFieldType.effects;
    await this.galaxyFieldRepo.save(galaxyField);
  }

  private async purgeSystemContent(systemId: number): Promise<void> {
    await this.systemFieldRepo.delete({ starSystemId: systemId });
    await this.objectRepo.delete({ systemId });
  }

  private async ensureLandmarkSystemContent(
    system: StarSystem,
    systemTypeId: number,
  ): Promise<void> {
    const existingGrid = await this.systemFieldRepo.count({
      where: { starSystemId: system.id },
    });
    if (existingGrid === 0) {
      const systemType = this.requireSystemType(systemTypeId);
      await this.generateSystemContent(system, systemType);
    }
    await this.objectRepo.update(
      { systemId: system.id },
      { isColonizable: false },
    );
  }

  private requireSystemType(systemTypeId: number): StarmapSystemTypeOption {
    const systemType = STARMAP_SYSTEM_TYPE_OPTIONS.find(
      (entry) => entry.id === systemTypeId,
    );
    if (!systemType) {
      throw new BadRequestException('Invalid system type');
    }
    return systemType;
  }

  private toFieldTypeDto(fieldType: GalaxyFieldType): StarmapFieldTypeDto {
    return {
      id: fieldType.id,
      key: fieldType.key,
      name: fieldType.name,
      passable: fieldType.passable,
      energyCost: fieldType.energyCost,
      damage: fieldType.damage,
      isSystem: fieldType.isSystem,
      colorKey: fieldType.colorKey,
      category: fieldType.category,
      miningResources: fieldType.miningResources ?? [],
    };
  }

  private toLayerDto(layer: Layer): StarmapLayerDto {
    return {
      id: layer.id,
      name: layer.name,
      width: layer.width,
      height: layer.height,
      sectorSize: layer.sectorSize,
      isDefault: layer.isDefault,
      isFinished: layer.isFinished,
      isHidden: layer.isHidden,
      awardKey: layer.awardKey,
    };
  }

  private toSystemListItemDto(system: StarSystem): StarmapSystemListItemDto {
    return {
      id: system.id,
      name: system.name,
      cx: system.cx,
      cy: system.cy,
      maxX: system.maxX,
      maxY: system.maxY,
      systemTypeId: system.systemTypeId,
      systemTypeName: this.getSystemTypeName(system.systemTypeId),
      isLandmark: system.isLandmark,
      landmarkKey: system.landmarkKey,
      landmarkCategory: system.landmarkCategory,
    };
  }

  private getSystemTypeName(systemTypeId: number): string {
    return SYSTEM_TYPE_BY_ID[systemTypeId]?.name ?? `Typ ${systemTypeId}`;
  }

  private toGalaxyFieldDto(field: GalaxyField): StarmapGalaxyFieldDto {
    return {
      id: field.id,
      cx: field.cx,
      cy: field.cy,
      fieldTypeId: field.fieldTypeId,
      systemTypeId: field.systemTypeId,
      factionZone: field.factionZone,
      adminRegionKey: field.adminRegionKey,
      starSystemId: field.starSystemId,
      regionId: field.regionId,
      borderTypeId: field.borderTypeId,
      effects: field.effects,
      passableOverride: field.passableOverride,
      ...(nebulaVisualForField(field) ? { nebulaVisual: nebulaVisualForField(field) } : {}),
      fieldType: this.toFieldTypeDto(field.fieldType),
      starSystem: field.starSystem
        ? this.toSystemListItemDto(field.starSystem)
        : null,
    };
  }

  private toRegionDto(region: MapRegion): StarmapMapRegionDto {
    return {
      id: region.id,
      layerId: region.layerId,
      name: region.name,
      description: region.description,
      colorKey: region.colorKey,
    };
  }

  private toBorderTypeDto(bt: BorderType): StarmapBorderTypeDto {
    return {
      id: bt.id,
      name: bt.name,
      colorKey: bt.colorKey,
      style: bt.style,
    };
  }

  private toSystemFieldDto(field: SystemField): StarmapSystemFieldDto {
    return {
      id: field.id,
      sx: field.sx,
      sy: field.sy,
      fieldTypeId: field.fieldTypeId,
      celestialObjectId: field.celestialObjectId,
      isPassable: field.isPassable,
      energyCost: field.energyCost,
      damage: field.damage,
      effects: field.effects ?? [],
      regionKey: field.regionKey,
      adminRegionKey: field.adminRegionKey,
      influenceAreaId: field.influenceAreaId,
      borderMask: field.borderMask,
      fieldType: this.toFieldTypeDto(field.fieldType),
      celestialObject: field.celestialObject
        ? this.toCelestialObjectDto(field.celestialObject)
        : null,
    };
  }

  private toCelestialObjectDto(
    object: CelestialObject,
  ): StarmapCelestialObjectDto {
    return {
      id: object.id,
      objectType: object.objectType,
      name: object.name,
      description: object.description,
      posX: object.posX,
      posY: object.posY,
      classId: object.classId,
      isColonizable: object.isColonizable,
    };
  }

  private pickWeightedSystemType(): number {
    const totalWeight = Object.values(RARITY_WEIGHTS).reduce(
      (s, w) => s + w,
      0,
    );
    let roll = Math.random() * totalWeight;
    let selectedRarity = 'COMMON';
    for (const [rarity, weight] of Object.entries(RARITY_WEIGHTS)) {
      roll -= weight;
      if (roll <= 0) {
        selectedRarity = rarity;
        break;
      }
    }
    const candidates = SYSTEM_TYPE_DEFINITIONS.filter(
      (d) => d.rarity === selectedRarity,
    );
    return candidates[Math.floor(Math.random() * candidates.length)].id;
  }

  private rollBonusFieldAmount(): number {
    const roll = Math.random() * 100;
    if (roll < 1) return 0;
    if (roll < 11) return 1;
    if (roll < 74) return 2;
    return 3;
  }

  private async getLayerColonyBindings(layerId: number): Promise<any[]> {
    return this.entityManager.query(
      `
        SELECT
          c."id" AS "colonyId",
          c."name" AS "colonyName",
          c."userId" AS "userId",
          c."starSystemId" AS "sourceSystemId",
          c."celestialObjectId" AS "sourceCelestialObjectId",
          COALESCE(s."name", os."name") AS "systemName",
          COALESCE(s."cx", os."cx") AS "systemCx",
          COALESCE(s."cy", os."cy") AS "systemCy",
          co."objectType" AS "objectType",
          co."name" AS "objectName",
          co."posX" AS "objectPosX",
          co."posY" AS "objectPosY",
          co."classId" AS "objectClassId"
        FROM "colonies" c
        LEFT JOIN "star_systems" s ON s."id" = c."starSystemId"
        LEFT JOIN "celestial_objects" co ON co."id" = c."celestialObjectId"
        LEFT JOIN "star_systems" os ON os."id" = co."systemId"
        WHERE s."layerId" = $1 OR os."layerId" = $1
      `,
      [layerId],
    );
  }

  private systemImportIdentity(input: {
    name?: string | null;
    cx?: number | string | null;
    cy?: number | string | null;
  }): string | null {
    if (input.cx == null || input.cy == null) return null;
    return `${Number(input.cx)}:${Number(input.cy)}:${input.name ?? ''}`;
  }

  private objectImportIdentity(
    systemIdentity: string | null,
    input: {
      objectType?: number | string | null;
      name?: string | null;
      objectName?: string | null;
      posX?: number | string | null;
      posY?: number | string | null;
      objectPosX?: number | string | null;
      objectPosY?: number | string | null;
      classId?: number | string | null;
      objectClassId?: number | string | null;
    },
  ): string | null {
    if (!systemIdentity) return null;
    const posX = input.posX ?? input.objectPosX;
    const posY = input.posY ?? input.objectPosY;
    if (input.objectType == null || posX == null || posY == null) return null;
    const name = input.name ?? input.objectName ?? '';
    const classId = input.classId ?? input.objectClassId ?? '';
    return `${systemIdentity}:${Number(input.objectType)}:${Number(posX)}:${Number(posY)}:${name}:${classId}`;
  }

  async exportLayer(layerId: number) {
    const layer = await this.layerRepo.findOneOrFail({
      where: { id: layerId },
    });
    const fieldTypes = await this.fieldTypeRepo.find();
    const borderTypes = await this.borderTypeRepo.find();
    const regions = await this.regionRepo.find({ where: { layerId } });
    const galaxyFields = await this.galaxyFieldRepo.find({
      where: { layerId },
      relations: ['fieldType'],
    });
    const systems = await this.systemRepo.find({
      where: { layerId },
      relations: ['celestialObjects'],
    });
    const systemFields = await this.systemFieldRepo
      .createQueryBuilder('sf')
      .innerJoin('sf.starSystem', 's')
      .where('s."layerId" = :layerId', { layerId })
      .leftJoinAndSelect('sf.fieldType', 'ft')
      .getMany();
    const routes = await this.hyperspaceRouteRepo.find({ where: { layerId } });
    const segments = await this.hyperspaceRouteSegmentRepo
      .createQueryBuilder('seg')
      .innerJoin('seg.route', 'r')
      .where('r."layerId" = :layerId', { layerId })
      .leftJoinAndSelect('seg.fromSystem', 'fs')
      .leftJoinAndSelect('seg.toSystem', 'ts')
      .addSelect(['seg.routeId', 'seg.sortOrder', 'seg.controlPointJson'])
      .getMany();
    const wormholes: any[] = await this.entityManager.query(
      `SELECT * FROM "wormholes" WHERE "entryLayerId" = $1 OR "exitLayerId" = $1`,
      [layerId],
    );
    const colonyBindings = await this.getLayerColonyBindings(layerId);

    const fieldTypeMap = new Map(fieldTypes.map((ft) => [ft.id, ft.key]));
    const systemFieldsBySystem = new Map<number, typeof systemFields>();
    for (const sf of systemFields) {
      const arr = systemFieldsBySystem.get(sf.starSystemId) ?? [];
      arr.push(sf);
      systemFieldsBySystem.set(sf.starSystemId, arr);
    }
    const segmentsByRoute = new Map<number, typeof segments>();
    for (const seg of segments) {
      const arr = segmentsByRoute.get(seg.routeId) ?? [];
      arr.push(seg);
      segmentsByRoute.set(seg.routeId, arr);
    }
    const objectIndexById = new Map<number, number>();
    for (const system of systems) {
      (system.celestialObjects ?? []).forEach((object, index) => {
        objectIndexById.set(object.id, index);
      });
    }

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      layer: {
        name: layer.name,
        width: layer.width,
        height: layer.height,
        sectorSize: layer.sectorSize,
      },
      fieldTypes: fieldTypes.map((ft) => ({
        key: ft.key,
        name: ft.name,
        passable: ft.passable,
        energyCost: ft.energyCost,
        damage: ft.damage,
        isSystem: ft.isSystem,
        colorKey: ft.colorKey,
      })),
      borderTypes: borderTypes.map((bt) => ({
        name: bt.name,
        colorKey: bt.colorKey,
        style: bt.style,
      })),
      regions: regions.map((r) => ({
        name: r.name,
        description: r.description,
        colorKey: r.colorKey,
      })),
      galaxyFields: galaxyFields.map((f) => ({
        cx: f.cx,
        cy: f.cy,
        fieldTypeKey:
          f.fieldType?.key ?? fieldTypeMap.get(f.fieldTypeId) ?? 'EMPTY_SPACE',
        factionZone: f.factionZone,
        adminRegionKey: f.adminRegionKey,
        effects: f.effects,
        passableOverride: f.passableOverride,
        systemTypeId: f.systemTypeId,
      })),
      systems: systems.map((s) => ({
        sourceId: s.id,
        importIdentity: this.systemImportIdentity(s),
        name: s.name,
        cx: s.cx,
        cy: s.cy,
        systemTypeId: s.systemTypeId,
        maxX: s.maxX,
        maxY: s.maxY,
        isLandmark: s.isLandmark,
        landmarkKey: s.landmarkKey,
        landmarkCategory: s.landmarkCategory,
        bonusFields: s.bonusFields,
        celestialObjects: (s.celestialObjects ?? []).map((o) => ({
          sourceId: o.id,
          importIdentity: this.objectImportIdentity(
            this.systemImportIdentity(s),
            o,
          ),
          objectType: o.objectType,
          name: o.name,
          description: o.description,
          posX: o.posX,
          posY: o.posY,
          classId: o.classId,
          isColonizable: o.isColonizable,
          surfaceWidth: o.surfaceWidth,
          surfaceHeight: o.surfaceHeight,
          terrainSeed: o.terrainSeed,
        })),
        fields: (systemFieldsBySystem.get(s.id) ?? []).map((sf) => ({
          sx: sf.sx,
          sy: sf.sy,
          fieldTypeKey:
            sf.fieldType?.key ??
            fieldTypeMap.get(sf.fieldTypeId) ??
            'EMPTY_SPACE',
          isPassable: sf.isPassable,
          energyCost: sf.energyCost,
          damage: sf.damage,
          effects: sf.effects,
          celestialObjectIndex:
            sf.celestialObjectId == null
              ? null
              : (objectIndexById.get(sf.celestialObjectId) ?? null),
          regionKey: sf.regionKey,
          adminRegionKey: sf.adminRegionKey,
          influenceAreaId: sf.influenceAreaId,
          borderMask: sf.borderMask,
        })),
      })),
      hyperspaceRoutes: routes.map((r) => ({
        key: r.key,
        name: r.name,
        color: r.color,
        sortOrder: r.sortOrder,
        segments: (segmentsByRoute.get(r.id) ?? []).map((seg) => ({
          fromSystemName: seg.fromSystem?.name,
          toSystemName: seg.toSystem?.name,
          sortOrder: seg.sortOrder,
          controlPoints: seg.controlPointJson,
        })),
      })),
      colonyBindings: colonyBindings.map((binding) => ({
        colonyId: Number(binding.colonyId),
        colonyName: binding.colonyName,
        userId: binding.userId == null ? null : Number(binding.userId),
        sourceSystemId:
          binding.sourceSystemId == null
            ? null
            : Number(binding.sourceSystemId),
        sourceCelestialObjectId:
          binding.sourceCelestialObjectId == null
            ? null
            : Number(binding.sourceCelestialObjectId),
        systemIdentity: this.systemImportIdentity({
          name: binding.systemName,
          cx: binding.systemCx,
          cy: binding.systemCy,
        }),
        objectIdentity: this.objectImportIdentity(
          this.systemImportIdentity({
            name: binding.systemName,
            cx: binding.systemCx,
            cy: binding.systemCy,
          }),
          binding,
        ),
      })),
      wormholes: wormholes.map((w) => ({
        entryCx: w.entryCx,
        entryCy: w.entryCy,
        exitCx: w.exitCx,
        exitCy: w.exitCy,
        isBidirectional: w.isBidirectional,
        isRandomExit: w.isRandomExit,
        name: w.name,
        isActive: w.isActive,
      })),
    };
  }

  async importLayer(data: any) {
    const {
      layer: layerData,
      fieldTypes: ftData,
      borderTypes: btData,
      regions: regData,
      galaxyFields: gfData,
      systems: sysData,
      hyperspaceRoutes: routeData,
      wormholes: whData,
      colonyBindings: colonyBindingData,
    } = data;

    // 1. Ensure field types
    for (const ft of ftData ?? []) {
      const existing = await this.fieldTypeRepo.findOne({
        where: { key: ft.key },
      });
      if (!existing)
        await this.fieldTypeRepo.save(this.fieldTypeRepo.create(ft));
    }
    const fieldTypes = await this.fieldTypeRepo.find();
    const ftByKey = new Map(fieldTypes.map((ft) => [ft.key, ft]));

    // 2. Ensure border types
    for (const bt of btData ?? []) {
      const existing = await this.borderTypeRepo.findOne({
        where: { name: bt.name },
      });
      if (!existing)
        await this.borderTypeRepo.save(this.borderTypeRepo.create(bt));
    }

    // 3. Create or find layer
    let layer = await this.layerRepo.findOne({
      where: { name: layerData.name },
    });
    if (!layer) {
      layer = await this.layerRepo.save(
        this.layerRepo.create({
          name: layerData.name,
          width: layerData.width,
          height: layerData.height,
          sectorSize: layerData.sectorSize,
        }),
      );
    }
    const layerId = layer.id;

    const existingColonyBindings = await this.getLayerColonyBindings(layerId);

    // 4. Clear existing data for layer
    await this.entityManager.query(
      `DELETE FROM "hyperspace_route_segments" WHERE "routeId" IN (SELECT id FROM "hyperspace_routes" WHERE "layerId" = $1)`,
      [layerId],
    );
    await this.hyperspaceRouteRepo.delete({ layerId });
    await this.systemFieldRepo
      .createQueryBuilder()
      .delete()
      .where(
        `"starSystemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = :layerId)`,
        { layerId },
      )
      .execute();
    await this.objectRepo
      .createQueryBuilder()
      .delete()
      .where(
        `"systemId" IN (SELECT id FROM "star_systems" WHERE "layerId" = :layerId)`,
        { layerId },
      )
      .execute();
    await this.galaxyFieldRepo.delete({ layerId });
    await this.systemRepo.delete({ layerId });
    await this.regionRepo.delete({ layerId });
    await this.entityManager.query(
      `DELETE FROM "wormholes" WHERE "entryLayerId" = $1 OR "exitLayerId" = $1`,
      [layerId],
    );

    // 5. Create regions
    const regionMap = new Map<string, number>();
    for (const r of regData ?? []) {
      const saved = await this.regionRepo.save(
        this.regionRepo.create({ ...r, layerId }) as unknown as MapRegion,
      );
      regionMap.set(r.name, saved.id);
    }

    const importedSystemBindings = new Map<number, number>();
    const importedObjectBindings = new Map<number, number>();
    const systemByIdentity = new Map<string, number>();
    const objectByIdentity = new Map<string, number>();

    // 6. Create systems
    const systemMap = new Map<string, number>();
    for (const s of sysData ?? []) {
      const sys = await this.systemRepo.save(
        this.systemRepo.create({
          name: s.name,
          cx: s.cx,
          cy: s.cy,
          layerId,
          systemTypeId: s.systemTypeId,
          maxX: s.maxX,
          maxY: s.maxY,
          isLandmark: s.isLandmark,
          landmarkKey: s.landmarkKey,
          landmarkCategory: s.landmarkCategory,
          bonusFields: s.bonusFields,
        }),
      );
      systemMap.set(s.name, sys.id);
      if (s.sourceId != null) {
        importedSystemBindings.set(Number(s.sourceId), sys.id);
      }
      const sysIdentity =
        typeof s.importIdentity === 'string'
          ? s.importIdentity
          : this.systemImportIdentity(s);
      if (sysIdentity) systemByIdentity.set(sysIdentity, sys.id);

      // Celestial objects
      const objMap = new Map<number, number>();
      for (let i = 0; i < (s.celestialObjects ?? []).length; i++) {
        const o = s.celestialObjects[i];
        const obj = await this.objectRepo.save(
          this.objectRepo.create({
            systemId: sys.id,
            objectType: o.objectType,
            name: o.name,
            description:
              typeof o.description === 'string' && o.description.trim()
                ? o.description
                : null,
            posX: o.posX,
            posY: o.posY,
            classId: o.classId,
            isColonizable: o.isColonizable,
            surfaceWidth: o.surfaceWidth,
            surfaceHeight: o.surfaceHeight,
            terrainSeed: o.terrainSeed,
          }),
        );
        objMap.set(i, obj.id);
        if (o.sourceId != null) {
          importedObjectBindings.set(Number(o.sourceId), obj.id);
        }
        const objIdentity =
          typeof o.importIdentity === 'string'
            ? o.importIdentity
            : this.objectImportIdentity(sysIdentity, o);
        if (objIdentity) objectByIdentity.set(objIdentity, obj.id);
      }

      // System fields
      const sysFields = (s.fields ?? []).map((f: any) =>
        this.systemFieldRepo.create({
          starSystemId: sys.id,
          sx: f.sx,
          sy: f.sy,
          fieldTypeId:
            ftByKey.get(f.fieldTypeKey)?.id ?? ftByKey.get('EMPTY_SPACE')!.id,
          isPassable: f.isPassable ?? true,
          energyCost: f.energyCost ?? 1,
          damage: f.damage ?? 0,
          effects: f.effects,
          celestialObjectId:
            f.celestialObjectIndex == null
              ? null
              : (objMap.get(Number(f.celestialObjectIndex)) ?? null),
          regionKey: f.regionKey,
          adminRegionKey: f.adminRegionKey,
          influenceAreaId: f.influenceAreaId,
          borderMask: f.borderMask,
        }),
      );
      if (sysFields.length)
        await this.systemFieldRepo.save(sysFields, { chunk: 500 });
    }

    // 7. Create galaxy fields
    const galaxyFields = (gfData ?? []).map((f: any) => {
      const systemName = sysData?.find(
        (s: any) => s.cx === f.cx && s.cy === f.cy,
      )?.name;
      return this.galaxyFieldRepo.create({
        layerId,
        cx: f.cx,
        cy: f.cy,
        fieldTypeId:
          ftByKey.get(f.fieldTypeKey)?.id ?? ftByKey.get('EMPTY_SPACE')!.id,
        factionZone: f.factionZone,
        adminRegionKey: f.adminRegionKey,
        effects: f.effects,
        passableOverride: f.passableOverride,
        systemTypeId: f.systemTypeId,
        starSystemId: systemName ? (systemMap.get(systemName) ?? null) : null,
      });
    });
    if (galaxyFields.length)
      await this.galaxyFieldRepo.save(galaxyFields, { chunk: 500 });

    // 8. Hyperspace routes
    for (const r of routeData ?? []) {
      const route = await this.hyperspaceRouteRepo.save(
        this.hyperspaceRouteRepo.create({
          layerId,
          key: r.key,
          name: r.name,
          color: r.color,
          sortOrder: r.sortOrder,
        }),
      );
      for (const seg of r.segments ?? []) {
        const fromId = seg.fromSystemName
          ? systemMap.get(seg.fromSystemName)
          : null;
        const toId = seg.toSystemName ? systemMap.get(seg.toSystemName) : null;
        if (fromId && toId) {
          await this.hyperspaceRouteSegmentRepo.save(
            this.hyperspaceRouteSegmentRepo.create({
              routeId: route.id,
              fromSystemId: fromId,
              toSystemId: toId,
              sortOrder: seg.sortOrder,
              controlPointJson: seg.controlPoints,
            }),
          );
        }
      }
    }

    const importedColonyBindings = Array.isArray(colonyBindingData)
      ? colonyBindingData
      : [];
    const colonyBindingsToRestore =
      importedColonyBindings.length > 0
        ? importedColonyBindings
        : existingColonyBindings.map((binding) => ({
            colonyId: Number(binding.colonyId),
            sourceSystemId:
              binding.sourceSystemId == null
                ? null
                : Number(binding.sourceSystemId),
            sourceCelestialObjectId:
              binding.sourceCelestialObjectId == null
                ? null
                : Number(binding.sourceCelestialObjectId),
            systemIdentity: this.systemImportIdentity({
              name: binding.systemName,
              cx: binding.systemCx,
              cy: binding.systemCy,
            }),
            objectIdentity: this.objectImportIdentity(
              this.systemImportIdentity({
                name: binding.systemName,
                cx: binding.systemCx,
                cy: binding.systemCy,
              }),
              binding,
            ),
          }));
    const restoredColonyIds: number[] = [];
    for (const binding of colonyBindingsToRestore) {
      const colonyId = Number(binding.colonyId);
      if (!Number.isFinite(colonyId)) continue;
      const restoredSystemId =
        (binding.sourceSystemId == null
          ? null
          : (importedSystemBindings.get(Number(binding.sourceSystemId)) ??
            null)) ??
        (typeof binding.systemIdentity === 'string'
          ? (systemByIdentity.get(binding.systemIdentity) ?? null)
          : null);
      const restoredObjectId =
        (binding.sourceCelestialObjectId == null
          ? null
          : (importedObjectBindings.get(
              Number(binding.sourceCelestialObjectId),
            ) ?? null)) ??
        (typeof binding.objectIdentity === 'string'
          ? (objectByIdentity.get(binding.objectIdentity) ?? null)
          : null);
      if (restoredSystemId || restoredObjectId) {
        await this.entityManager
          .createQueryBuilder()
          .update('colonies')
          .set({
            starSystemId: restoredSystemId,
            celestialObjectId: restoredObjectId,
          })
          .where('id = :colonyId', { colonyId })
          .execute();
        restoredColonyIds.push(colonyId);
      }
    }

    // 9. Wormholes
    for (const w of whData ?? []) {
      await this.entityManager.query(
        `INSERT INTO "wormholes" ("entryLayerId", "entryCx", "entryCy", "exitLayerId", "exitCx", "exitCy", "isBidirectional", "isRandomExit", "name", "isActive") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          layerId,
          w.entryCx,
          w.entryCy,
          layerId,
          w.exitCx,
          w.exitCy,
          w.isBidirectional,
          w.isRandomExit,
          w.name,
          w.isActive,
        ],
      );
    }

    return {
      layerId,
      imported: true,
      restoredColonyBindings: restoredColonyIds.length,
    };
  }
}
