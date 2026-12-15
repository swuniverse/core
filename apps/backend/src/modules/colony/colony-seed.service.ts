import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Colony } from './entities/colony.entity';
import { housingYieldFactor } from './colony-bonus-marker.util';
import { assertOwnedColony, OwnedColony } from './colony-owner.util';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { AsteroidResourceDeposit } from './entities/asteroid-resource-deposit.entity';
import {
  CelestialObject,
  CelestialObjectType,
} from '../starmap/entities/celestial-object.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import {
  ColonyClassDepositDef,
  GameDataService,
} from '../game-data/game-data.service';
import {
  StuColonySurfaceGenerator,
  type StuColonyFieldData,
} from './stu-colony-surface.generator';
import type { SwuBonusMarkerType } from '../starmap/generator/swu-bonus-markers';
import { foundSwuColony } from '../starmap/generator/swu-archetype-registry';
import {
  asteroidSurfaceSeed,
  buildAsteroidSurfaceSnapshot,
  type AsteroidSurfaceSnapshot,
} from './colony-asteroid-surface';
import {
  computeSwuOrbitDistance,
  solarOutputTJ,
} from '../starmap/generator/swu-solar';
import type {
  SwuPlanetArchetype,
  SwuRotationType,
  SwuBodyFeature,
  SwuZoneSlot,
} from '../starmap/generator/swu-planet-archetypes.generator';
const FIELD_TYPES = {
  PLAINS: 801000001,
};

/**
 * Gameplay-Feldtyp fuer SWU-Felder. Es gibt (noch) keine numerische
 * SWU-Code -> fieldType-Zuordnung, aber das ist inzwischen unproblematisch:
 * die Bebaubarkeits- und Terraforming-Pruefung laeuft fuer SWU-Felder
 * zusaetzlich ueber terrainTileId + die Feldkategorien aus
 * swu-field-build-categories.yaml (siehe GameDataService.getCategoriesForTerrainTile
 * und ColonyConstructionService.isBuildingAllowedOnField/terraformField).
 */
const SWU_PLACEHOLDER_FIELD_TYPE = 0;

/** Monde haben nur 7 Orbit-Spalten (Planeten 10) - so breit wie ihre Oberflaeche. */
const SWU_MOON_ORBIT_WIDTH = 7;

/**
 * Aurodium (Latinum)-Vorkommen: jeder Planet/Mond bekommt eines (kein
 * Asteroid, siehe createInitialDepositMining), zufaellig 300-900, komplett
 * unabhaengig von Klasse/Archetyp/Biom. Reines Verbrauchsgut - kein
 * baseProduction-Eintrag, regeneriert also nicht.
 */
export const SWU_AURODIUM_DEPOSIT_COMMODITY_ID = 800000236;
export const SWU_AURODIUM_DEPOSIT_MIN = 300;
export const SWU_AURODIUM_DEPOSIT_MAX = 900;

/** Inklusive Zufallszahl zwischen min und max. */
function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** STU Colonize: amountLeft = random_int(minAmount, maxAmount). */
export function rollDepositAmount(deposit: ColonyClassDepositDef): number {
  return randomInt(deposit.minAmount, deposit.maxAmount);
}

type SwuColonyFieldSeed = {
  fieldIndex: number;
  fieldType: number;
  terrainTileId: string;
  layer: 'ORBIT' | 'SURFACE' | 'UNDERGROUND';
  bonusMarker?: SwuBonusMarkerType | null;
};

const STARTING_COMMODITIES = [
  { commodityId: 800000276, amount: 180 }, // Baumaterial
  { commodityId: 800000343, amount: 50 }, // Kunststoff
  { commodityId: 800000353, amount: 50 }, // Deuterium
  { commodityId: 800000284, amount: 50 }, // Durastahl
];

// STU PlanetColonization: a follow-up colony gets 150 Baumaterial only.
const FOLLOW_UP_STARTING_COMMODITIES = [{ commodityId: 800000276, amount: 150 }];

/** STU first colony via colony ship: Baumaterial, Transparentes Aluminium, Duranium, Deuterium. */
export const FIRST_COLONY_STARTING_COMMODITIES = [
  { commodityId: 800000276, amount: 150 }, // Baumaterial
  { commodityId: 800000343, amount: 150 }, // Kunststoff
  { commodityId: 800000284, amount: 150 }, // Durastahl
  { commodityId: 800000353, amount: 100 }, // Deuterium
];

const FOLLOW_UP_COLONY_NAME = 'Kolonie';

export interface CreateFollowUpSwuColonyOptions {
  userId: number;
  username: string;
  celestialObjectId: number;
  buildingId: number;
  archetype: SwuPlanetArchetype;
  rotation: SwuRotationType;
  bodyFeature: SwuBodyFeature;
  zoneSlot: SwuZoneSlot;
  resources?: Array<{ commodityId: number; amount: number }>;
  /** Kolonie-Name; Default "Kolonie". */
  name?: string;
  /** Solarertrag in TJ (siehe swu-solar.ts) - vom Aufrufer berechnet, der die Sternposition kennt. */
  solarOutputTJ?: number | null;
  /** Gewuenschtes Startfeld als Index innerhalb der SURFACE-Ebene (y * Breite + x). */
  initialSurfaceIndex?: number;
}

export interface CreateFollowUpColonyOptions {
  userId: number;
  username: string;
  celestialObjectId: number;
  buildingId: number;
  resources?: Array<{ commodityId: number; amount: number }>;
  name?: string;
  initialFieldIndex?: number;
  systemFieldId?: number | null;
  /** Solarertrag in TJ (siehe swu-solar.ts); nur fuer SWU-Asteroiden gesetzt. */
  solarOutputTJ?: number | null;
}

@Injectable()
export class ColonySeedService {
  private readonly logger = new Logger(ColonySeedService.name);

  constructor(
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyField)
    private readonly fieldRepo: Repository<ColonyField>,
    @InjectRepository(ColonyStorage)
    private readonly storageRepo: Repository<ColonyStorage>,
    @InjectRepository(ColonyStats)
    private readonly statsRepo: Repository<ColonyStats>,
    @InjectRepository(ColonyChangeable)
    private readonly changeableRepo: Repository<ColonyChangeable>,
    @InjectRepository(ColonyDepositMining)
    private readonly depositMiningRepo: Repository<ColonyDepositMining>,
    @InjectRepository(CelestialObject)
    private readonly objectRepo: Repository<CelestialObject>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    private readonly gameData: GameDataService,
  ) {}

  async createStarterColony(
    userId: number,
    username: string,
    preferredCelestialObjectId?: number,
    startBuildingId?: number,
  ): Promise<Colony> {
    const starterTargets = await this.findStarterTargets();
    const planet = preferredCelestialObjectId
      ? (starterTargets.find(
          (target) => target.id === preferredCelestialObjectId,
        ) ?? null)
      : (starterTargets[0] ?? null);

    if (!planet) {
      throw new BadRequestException('Starterplanet ist nicht verfügbar');
    }
    const systemField = await this.systemFieldRepo.findOneBy({
      starSystemId: planet.systemId,
      sx: planet.posX,
      sy: planet.posY,
    });
    const surface = this.generateSurfaceSnapshot(
      planet.classId || this.gameData.getSurfaceCatalog().document.settings.defaultClassId,
      `starter-${userId}-${planet.id}`,
      planet.starSystem?.bonusFields ?? 2,
    );
    const colony = this.colonyRepo.create({
      name: `${username}'s Homeworld`,
      userId,
      starSystemId: planet.systemId,
      systemFieldId: systemField?.id ?? null,
      celestialObjectId: planet.id,
      posX: planet.posX,
      posY: planet.posY,
      colonyClassId: planet.classId || this.gameData.getSurfaceCatalog().document.settings.defaultClassId,
      surfaceMask: surface.mask,
      surfaceWidth: surface.width,
      rotationFactor: surface.rotationFactor,
      energy: 150,
      energyMax: 150,
      population: 20,
      populationMax: 100,
      storageUsed: 0,
      storageMax: 3000,
    });
    await this.colonyRepo.save(colony);

    await this.generateFields(colony, {
      initialBuildingId: startBuildingId,
      fields: surface.fields,
    });
    await this.createInitialStats(colony);
    await this.createInitialChangeable(colony);
    assertOwnedColony(colony);
    await this.createInitialDepositMining(colony, planet);
    await this.grantStartingResources(colony, STARTING_COMMODITIES);

    this.logger.log(
      `Starter colony created for user ${username} (id: ${colony.id})`,
    );
    return colony;
  }

  /** STU: energy = EPS storage, workless = housing of the start building. */
  private followUpStartValues(buildingId: number) {
    const building = this.gameData.getBuilding(buildingId);
    const energy = building?.bonuses?.energy ?? 0;
    return {
      energy,
      energyMax: energy || 100,
      population: building?.bevPro ?? 0,
    };
  }

  async createFollowUpColony(
    options: CreateFollowUpColonyOptions,
  ): Promise<Colony> {
    const object = await this.objectRepo.findOne({
      where: { id: options.celestialObjectId, isColonizable: true },
      relations: ['starSystem'],
    });
    const classId = this.resolveCatalogColonyClass(object);
    const systemField = object
      ? await this.systemFieldRepo.findOneBy({
          starSystemId: object.systemId,
          sx: object.posX,
          sy: object.posY,
        })
      : null;
    const surface = this.generateSurfaceSnapshot(
      classId,
      `colony-${options.userId}-${options.celestialObjectId}`,
      object?.starSystem?.bonusFields ?? 2,
    );

    const colony = this.colonyRepo.create({
      name: options.name?.trim() || FOLLOW_UP_COLONY_NAME,
      userId: options.userId,
      starSystemId: object?.systemId || null,
      systemFieldId: options.systemFieldId ?? systemField?.id ?? null,
      celestialObjectId: object?.id || null,
      posX: object?.posX || 10,
      posY: object?.posY || 10,
      colonyClassId: classId,
      surfaceMask: surface.mask,
      surfaceWidth: surface.width,
      rotationFactor: surface.rotationFactor,
      ...this.followUpStartValues(options.buildingId),
      populationMax: 100,
      storageUsed: 0,
      storageMax: 1500,
    });
    await this.colonyRepo.save(colony);

    await this.generateFields(colony, {
      initialBuildingId: options.buildingId,
      initialFieldIndex: options.initialFieldIndex,
      keepFieldType: true,
      fields: surface.fields,
    });
    await this.createInitialStats(colony);
    await this.createInitialChangeable(colony);
    assertOwnedColony(colony);
    await this.createInitialDepositMining(colony, object);
    await this.grantStartingResources(
      colony,
      options.resources ?? FOLLOW_UP_STARTING_COMMODITIES,
    );

    this.logger.log(
      `Follow-up colony created for user ${options.username} (id: ${colony.id})`,
    );
    return colony;
  }

  /**
   * Gruendet eine Kolonie auf einem SWU-Archetyp-Planeten (siehe
   * starmap/generator/swu-archetype-registry.ts) in der vom Spieler gewaehlten
   * Zone. Analog zu createFollowUpColony, aber mit den echten SWU-Feldcodes
   * statt der STU-Oberflaechen-Generierung. Bebaubarkeit laeuft fuer diese
   * Felder ueber terrainTileId + Feldkategorien, siehe SWU_PLACEHOLDER_FIELD_TYPE.
   */
  async createFollowUpSwuColony(
    options: CreateFollowUpSwuColonyOptions,
  ): Promise<Colony> {
    const object = await this.objectRepo.findOne({
      where: { id: options.celestialObjectId, isColonizable: true },
      relations: ['starSystem'],
    });
    const classId = this.resolveCatalogColonyClass(object);
    const systemField = object
      ? await this.systemFieldRepo.findOneBy({
          starSystemId: object.systemId,
          sx: object.posX,
          sy: object.posY,
        })
      : null;
    // Monde haben niemals einen Untergrund.
    const isMoon = object?.objectType === CelestialObjectType.MOON;
    const founded = foundSwuColony(
      options.archetype,
      options.rotation,
      options.bodyFeature,
      options.zoneSlot,
      `colony-${options.userId}-${options.celestialObjectId}`,
      (tile) => this.gameData.getCategoriesForTerrainTile(tile),
      isMoon ? SWU_MOON_ORBIT_WIDTH : undefined,
    );
    const fields = this.flattenSwuFoundedColony(founded, !isMoon);
    const surfaceWidth = founded.surface[0]?.length ?? 10;
    const mask = Buffer.from(
      JSON.stringify(
        fields.map((field) => ({
          fieldIndex: field.fieldIndex,
          fieldType: field.fieldType,
          terrainTileId: field.terrainTileId,
          layer: field.layer,
        })),
      ),
    ).toString('base64');

    const colony = this.colonyRepo.create({
      name: options.name ?? FOLLOW_UP_COLONY_NAME,
      userId: options.userId,
      starSystemId: object?.systemId || null,
      systemFieldId: systemField?.id ?? null,
      celestialObjectId: object?.id || null,
      posX: object?.posX || 10,
      posY: object?.posY || 10,
      colonyClassId: classId,
      swuZoneSlot: options.zoneSlot,
      solarOutputTJ: options.solarOutputTJ ?? null,
      surfaceMask: mask,
      surfaceWidth,
      rotationFactor: 1,
      ...this.followUpStartValues(options.buildingId),
      populationMax: 100,
      storageUsed: 0,
      storageMax: 1500,
    });
    await this.colonyRepo.save(colony);

    // initialSurfaceIndex zaehlt nur innerhalb der SURFACE-Ebene (y * Breite + x).
    const initialFieldIndex =
      options.initialSurfaceIndex != null
        ? fields.filter((field) => field.layer === 'SURFACE')[
            options.initialSurfaceIndex
          ]?.fieldIndex
        : undefined;
    await this.generateSwuFields(colony, {
      buildingId: options.buildingId,
      fields,
      surfaceWidth,
      initialFieldIndex,
    });
    await this.createInitialStats(colony);
    await this.createInitialChangeable(colony);
    assertOwnedColony(colony);
    await this.createInitialDepositMining(colony, object);
    await this.grantStartingResources(
      colony,
      options.resources ?? FOLLOW_UP_STARTING_COMMODITIES,
    );

    this.logger.log(
      `SWU follow-up colony created for user ${options.username} (id: ${colony.id}, archetype: ${options.archetype.typeName}, zone: ${options.zoneSlot})`,
    );
    return colony;
  }

  private resolveCatalogColonyClass(object: CelestialObject | null): number {
    for (const classId of [object?.classId, object?.originalClassId])
      if (typeof classId === 'number' && this.gameData.getColonyClass(classId)) return classId;
    throw new BadRequestException('Himmelskörper hat keine gespeicherte Kolonieklasse');
  }

  /**
   * Asteroiden-Oberflaeche (6x6, nur SURFACE) aus dem SWU-Generator, fuer die
   * STU-Asteroidenklassen 701-709/716-718. null bei allen anderen Klassen.
   * `selectable` = Startfeld-tauglich (Kategorie "standard"); die Randkacheln
   * G9xx haben keine Kategorie und sind damit unbebaubar.
   */
  generateAsteroidSnapshot(
    classId: number | null | undefined,
    seed: string,
  ): AsteroidSurfaceSnapshot | null {
    return buildAsteroidSurfaceSnapshot(classId, seed, (tile) =>
      this.gameData.getCategoriesForTerrainTile(tile),
    );
  }

  /** Gruendet eine Kolonie auf einem Asteroiden mit der SWU-Oberflaeche (siehe generateAsteroidSnapshot). */
  async createFollowUpAsteroidColony(
    options: CreateFollowUpColonyOptions,
  ): Promise<Colony> {
    const object = await this.objectRepo.findOne({
      where: { id: options.celestialObjectId, isColonizable: true },
      relations: ['starSystem'],
    });
    const classId = object?.classId ?? 0;
    const snapshot = this.generateAsteroidSnapshot(
      classId,
      object
        ? asteroidSurfaceSeed(options.userId, object)
        : `colony-${options.userId}-${options.celestialObjectId}`,
    );
    if (!snapshot) {
      throw new BadRequestException('Kein Asteroidenfeld');
    }
    const systemField = object
      ? await this.systemFieldRepo.findOneBy({
          starSystemId: object.systemId,
          sx: object.posX,
          sy: object.posY,
        })
      : null;
    const mask = Buffer.from(
      JSON.stringify(
        snapshot.fields.map((field) => ({
          fieldIndex: field.fieldIndex,
          fieldType: field.fieldType,
          terrainTileId: field.terrainTileId,
          layer: field.layer,
        })),
      ),
    ).toString('base64');

    const colony = this.colonyRepo.create({
      name: options.name?.trim() || FOLLOW_UP_COLONY_NAME,
      userId: options.userId,
      starSystemId: object?.systemId || null,
      systemFieldId: options.systemFieldId ?? systemField?.id ?? null,
      celestialObjectId: object?.id || null,
      posX: object?.posX || 10,
      posY: object?.posY || 10,
      colonyClassId: classId,
      solarOutputTJ: options.solarOutputTJ ?? null,
      surfaceMask: mask,
      surfaceWidth: snapshot.width,
      rotationFactor: 1,
      ...this.followUpStartValues(options.buildingId),
      populationMax: 100,
      storageUsed: 0,
      storageMax: 1500,
    });
    await this.colonyRepo.save(colony);

    await this.generateSwuFields(colony, {
      buildingId: options.buildingId,
      fields: snapshot.fields,
      surfaceWidth: snapshot.width,
      initialFieldIndex: options.initialFieldIndex,
    });
    await this.createInitialStats(colony);
    await this.createInitialChangeable(colony);
    assertOwnedColony(colony);
    await this.createInitialDepositMining(colony, object);
    await this.grantStartingResources(
      colony,
      options.resources ?? FOLLOW_UP_STARTING_COMMODITIES,
    );

    this.logger.log(
      `Asteroid colony created for user ${options.username} (id: ${colony.id}, class: ${classId})`,
    );
    return colony;
  }

  /**
   * Starterkolonie (Onboarding) auf einem SWU-Archetyp-Planeten in der
   * gewaehlten Zone - Startgebaeude der Fraktion, Starter-Rohstoffe.
   */
  async createStarterSwuColony(options: {
    userId: number;
    username: string;
    celestialObjectId: number;
    startBuildingId: number;
    archetype: SwuPlanetArchetype;
    rotation: SwuRotationType;
    bodyFeature: SwuBodyFeature;
    zoneSlot: SwuZoneSlot;
  }): Promise<Colony> {
    const object = await this.objectRepo.findOne({
      where: { id: options.celestialObjectId },
      relations: ['starSystem'],
    });
    const star = object
      ? await this.objectRepo
          .createQueryBuilder('object')
          .where('object.systemId = :systemId', { systemId: object.systemId })
          .andWhere('object.classId BETWEEN 9001 AND 9005')
          .getOne()
      : null;
    const orbitDistance = object
      ? computeSwuOrbitDistance(object, star, object.starSystem)
      : 0.5;
    const colony = await this.createFollowUpSwuColony({
      userId: options.userId,
      username: options.username,
      celestialObjectId: options.celestialObjectId,
      buildingId: options.startBuildingId,
      archetype: options.archetype,
      rotation: options.rotation,
      bodyFeature: options.bodyFeature,
      zoneSlot: options.zoneSlot,
      name: `${options.username}'s Homeworld`,
      resources: STARTING_COMMODITIES,
      solarOutputTJ: solarOutputTJ(
        orbitDistance,
        options.zoneSlot,
        options.rotation,
        options.archetype.typeId,
        options.archetype.variant,
      ),
    });
    colony.isStarter = true;
    await this.colonyRepo.update(colony.id, { isStarter: true });
    return colony;
  }

  private flattenSwuFoundedColony(founded: {
    surface: string[][];
    untergrund: string[][];
    orbit: { lower: string[]; upper: string[] };
    bonusMarkers?: Array<{
      type: SwuBonusMarkerType;
      layer: 'SURFACE' | 'UNDERGROUND';
      x: number;
      y: number;
    }>;
  }, hasUnderground = true): SwuColonyFieldSeed[] {
    const markerAt = (
      layer: SwuColonyFieldSeed['layer'],
      x: number,
      y: number,
    ): SwuBonusMarkerType | null =>
      founded.bonusMarkers?.find(
        (marker) => marker.layer === layer && marker.x === x && marker.y === y,
      )?.type ?? null;
    const flattenGrid = (
      grid: string[][],
      layer: SwuColonyFieldSeed['layer'],
      startIndex: number,
    ): SwuColonyFieldSeed[] => {
      const seeds: SwuColonyFieldSeed[] = [];
      let index = startIndex;
      grid.forEach((row, y) => {
        row.forEach((code, x) => {
          seeds.push({
            fieldIndex: index,
            fieldType: SWU_PLACEHOLDER_FIELD_TYPE,
            terrainTileId: code,
            layer,
            bonusMarker: markerAt(layer, x, y),
          });
          index += 1;
        });
      });
      return seeds;
    };

    const fields: SwuColonyFieldSeed[] = [];
    fields.push(
      ...flattenGrid([founded.orbit.upper, founded.orbit.lower], 'ORBIT', 0),
    );
    fields.push(
      ...flattenGrid(founded.surface, 'SURFACE', fields.length),
    );
    if (hasUnderground) {
      fields.push(
        ...flattenGrid(founded.untergrund, 'UNDERGROUND', fields.length),
      );
    }
    return fields;
  }

  private async generateSwuFields(
    colony: Colony,
    options: {
      buildingId: number;
      fields: SwuColonyFieldSeed[];
      /** Breite der SURFACE-Ebene (Default 10) und gewuenschtes Startfeld, wenn es bebaubar ist. */
      surfaceWidth?: number;
      initialFieldIndex?: number;
    },
  ): Promise<void> {
    const fields = options.fields.map((field) =>
      this.fieldRepo.create({
        colonyId: colony.id,
        fieldIndex: field.fieldIndex,
        fieldType: field.fieldType,
        terrainTileId: field.terrainTileId,
        layer: field.layer,
        bonusMarker: field.bonusMarker ?? null,
        buildingId: null,
        isBuilding: false,
      }),
    );

    // Das Startgebaeude ersetzt das Terrain NICHT - das Feld behaelt seinen Code.
    const preferred = fields.find(
      (field) =>
        field.fieldIndex === options.initialFieldIndex &&
        field.layer === 'SURFACE' &&
        this.isSwuStandardField(field),
    );
    const hqField =
      preferred ??
      this.findSwuHeadquartersField(fields, options.surfaceWidth);
    hqField.buildingId = options.buildingId;
    hqField.buildProgress = 100;
    hqField.isActive = true;

    await this.fieldRepo.save(fields);
  }

  /**
   * SWU-Pendant zu findHeadquartersField: dessen fieldType<800-Heuristik
   * passt nicht (alle SWU-Felder haben aktuell denselben Platzhalter-
   * fieldType, egal welcher Layer) - hier zaehlt `layer` und die Feldkategorie.
   * Aussenposten/Kommandozentrale duerfen auf jedes "standard"-Feld; gewaehlt
   * wird das der Kartenmitte naechste. Ohne "standard"-Feld faellt die Wahl auf
   * das mittlere SURFACE-Feld zurueck.
   */
  private findSwuHeadquartersField(
    fields: ColonyField[],
    surfaceWidth = 10,
  ): ColonyField {
    const surfaceFields = fields.filter((field) => field.layer === 'SURFACE');
    const standardFields = surfaceFields.filter((field) =>
      this.isSwuStandardField(field),
    );
    const candidates = standardFields.length > 0 ? standardFields : surfaceFields;
    if (candidates.length === 0) return fields[0];

    const rows = Math.max(1, Math.ceil(surfaceFields.length / surfaceWidth));
    const centerX = (surfaceWidth - 1) / 2;
    const centerY = (rows - 1) / 2;
    const distance = (field: ColonyField) => {
      const position = surfaceFields.indexOf(field);
      return Math.hypot(
        (position % surfaceWidth) - centerX,
        Math.floor(position / surfaceWidth) - centerY,
      );
    };
    return candidates.reduce((best, field) =>
      distance(field) < distance(best) ? field : best,
    );
  }

  private isSwuStandardField(field: Pick<ColonyField, 'terrainTileId'>): boolean {
    return (
      field.terrainTileId != null &&
      this.gameData
        .getCategoriesForTerrainTile(field.terrainTileId)
        .includes('standard')
    );
  }

  private async findStarterTargets(): Promise<CelestialObject[]> {
    return this.objectRepo
      .createQueryBuilder('obj')
      .leftJoin(
        Colony,
        'colony',
        'colony.celestialObjectId = obj.id AND colony.isAbandoned = false',
      )
      .where('obj.isColonizable = true')
      .andWhere('obj.objectType = :objectType', {
        objectType: CelestialObjectType.PLANET,
      })
      .andWhere('obj.classId IS NOT NULL')
      .andWhere('colony.id IS NULL')
      .orderBy('obj.id', 'ASC')
      .getMany();
  }

  generateSurfaceSnapshot(
    classId: number,
    seed: string,
    bonusFields: number,
  ): {
    mask: string;
    width: number;
    rotationFactor: number;
    fields: StuColonyFieldData[];
  } {
    const generated = new StuColonySurfaceGenerator(this.gameData.getSurfaceCatalog()).generate(
      classId,
      seed,
      bonusFields,
    );
    const mask = Buffer.from(
      JSON.stringify(
        generated.fields.map((field) => ({
          fieldIndex: field.fieldIndex,
          fieldType: field.fieldType,
          terrainTileId: field.terrainTileId,
          layer: field.layer,
        })),
      ),
    ).toString('base64');
    return {
      mask,
      width: generated.width,
      rotationFactor: 1,
      fields: generated.fields,
    };
  }

  private async generateFields(
    colony: Colony,
    options: {
      initialBuildingId?: number;
      initialFieldIndex?: number;
      /** Colonization keeps the chosen field type (STU colonizeableFields); the starter colony converts it to plains. */
      keepFieldType?: boolean;
      fields: StuColonyFieldData[];
    },
  ): Promise<void> {
    const fields = options.fields.map((field) =>
      this.fieldRepo.create({
        colonyId: colony.id,
        fieldIndex: field.fieldIndex,
        fieldType: field.fieldType,
        terrainTileId:
          field.terrainTileId != null ? String(field.terrainTileId) : null,
        layer: field.layer,
        buildingId: null,
        isBuilding: false,
      }),
    );

    const hqField =
      fields.find((field) => field.fieldIndex === options.initialFieldIndex) ??
      this.findHeadquartersField(fields);
    if (!options.keepFieldType) {
      hqField.fieldType = FIELD_TYPES.PLAINS;
      hqField.terrainTileId = String(FIELD_TYPES.PLAINS);
      hqField.layer = 'SURFACE';
    }
    if (!options.initialBuildingId) {
      throw new BadRequestException('Faction has no starter building configured');
    }
    hqField.buildingId = options.initialBuildingId;
    hqField.buildProgress = 100;
    hqField.isActive = true;

    await this.fieldRepo.save(fields);
  }

  private async createInitialStats(colony: Colony): Promise<void> {
    const activeFields = await this.fieldRepo.find({
      where: { colonyId: colony.id, isBuilding: false, isActive: true },
    });
    const activeHousing = activeFields.reduce((sum, field) => {
      const building = field.buildingId
        ? this.gameData.getBuilding(field.buildingId)
        : undefined;
      return sum + (building?.bevPro ?? 0) * housingYieldFactor(field, this.gameData);
    }, 0);

    await this.statsRepo.save(
      this.statsRepo.create({
        colonyId: colony.id,
        workers: 0,
        workless: colony.population,
        maxPopulation: activeHousing || colony.populationMax,
        populationLimit: 0,
        immigrationEnabled: true,
        colonyMessage: null,
        maxEnergy: colony.energyMax,
        maxStorage: colony.storageMax,
        shields: null,
        maxShields: 0,
        shieldFrequency: null,
        torpedoTypeId: null,
        trainedCrew: 0,
        isBlockaded: false,
      }),
    );
  }

  private async createInitialChangeable(colony: Colony): Promise<void> {
    const activeFields = await this.fieldRepo.find({
      where: { colonyId: colony.id, isBuilding: false, isActive: true },
    });
    const activeHousing = activeFields.reduce((sum, field) => {
      const building = field.buildingId
        ? this.gameData.getBuilding(field.buildingId)
        : undefined;
      return sum + (building?.bevPro ?? 0) * housingYieldFactor(field, this.gameData);
    }, 0);

    await this.changeableRepo.save(
      this.changeableRepo.create({
        colonyId: colony.id,
        workers: 0,
        workless: colony.population,
        maxPopulation: activeHousing || colony.populationMax,
        populationLimit: 0,
        immigrationEnabled: true,
        energy: colony.energy,
        maxEnergy: colony.energyMax,
        maxStorage: colony.storageMax,
        shields: 0,
        maxShields: 0,
        shieldFrequency: null,
        torpedoTypeId: null,
        colonyMessage: null,
        isBlockaded: false,
        trainedCrew: 0,
      }),
    );
  }

  async ensureAsteroidDepositMining(
    userId: number,
    celestialObject: CelestialObject,
  ): Promise<void> {
    if (celestialObject.objectType !== CelestialObjectType.ASTEROID) return;
    const asteroidDepositRepo = this.objectRepo.manager.getRepository(
      AsteroidResourceDeposit,
    );
    const existing = new Set(
      (
        await asteroidDepositRepo.find({
          where: { userId, celestialObjectId: celestialObject.id },
        })
      ).map((row) => row.commodityId),
    );
    // STU Colonize: only commodities the player has not mined here yet.
    const deposits = this.gameData
      .getColonyClassDeposits(celestialObject.classId ?? 0)
      .filter((deposit) => !existing.has(deposit.commodityId));
    if (deposits.length === 0) return;
    await asteroidDepositRepo.save(
      deposits.map((deposit) =>
        asteroidDepositRepo.create({
          userId,
          celestialObjectId: celestialObject.id,
          commodityId: deposit.commodityId,
          amountLeft: rollDepositAmount(deposit),
        }),
      ),
    );
  }

  private async createInitialDepositMining(
    colony: OwnedColony,
    celestialObject?: CelestialObject | null,
  ): Promise<void> {
    if (celestialObject?.objectType === CelestialObjectType.ASTEROID) {
      await this.ensureAsteroidDepositMining(colony.userId, celestialObject);
      return;
    }
    const existing = new Set(
      (
        await this.depositMiningRepo.find({
          where: { userId: colony.userId, colonyId: colony.id },
        })
      ).map((row) => row.commodityId),
    );
    const rows = this.gameData
      .getColonyClassDeposits(colony.colonyClassId)
      .map((deposit) =>
        this.depositMiningRepo.create({
          userId: colony.userId,
          colonyId: colony.id,
          commodityId: deposit.commodityId,
          amountLeft: rollDepositAmount(deposit),
        }),
      );
    // Aurodium-Vorkommen: jeder Planet/Mond bekommt eines, unabhaengig von
    // Klasse/Archetyp/Biom (Auftraggeber-Vorgabe: "kein Biom/Planet bevorzugt"),
    // mit zufaelliger Streuung 300-900 - ein reines Verbrauchsgut ohne
    // Regeneration (kein baseProduction-Eintrag, siehe SWU_AURODIUM_...-Konstanten).
    rows.push(
      this.depositMiningRepo.create({
        userId: colony.userId,
        colonyId: colony.id,
        commodityId: SWU_AURODIUM_DEPOSIT_COMMODITY_ID,
        amountLeft: randomInt(
          SWU_AURODIUM_DEPOSIT_MIN,
          SWU_AURODIUM_DEPOSIT_MAX,
        ),
      }),
    );
    // STU Colonize: an earlier mining entry of this player is kept, not reset.
    await this.depositMiningRepo.save(
      rows.filter((row) => !existing.has(row.commodityId)),
    );
  }

  private async grantStartingResources(
    colony: Colony,
    resources: Array<{ commodityId: number; amount: number }>,
  ): Promise<void> {
    const storage = resources.map((c) =>
      this.storageRepo.create({
        colonyId: colony.id,
        commodityId: c.commodityId,
        amount: c.amount,
      }),
    );
    await this.storageRepo.save(storage);
  }

  private findHeadquartersField(fields: ColonyField[]): ColonyField {
    const surfaceFields = fields.filter((field) => field.fieldType < 800);
    const center = Math.floor(surfaceFields.length / 2);
    return (
      surfaceFields
        .slice()
        .sort(
          (a, b) =>
            Math.abs(a.fieldIndex - surfaceFields[center].fieldIndex) -
            Math.abs(b.fieldIndex - surfaceFields[center].fieldIndex),
        )
        .find((field) => field.fieldType !== 201) ??
      surfaceFields[center] ??
      fields[0]
    );
  }
}
