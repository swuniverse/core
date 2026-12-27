import { isRpgHidden } from './rpg-visibility';
import { lssSensorRange } from './lss-sensor-effects';
import {
  TACHYON_SCAN_ENERGY,
  TACHYON_SCAN_DURATION_MS,
  tachyonScanExpiresAt,
} from './spacecraft-tachyon-scan';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ForeignCrewExperience } from './foreign-crew-experience';
import { CrewEnhancementEvent } from './crew-expertise';
import { FlightSignature } from './entities/flight-signature.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type {
  SpacecraftScanPageDto,
  SpacecraftScanResultDto,
  StationSensorScanDto,
  SubspaceSensorDto,
  SubspaceSignatureDto,
  StationSystemSensorScanDto,
} from '@swuniverse/shared';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { Buoy, toBuoyDto } from './entities/buoy.entity';
import { Colony } from '../colony/entities/colony.entity';
import { resolveColonyLocation } from '../colony/colony-location';
import { PlanetGeneratorService } from '../starmap/generator/planet-generator.service';
import { supportsStuSurface } from '../starmap/generator/stu-planet-surface.generator';
import { GameDataService } from '../game-data/game-data.service';
import {
  Spacecraft,
  SpacecraftKind,
  SpacecraftStatus,
  StationRole,
} from './entities/spacecraft.entity';
import { isHiddenByCloak, isHiddenFromViewer } from './ship-visibility';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { ColonyScan } from './entities/colony-scan.entity';
import { SpacecraftCrewService } from './spacecraft-crew.service';
import { assertSpacecraftNotInStandby } from './spacecraft-mode.util';
import { ExplorationService } from '../starmap/exploration.service';
import { SystemTypeDiscoveryService } from '../starmap/system-type-discovery.service';
import { CelestialClassDiscoveryService } from '../starmap/celestial-class-discovery.service';
import { SYSTEM_TYPE_BY_ID } from '../starmap/starmap-system-types';
import { ExplorationLevel } from '../starmap/entities/exploration-state.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import {
  SpacecraftScanResult,
  SpacecraftScanType,
} from './entities/spacecraft-scan-result.entity';
import { findShieldedColonyObjectIds } from './shielded-colonies.util';
import { isMatrixScannerHealthy, SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { resolveSpacecraftLocation } from './spacecraft-field';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { ColonyScanProjectionService } from './colony-scan-projection.service';
import {
  FlightSignatureService,
  SUBSPACE_ANALYSIS_MS,
  SUBSPACE_TRACE_AVAILABLE_MS,
} from './flight-signature.service';

const STATION_SENSOR_SCAN_EPS = 15;
const SUBSPACE_SHIP_RELATIONS = ['modules', 'location', 'location.galaxyField', 'location.systemField'];

@Injectable()
export class SpacecraftScanService {
  constructor(
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
    @InjectRepository(SpacecraftModule)
    private readonly moduleRepo: Repository<SpacecraftModule>,
    @InjectRepository(CelestialObject)
    private readonly objectRepo: Repository<CelestialObject>,
    @InjectRepository(Colony)
    private readonly colonyRepo: Repository<Colony>,
    @InjectRepository(ColonyScan)
    private readonly colonyScanRepo: Repository<ColonyScan>,
    @InjectRepository(SpacecraftScanResult)
    private readonly scanResultRepo: Repository<SpacecraftScanResult>,
    @InjectRepository(SystemField)
    private readonly systemFieldRepo: Repository<SystemField>,
    @InjectRepository(GalaxyField)
    private readonly galaxyFieldRepo: Repository<GalaxyField>,
    @InjectRepository(SpaceLocation)
    private readonly locationRepo: Repository<SpaceLocation>,
    private readonly planetGenerator: PlanetGeneratorService,
    private readonly gameData: GameDataService,
    private readonly spacecraftCrewService: SpacecraftCrewService,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly explorationService: ExplorationService,
    private readonly systemTypeDiscoveryService: SystemTypeDiscoveryService,
    private readonly celestialClassDiscoveryService: CelestialClassDiscoveryService,
    private readonly colonyScanProjection: ColonyScanProjectionService,
    @InjectRepository(Buoy)
    private readonly buoyRepo: Repository<Buoy> = {
      find: async () => [],
    } as unknown as Repository<Buoy>,
    private readonly flightSignatureService: FlightSignatureService = {
      getVisibleAt: async () => ({
        signatures: [],
        fadedSignatures: { uncloaked: 0, cloaked: 0 },
      }),
    } as unknown as FlightSignatureService,
    @Optional() private readonly foreignCrewExperience?: ForeignCrewExperience,
  ) {}

  private readonly logger = new Logger(SpacecraftScanService.name);

  async tachyonScan(shipId: number, userId: number) {
    return this.shipRepo.manager.transaction(async (manager) => {
      const ship = await manager.findOne(Spacecraft, {
        where: { id: shipId, userId },
        relations: { modules: true },
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
      assertSpacecraftNotInStandby(ship, 'einem Scan');
      if (ship.status === SpacecraftStatus.DESTROYED)
        throw new BadRequestException('Ein zerstörtes Schiff kann nicht scannen');
      if (ship.locationId == null)
        throw new BadRequestException('Schiff hat kein aktuelles Feld');
      if (!(await this.spacecraftCrewService.hasEnoughCrew(ship)))
        throw new BadRequestException('Nicht genügend Crew');
      const systems = this.runtimeState.initialize(ship);
      this.runtimeState.requireActivation(systems, 'TACHYON_SCANNER');
      const scanner = systems.TACHYON_SCANNER;
      if (!scanner?.active)
        throw new BadRequestException(
          'Gravitationswellenscanner ist nicht aktiv',
        );
      if (ship.energy < TACHYON_SCAN_ENERGY)
        throw new BadRequestException('Nicht genug Energie');
      const scannedAt = Date.now();
      ship.energy -= TACHYON_SCAN_ENERGY;
      scanner.lastScanAt = scannedAt;
      scanner.lastScanLocationId = ship.locationId;
      ship.runtimeSystems = systems;
      await manager.save(ship);
      // STU DoTachyonScan: one grant per cloaked foreign ship here; the cooldown keeps it to one per hour.
      const cloaked = this.foreignCrewExperience
        ? (await manager.find(Spacecraft, { where: { locationId: ship.locationId } })).filter((target) =>
            isHiddenByCloak(target, userId),
          )
        : [];
      for (const target of cloaked) {
        await this.foreignCrewExperience?.grant(
          ship,
          target.userId,
          CrewEnhancementEvent.DECLOAK_FOREIGN_SPACECRAFT,
          manager,
        );
      }
      return {
        energyCost: TACHYON_SCAN_ENERGY,
        scannedAt,
        expiresAt: scannedAt + TACHYON_SCAN_DURATION_MS,
      };
    });
  }

  /** STU `ShowSensorScan`: a sensor array scans a field within its LSS range. */
  async stationSensorScan(
    stationId: number,
    userId: number,
    x: number,
    y: number,
  ): Promise<StationSensorScanDto> {
    const { energy, location, field, seesCloaks } = await this.shipRepo.manager.transaction(async (manager) => {
      const station = await manager.findOne(Spacecraft, {
        where: { id: stationId, userId },
        relations: { modules: true, location: { galaxyField: true, systemField: true } },
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!station || isRpgHidden(station)) throw new NotFoundException('Schiff nicht gefunden');
      if (station.energy < STATION_SENSOR_SCAN_EPS) {
        throw new BadRequestException(
          `Nicht genügend Energie vorhanden (${STATION_SENSOR_SCAN_EPS} benötigt)`,
        );
      }
      const own = await this.assertSensorPhalanxTarget(station, x, y);
      const target =
        own.scope === 'SYSTEM'
          ? await manager.findOne(SystemField, {
              where: { starSystemId: own.systemId, sx: x, sy: y },
              relations: { fieldType: true, celestialObject: true },
            })
          : await manager.findOne(GalaxyField, {
              where: { layerId: own.layerId, cx: x, cy: y },
              relations: { fieldType: true, starSystem: true },
            });
      if (!target) throw new NotFoundException('Zielfeld nicht gefunden');
      const targetLocation = await manager.findOne(SpaceLocation, {
        where: own.scope === 'SYSTEM' ? { systemFieldId: target.id } : { galaxyFieldId: target.id },
      });
      station.energy -= STATION_SENSOR_SCAN_EPS;
      await manager.save(station);
      // STU `ShowSensorScan`: a running tachyon scanner shows cloaked ships on the scanned field.
      const tachyon = this.runtimeState.initialize(station).TACHYON_SCANNER;
      return {
        energy: station.energy,
        location: targetLocation,
        field: { scope: own.scope, target },
        seesCloaks: Boolean(tachyon?.active && tachyon.integrity > 0),
      };
    });

    const [ships, signatureResult] = location
      ? await Promise.all([
          this.shipRepo.find({
            where: { locationId: location.id, status: SpacecraftStatus.IDLE },
            relations: { user: true },
            order: { id: 'ASC' },
          }),
          this.flightSignatureService.getVisibleAt(location.id, userId),
        ])
      : [[], { signatures: [], fadedSignatures: { uncloaked: 0, cloaked: 0 } }];
    const { scope, target } = field;
    const object = 'celestialObject' in target ? target.celestialObject : null;
    const system = 'starSystem' in target ? target.starSystem : null;
    return {
      energyCost: STATION_SENSOR_SCAN_EPS,
      energy,
      field: {
        scope,
        x,
        y,
        fieldType: { id: target.fieldType.id, name: target.fieldType.name },
        effects: target.effects ?? [],
        celestialObject: object
          ? { name: object.name, classId: object.classId, objectType: object.objectType }
          : null,
        starSystem: system ? { id: system.id, name: system.name } : null,
      },
      ships: ships
        .filter((ship) => ship.id !== stationId && !isHiddenFromViewer(ship, userId, { seesCloaks }))
        .map((ship) => ({
          id: ship.id,
          name: ship.name,
          shipClassId: ship.shipClassId,
          kind: ship.kind,
          ownerName: ship.user?.username ?? null,
          isOwn: ship.userId === userId,
        })),
      signatures: signatureResult.signatures,
      fadedSignatures: signatureResult.fadedSignatures,
    };
  }

  /** STU `ShowSystemSensorScan`: the star system behind a galaxy field; no EPS cost. */
  async systemSensorScan(
    stationId: number,
    userId: number,
    x: number,
    y: number,
  ): Promise<StationSystemSensorScanDto> {
    const station = await this.shipRepo.findOne({
      where: { id: stationId, userId },
      relations: { modules: true, location: { galaxyField: true, systemField: true } },
    });
    if (!station || isRpgHidden(station)) throw new NotFoundException('Schiff nicht gefunden');
    const here = resolveSpacecraftLocation(station);
    if (here?.scope !== 'GALAXY')
      throw new BadRequestException('Die Systemkarte ist nur außerhalb eines Systems verfügbar');
    await this.assertSensorPhalanxTarget(station, x, y);
    const field = await this.galaxyFieldRepo.findOne({
      where: { layerId: here.layerId, cx: x, cy: y },
      relations: { starSystem: true },
    });
    if (!field) throw new NotFoundException('Zielfeld nicht gefunden');
    if (!field.starSystem) throw new BadRequestException('Auf dem Feld liegt kein Sternensystem');
    const system = field.starSystem;
    const [fields, stars, allShips, shieldedIds] = await Promise.all([
      this.systemFieldRepo.find({
        where: { starSystemId: system.id },
        relations: { fieldType: true, celestialObject: true },
      }),
      this.objectRepo.find({
        where: { systemId: system.id, classId: In([9001, 9002]) },
      }),
      this.shipRepo
        .createQueryBuilder('s')
        .leftJoin('s.user', 'u')
        .addSelect(['u.username'])
        .innerJoinAndSelect('s.location', 'sl')
        .innerJoinAndSelect('sl.systemField', 'ssf')
        .where('ssf.starSystemId = :sid', { sid: system.id })
        .andWhere('s.id != :stationId', { stationId })
        .andWhere('s.status != :destroyed', { destroyed: SpacecraftStatus.DESTROYED })
        .andWhere('s.carriedById IS NULL')
        .getMany(),
      findShieldedColonyObjectIds(this.colonyRepo, system.id),
    ]);
    // A fresh tachyon scan of the station reveals cloaked ships, as on the LSS map.
    const tachyonActive = tachyonScanExpiresAt(station) !== null;
    return {
      systemId: system.id,
      systemName: system.name,
      systemTypeId: system.systemTypeId,
      maxX: system.maxX,
      maxY: system.maxY,
      stars: stars.map((star) => ({
        centerX: star.posX,
        centerY: star.posY,
        role: star.classId === 9002 ? ('secondary' as const) : ('primary' as const),
      })),
      fields: fields.map((f) => ({
        id: f.id,
        sx: f.sx,
        sy: f.sy,
        fieldType: {
          id: f.fieldType.id,
          key: f.fieldType.key,
          name: f.fieldType.name,
          effects: f.fieldType.effects ?? [],
        },
        effects: f.effects ?? [],
        celestialObject: f.celestialObject
          ? {
              id: f.celestialObject.id,
              name: f.celestialObject.name,
              objectType: f.celestialObject.objectType,
              classId: f.celestialObject.classId,
              posX: f.celestialObject.posX,
              posY: f.celestialObject.posY,
              shielded: shieldedIds.has(f.celestialObject.id),
            }
          : null,
      })),
      ships: allShips
        .filter((ship) => !isHiddenFromViewer(ship, userId, { seesCloaks: tachyonActive }))
        .flatMap((ship) => {
          const position = resolveSpacecraftLocation(ship);
          if (!position) return [];
          return [
            {
              id: ship.id,
              name: ship.name,
              shipClassId: ship.shipClassId,
              kind: ship.kind,
              ownerName: ship.user?.username ?? null,
              isOwn: ship.userId === userId,
              x: position.x,
              y: position.y,
            },
          ];
        }),
    };
  }

  /** Role, crew, LSS and range checks shared by the sensor phalanx scans. */
  private async assertSensorPhalanxTarget(station: Spacecraft, x: number, y: number) {
    if (station.kind !== SpacecraftKind.STATION || station.stationRole !== StationRole.SENSOR) {
      throw new BadRequestException('Nur eine Sensorphalanx kann Sensorscans durchführen');
    }
    if (station.status === SpacecraftStatus.DESTROYED)
      throw new BadRequestException('Ein zerstörtes Schiff kann nicht scannen');
    if (!(await this.spacecraftCrewService.hasEnoughCrew(station)))
      throw new BadRequestException('Nicht genügend Crew');
    const lss = this.runtimeState.initialize(station).LONG_RANGE_SENSORS;
    if (!lss?.active) throw new BadRequestException('Langstreckensensoren sind nicht aktiv');
    if (lss.integrity <= 0) throw new BadRequestException('Langstreckensensoren sind zerstört');
    const own = resolveSpacecraftLocation(station);
    if (!own) throw new BadRequestException('Station hat kein aktuelles Feld');
    // Same range as the LSS map the player clicks on (`SpacecraftService.getSensorRange`).
    const range = Math.ceil(((await this.getSensorRange(station)) * lss.integrity) / 100);
    if (Math.max(Math.abs(x - own.x), Math.abs(y - own.y)) > range) {
      throw new BadRequestException('Zielfeld liegt außerhalb der Sensorreichweite');
    }
    return own;
  }

  private readonly sectorScanListeners: Array<(info: { userId: number; locationId: number }) => Promise<void>> = [];

  /** Wird nach einem gelungenen Sektor-Scan aufgerufen, z. B. vom Bürgerkriegs-Einsatz. */
  registerSectorScanListener(listener: (info: { userId: number; locationId: number }) => Promise<void>): void {
    this.sectorScanListeners.push(listener);
  }

  async sectorScan(
    shipId: number,
    userId: number,
  ): Promise<SpacecraftScanResultDto> {
    const ship = await this.requireOperationalScanner(
      shipId,
      userId,
      'SHORT_RANGE_SENSORS',
      1,
    );
    const location = resolveSpacecraftLocation(ship);
    if (!location) throw new NotFoundException('Aktuelles Feld nicht gefunden');
    const { x, y } = location;
    const field =
      location.scope === 'SYSTEM'
        ? await this.systemFieldRepo.findOne({
            where: { starSystemId: location.systemId, sx: x, sy: y },
            relations: ['fieldType', 'celestialObject'],
          })
        : await this.galaxyFieldRepo.findOne({
            where: { layerId: location.layerId, cx: x, cy: y },
            relations: ['fieldType', 'starSystem'],
          });
    if (!field) throw new NotFoundException('Aktuelles Feld nicht gefunden');
    if (location.scope === 'GALAXY') {
      await this.explorationService.discoverArea({
        userId,
        layerId: location.layerId,
        cx: x,
        cy: y,
        radius: 1,
        level: ExplorationLevel.TERRAIN,
        source: 'sector_scan',
      });
    }
    const object = 'celestialObject' in field ? field.celestialObject : null;
    const buoys = await this.buoyRepo.find({ where: { locationId: ship.locationId }, relations: { user: true }, order: { createdAt: 'ASC' } });
    const celestialDiscovery = object
      ? await this.celestialClassDiscoveryService.discover({
          userId,
          object,
          spacecraftId: ship.id,
        })
      : null;
    const systemTypeId =
      location.scope === 'GALAXY' && 'systemTypeId' in field
        ? field.systemTypeId
        : null;
    const galaxyLocation = location.scope === 'GALAXY' ? location : null;
    const signatureResult = ship.locationId
      ? await this.flightSignatureService.getVisibleAt(
          ship.locationId, userId, new Date(), tachyonScanExpiresAt(ship) !== null,
        )
      : { signatures: [], fadedSignatures: { uncloaked: 0, cloaked: 0 } };
    const discovery =
      galaxyLocation && systemTypeId != null && SYSTEM_TYPE_BY_ID[systemTypeId]
        ? await this.systemTypeDiscoveryService.discover({
            userId,
            systemTypeId,
            source: 'SECTOR_SCAN',
            spacecraftId: ship.id,
            layerId: galaxyLocation.layerId,
            x,
            y,
          })
        : null;
    const saved = await this.persistScan(ship, SpacecraftScanType.SECTOR, x, y, 1, {
      field: {
        scope: location.scope,
        x,
        y,
        fieldType: {
          id: field.fieldType.id,
          key: field.fieldType.key,
          name: field.fieldType.name,
        },
        // STU `sectorScan`: costs and damage of the field type.
        movementEnergyCost: field.fieldType.energyCost,
        damage: field.fieldType.damage,
        specialDamage: field.fieldType.specialDamage,
        effects: field.effects ?? [],
        celestialObject: object
          ? {
              id: object.id,
              name: object.name,
              objectType: object.objectType,
              classId: object.classId,
            }
          : null,
        starSystem:
          location.scope === 'GALAXY' &&
          'starSystem' in field &&
          field.starSystem &&
          systemTypeId != null
            ? {
                id: field.starSystem.id,
                name: field.starSystem.name,
                systemTypeId,
                systemTypeName: SYSTEM_TYPE_BY_ID[systemTypeId]?.name ?? null,
              }
            : null,
      },
      discovery: discovery ?? celestialDiscovery,
      celestialDiscovery,
      signatures: signatureResult.signatures,
      fadedSignatures: signatureResult.fadedSignatures,
      buoys: buoys.map(toBuoyDto),
    });
    if (ship.locationId != null)
      for (const listener of this.sectorScanListeners) await listener({ userId, locationId: ship.locationId });
    return saved;
  }

  /** STU DoSubspaceAnalysis: judged against the owner of the analysed signature. */
  private async grantSubspaceAnalysis(ship: Spacecraft, signatureId: number) {
    if (!this.foreignCrewExperience) return;
    const signature = await this.shipRepo.manager.findOne(FlightSignature, {
      where: { id: signatureId },
      select: { id: true, userId: true },
    });
    await this.foreignCrewExperience.grant(
      ship,
      signature?.userId,
      CrewEnhancementEvent.START_FOREIGN_SUBSPACE_ANALYSIS,
    );
  }

  async analyzeSubspace(shipId: number, userId: number, signatureId: number) {
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: SUBSPACE_SHIP_RELATIONS,
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    const systems = this.runtimeState.initialize(ship);
    const subspace = systems.SUBSPACE_SCANNER;
    if (!subspace?.active || subspace.integrity <= 0) {
      throw new BadRequestException('Subraumfeldsensoren sind nicht betriebsbereit');
    }
    if (!isMatrixScannerHealthy(systems)) {
      throw new BadRequestException('Matrixsensoren sind nicht betriebsbereit');
    }
    if (ship.energy < 100) {
      throw new BadRequestException('Es wird 100 Energie für die Analyse benötigt');
    }
    const signature = (await this.findSubspaceSignatures(ship, userId)).find(
      (entry) => entry.id === signatureId,
    );
    if (!signature) throw new BadRequestException('Subraumspur nicht gefunden');
    ship.energy -= 100;
    (ship as Spacecraft & { analyzedFlightSignatureId?: number | null }).analyzedFlightSignatureId =
      signatureId;
    ship.subspaceAnalysisStartedAt = new Date();
    ship.runtimeSystems = systems;
    await this.shipRepo.save(ship);
    await this.grantSubspaceAnalysis(ship, signatureId).catch((error: unknown) =>
      this.logger.error('Crew experience for subspace analysis failed', error),
    );
    return {
      signatureId,
      spacecraftId: signature.spacecraftId,
      spacecraftName: signature.spacecraftName,
      energy: ship.energy,
    };
  }

  /**
   * STU `getSignaturesInSensorRange`: foreign, named and uncloaked signatures
   * (< 12 h) within the LSS range of the ship, newest per ship and hull.
   */
  private async findSubspaceSignatures(
    ship: Spacecraft,
    userId: number,
  ): Promise<SubspaceSignatureDto[]> {
    const location = resolveSpacecraftLocation(ship);
    if (!location) return [];
    // Same range as the LSS map; without active LSS only the own field (range 0).
    const range = lssSensorRange(
      this.runtimeState.initialize(ship).LONG_RANGE_SENSORS,
      ship.modules ?? (await this.moduleRepo.find({ where: { spacecraftId: ship.id } })),
      this.gameData.getAllModules(),
    );
    const bounds = {
      minX: location.x - range,
      maxX: location.x + range,
      minY: location.y - range,
      maxY: location.y + range,
    };
    const query = this.locationRepo.createQueryBuilder('l').select('l.id', 'id');
    if (location.scope === 'SYSTEM') {
      query
        .innerJoin('l.systemField', 'f')
        .where('f.starSystemId = :scopeId', { scopeId: location.systemId })
        .andWhere('f.sx BETWEEN :minX AND :maxX', bounds)
        .andWhere('f.sy BETWEEN :minY AND :maxY', bounds);
    } else {
      query
        .innerJoin('l.galaxyField', 'f')
        .where('f.layerId = :scopeId', { scopeId: location.layerId })
        .andWhere('f.cx BETWEEN :minX AND :maxX', bounds)
        .andWhere('f.cy BETWEEN :minY AND :maxY', bounds);
    }
    const locationIds = (await query.getRawMany<{ id: number }>()).map((row) => Number(row.id));
    const latest = new Map<string, SubspaceSignatureDto>();
    for (const signature of await this.flightSignatureService.getVisibleAtLocations(
      locationIds,
      userId,
    )) {
      // The name fades after 12 h; cloaked signatures are never listed (STU).
      if (signature.spacecraftName === null || signature.shipClassId === null) continue;
      const key = `${signature.spacecraftId}_${signature.shipClassId}`;
      const known = latest.get(key);
      if (known && known.createdAt >= signature.createdAt) continue;
      latest.set(key, {
        id: signature.id,
        spacecraftId: signature.spacecraftId,
        spacecraftName: signature.spacecraftName,
        shipClassId: signature.shipClassId,
        shipClassName: signature.shipClassName ?? '',
        createdAt: signature.createdAt,
      });
    }
    return [...latest.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** STU `SubspaceSensorSystemSettings`: signatures in LSS range plus the running analysis. */
  async getSubspaceSignatures(shipId: number, userId: number): Promise<SubspaceSensorDto> {
    const ship = await this.shipRepo.findOne({
      where: { id: shipId, userId },
      relations: SUBSPACE_SHIP_RELATIONS,
    });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    const systems = this.runtimeState.initialize(ship);
    const subspace = systems.SUBSPACE_SCANNER;
    if (!subspace?.active || subspace.integrity <= 0 || !isMatrixScannerHealthy(systems)) {
      return { systemWarning: true, signatures: [], analysis: null };
    }
    const signatures = await this.findSubspaceSignatures(ship, userId);
    const startedAt = ship.subspaceAnalysisStartedAt;
    const analyzed =
      ship.analyzedFlightSignatureId != null && startedAt
        ? await this.shipRepo.manager.findOne(FlightSignature, {
            where: { id: ship.analyzedFlightSignatureId },
          })
        : null;
    return {
      systemWarning: false,
      signatures,
      analysis:
        analyzed && startedAt
          ? {
              signature: {
                id: analyzed.id,
                spacecraftId: analyzed.spacecraftId,
                spacecraftName: analyzed.spacecraftName,
                shipClassId: analyzed.shipClassId,
                shipClassName: analyzed.shipClassName,
                createdAt: analyzed.createdAt.toISOString(),
              },
              startedAt: startedAt.toISOString(),
              completesAt: new Date(startedAt.getTime() + SUBSPACE_ANALYSIS_MS).toISOString(),
              expiresAt: new Date(startedAt.getTime() + SUBSPACE_TRACE_AVAILABLE_MS).toISOString(),
            }
          : null,
    };
  }

  async systemFieldScan(
    shipId: number,
    userId: number,
    targetX: number,
    targetY: number,
  ): Promise<SpacecraftScanResultDto> {
    const ship = await this.requireOperationalScanner(
      shipId,
      userId,
      'LONG_RANGE_SENSORS',
      2,
    );
    const location = resolveSpacecraftLocation(ship);
    if (location?.scope !== 'SYSTEM') {
      throw new BadRequestException(
        'Systemfeldscan erfordert ein Sternensystem',
      );
    }
    const range = await this.getSensorRange(ship);
    if (
      Math.max(Math.abs(targetX - location.x), Math.abs(targetY - location.y)) >
      range
    ) {
      throw new BadRequestException(
        'Zielfeld liegt außerhalb der Sensorreichweite',
      );
    }
    const field = await this.systemFieldRepo.findOne({
      where: { starSystemId: location.systemId, sx: targetX, sy: targetY },
      relations: ['fieldType', 'celestialObject'],
    });
    if (!field) throw new NotFoundException('Systemfeld nicht gefunden');
    const shielded = field.celestialObject
      ? (
          await findShieldedColonyObjectIds(this.colonyRepo, location.systemId)
        ).has(field.celestialObject.id)
      : false;
    return this.persistScan(
      ship,
      SpacecraftScanType.SYSTEM_FIELD,
      targetX,
      targetY,
      2,
      {
        fieldType: field.fieldType?.name ?? null,
        passable: field.isPassable,
        effects: field.effects ?? [],
        celestialObject: field.celestialObject
          ? {
              id: field.celestialObject.id,
              name: field.celestialObject.name,
              classId: field.celestialObject.classId,
              objectType: field.celestialObject.objectType,
              shielded,
            }
          : null,
      },
    );
  }

  async listScans(
    shipId: number,
    userId: number,
    page = 1,
    limit = 20,
  ): Promise<SpacecraftScanPageDto> {
    const ship = await this.shipRepo.findOneBy({ id: shipId, userId });
    if (!ship || isRpgHidden(ship)) throw new NotFoundException('Schiff nicht gefunden');
    const safePage = Math.max(1, page);
    const safeLimit = Math.max(1, Math.min(50, limit));
    const [rows, total] = await this.scanResultRepo.findAndCount({
      where: { userId },
      relations: ['location', 'location.galaxyField', 'location.systemField'],
      order: { createdAt: 'DESC' },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
    });
    return {
      data: rows.map((row) => this.toScanDto(row)),
      total,
      page: safePage,
      limit: safeLimit,
    };
  }

  private async requireOperationalScanner(
    shipId: number,
    userId: number,
    key: 'LONG_RANGE_SENSORS' | 'SHORT_RANGE_SENSORS',
    cost: number,
  ): Promise<Spacecraft> {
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
    assertSpacecraftNotInStandby(ship, 'einem Scan');
    if (ship.status === SpacecraftStatus.DESTROYED)
      throw new BadRequestException('Ein zerstörtes Schiff kann nicht scannen');
    if (!(await this.spacecraftCrewService.hasEnoughCrew(ship)))
      throw new BadRequestException('Nicht genügend Crew');
    const systems = this.runtimeState.initialize(ship);
    const sensor = systems[key];
    if (!sensor?.active)
      throw new BadRequestException(`${key} sind nicht aktiv`);
    if (sensor.integrity <= 0)
      throw new BadRequestException(`${key} ist zerstört`);
    if (ship.energy < cost) throw new BadRequestException('Nicht genug Energie');
    ship.energy -= cost;
    ship.runtimeSystems = systems;
    await this.shipRepo.save(ship);
    return ship;
  }

  private async persistScan(
    ship: Spacecraft,
    type: SpacecraftScanType,
    x: number,
    y: number,
    energyCost: number,
    result: Record<string, unknown>,
  ): Promise<SpacecraftScanResultDto> {
    const location = resolveSpacecraftLocation(ship);
    const scannedLocation =
      type === SpacecraftScanType.SYSTEM_FIELD && location?.scope === 'SYSTEM'
        ? await this.locationRepo.findOne({
            where: {
              systemField: { starSystemId: location.systemId, sx: x, sy: y },
            },
            relations: ['systemField'],
          })
        : ship.location;
    const saved = await this.scanResultRepo.save(
      this.scanResultRepo.create({
        userId: ship.userId,
        spacecraftId: ship.id,
        type,
        layerId: location?.scope === 'GALAXY' ? location.layerId : null,
        starSystemId: location?.scope === 'SYSTEM' ? location.systemId : null,
        locationId:
          scannedLocation?.id ??
          (scannedLocation === ship.location
            ? (ship.locationId ?? null)
            : null),
        location: scannedLocation ?? null,
        x,
        y,
        energyCost,
        cooldown: 1,
        result,
      }),
    );
    return this.toScanDto(saved);
  }

  private toScanDto(row: SpacecraftScanResult): SpacecraftScanResultDto {
    return {
      id: row.id,
      type: row.type,
      spacecraftId: row.spacecraftId,
      createdAt: row.createdAt.toISOString(),
      energyCost: row.energyCost,
      cooldown: row.cooldown,
      layerId: row.layerId,
      starSystemId: row.starSystemId,
      locationId: row.locationId,
      location:
        row.location?.kind === 'SYSTEM_FIELD' && row.location.systemField
          ? {
              scope: 'SYSTEM',
              systemId: row.location.systemField.starSystemId,
              x: row.location.systemField.sx,
              y: row.location.systemField.sy,
            }
          : row.location?.kind === 'GALAXY_FIELD' && row.location.galaxyField
            ? {
                scope: 'GALAXY',
                layerId: row.location.galaxyField.layerId,
                x: row.location.galaxyField.cx,
                y: row.location.galaxyField.cy,
              }
            : null,
      x: row.x,
      y: row.y,
      result: row.result,
    };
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
    assertSpacecraftNotInStandby(ship, 'einem Scan');
    const location = resolveSpacecraftLocation(ship);
    if (location?.scope !== 'SYSTEM') {
      throw new BadRequestException(
        'Für einen Oberflächenscan muss sich das Schiff in einem System befinden',
      );
    }
    if (!this.hasSurfaceScanner(ship)) {
      throw new BadRequestException('Matrixsensoren-Modul erforderlich');
    }
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Ein zerstörtes Schiff kann nicht scannen');
    }
    if (!(await this.spacecraftCrewService.hasEnoughCrew(ship))) {
      throw new BadRequestException('Nicht genügend Crew');
    }

    const object = await this.objectRepo.findOneBy({ id: celestialObjectId });
    if (!object) throw new NotFoundException('Himmelskörper nicht gefunden');
    if (object.systemId !== location.systemId) {
      throw new BadRequestException(
        'Der Himmelskörper befindet sich nicht im aktuellen System',
      );
    }
    if (!supportsStuSurface(object.classId, this.gameData.getSurfaceCatalog())) {
      throw new BadRequestException(
        'Der Himmelskörper hat keine scanbare Oberfläche',
      );
    }

    const distance = Math.max(
      Math.abs(object.posX - location.x),
      Math.abs(object.posY - location.y),
    );
    const range = await this.getSensorRange(ship);
    if (distance > range) {
      throw new BadRequestException('Der Himmelskörper liegt außerhalb der Sensorreichweite');
    }

    const created = await this.planetGenerator.generateAndPersist(object.id);
    return { celestialObjectId: object.id, created };
  }

  async colonyScan(
    shipId: number,
    userId: number,
    colonyId: number,
  ): Promise<{
    scanId: number;
    colony: {
      id: number;
      name: string;
      owner: { id: number | null; username: string | null };
      colonyClassId: number;
      starSystemId: number | null;
      celestialObject: {
        id: number;
        name: string | null;
        classId: number | null;
        posX: number;
        posY: number;
      } | null;
    };
    surface: {
      width: number | null;
      height: number | null;
      deposits: Array<{
        commodityId: number;
        commodityName: string;
        minAmount: number;
        maxAmount: number;
      }>;
      fields: Array<{
        fieldIndex: number;
        fieldType: number;
        terrainTileId: string | null;
        buildingId: number | null;
        buildingName: string | null;
        hasBuilding: boolean;
        isConstruction: boolean;
        isActive: boolean;
        integrityPercent: number | null;
      }>;
    };
    intelligence: { level: 'SURFACE_SCAN'; redacted: string[] };
    systemReference?: { id: number; href: string };
  }> {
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
    assertSpacecraftNotInStandby(ship, 'einem Scan');
    const location = resolveSpacecraftLocation(ship);
    if (location?.scope !== 'SYSTEM') {
      throw new BadRequestException(
        'Für einen Kolonie-Scan muss sich das Schiff in einem System befinden',
      );
    }
    if (!this.hasSurfaceScanner(ship)) {
      throw new BadRequestException('Matrixsensoren-Modul erforderlich');
    }
    if (ship.status === SpacecraftStatus.DESTROYED) {
      throw new BadRequestException('Ein zerstörtes Schiff kann nicht scannen');
    }
    if (!(await this.spacecraftCrewService.hasEnoughCrew(ship))) {
      throw new BadRequestException('Nicht genügend Crew');
    }

    const colony = await this.colonyRepo.findOne({
      where: { id: colonyId },
      relations: ['fields', 'user', 'celestialObject', 'systemField'],
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    const colonyLocation = resolveColonyLocation(colony);
    if (colonyLocation?.systemId !== location.systemId) {
      throw new BadRequestException('Die Kolonie befindet sich nicht im aktuellen System');
    }
    if (colonyLocation.x !== location.x || colonyLocation.y !== location.y) {
      throw new BadRequestException(
        'Für einen Kolonie-Scan muss das Schiff die Kolonie umkreisen',
      );
    }

    const fields = [...(colony.fields ?? [])].sort(
      (a, b) => a.fieldIndex - b.fieldIndex,
    );

    const surfaceFields = fields.map((field) => {
      const building = field.buildingId
        ? this.gameData.getBuilding(field.buildingId)
        : undefined;
      return {
        fieldIndex: field.fieldIndex,
        fieldType: field.fieldType,
        terrainTileId: field.terrainTileId,
        buildingId: field.buildingId,
        buildingName: building?.name ?? null,
        hasBuilding: field.buildingId != null,
        isConstruction: field.isBuilding,
        isActive: field.isActive,
        integrityPercent:
          field.maxIntegrity > 0
            ? Math.round((field.integrity / field.maxIntegrity) * 100)
            : null,
      };
    });

    const scan = this.colonyScanRepo.create();
    scan.colonyId = colony.id;
    scan.userId = userId;
    scan.colonyOwnerId = colony.userId;
    scan.colonyName = colony.name;
    scan.colonyOwnerUsername = colony.user?.username ?? null;
    scan.starSystemId = colonyLocation.systemId;
    scan.celestialObjectId = colony.celestialObjectId;
    scan.location =
      colony.systemFieldId != null
        ? await this.locationRepo.findOne({
            where: { systemFieldId: colony.systemFieldId },
            relations: ['systemField'],
          })
        : null;
    scan.locationId = scan.location?.id ?? null;
    scan.colonyClassId = colony.colonyClassId;
    scan.deposits = this.gameData
      .getColonyClassDeposits(colony.colonyClassId)
      .map((deposit) => ({
        commodityId: deposit.commodityId,
        commodityName:
          this.gameData.getCommodity(deposit.commodityId)?.name ??
          `Ware #${deposit.commodityId}`,
        minAmount: deposit.minAmount,
        maxAmount: deposit.maxAmount,
      }));
    scan.surfaceWidth = colony.celestialObject?.surfaceWidth ?? null;
    scan.surfaceHeight = colony.celestialObject?.surfaceHeight ?? null;
    scan.surfaceFields = surfaceFields;
    const savedScan = await this.colonyScanRepo.save(scan);
    await this.foreignCrewExperience
      ?.grant(ship, colony.userId, CrewEnhancementEvent.FOREIGN_COLONY_SCAN)
      .catch((error: unknown) => this.logger.error('Crew experience for colony scan failed', error));
    const systemReference = (await this.explorationService.isSystemExplored(
      userId,
      colonyLocation.systemId,
    ))
      ? {
          id: colonyLocation.systemId,
          href: `/database/systems/${colonyLocation.systemId}`,
        }
      : undefined;

    return {
      scanId: savedScan.id,
      colony: {
        id: colony.id,
        name: colony.name,
        owner: { id: colony.userId, username: colony.user?.username ?? null },
        colonyClassId: colony.colonyClassId,
        starSystemId: colonyLocation.systemId,
        celestialObject: colony.celestialObject
          ? {
              id: colony.celestialObject.id,
              name: colony.celestialObject.name,
              classId: colony.celestialObject.classId,
              posX: colonyLocation.x,
              posY: colonyLocation.y,
            }
          : null,
      },
      surface: {
        width: colony.celestialObject?.surfaceWidth ?? null,
        height: colony.celestialObject?.surfaceHeight ?? null,
        deposits: scan.deposits ?? [],
        fields: surfaceFields,
      },
      intelligence: {
        level: 'SURFACE_SCAN',
        redacted: [
          'storage',
          'defense',
          'population',
          'production',
          'events',
          'queues',
        ],
      },
      ...(systemReference ? { systemReference } : {}),
    };
  }

  /** STU `ShowColonyScan`: the surface scan needs healthy matrix sensors. */
  private hasSurfaceScanner(ship: Spacecraft): boolean {
    return isMatrixScannerHealthy(this.runtimeState.initialize(ship));
  }

  async listColonyScans(userId: number) {
    const scans = await this.colonyScanProjection.allAccessible(userId);
    const latestByColony = new Map<number, (typeof scans)[number]>();
    for (const scan of scans) {
      if (!latestByColony.has(scan.colonyId)) {
        latestByColony.set(scan.colonyId, scan);
      }
    }
    const toListItem = (scan: (typeof scans)[number]) => ({
      id: scan.id,
      colonyId: scan.colonyId,
      scanner: scan.scanner,
      provenance: scan.provenance,
      canDelete: scan.canDelete,
      colonyOwnerId: scan.snapshot.owner.id,
      colonyName: scan.snapshot.colonyName,
      colonyOwnerUsername: scan.snapshot.owner.username,
      starSystemId: scan.snapshot.system.id,
      celestialObjectId: scan.snapshot.system.celestialObjectId,
      colonyClassId: scan.snapshot.colonyClassId,
      surfaceWidth: scan.snapshot.surface.width,
      surfaceHeight: scan.snapshot.surface.height,
      deposits: scan.snapshot.surface.deposits,
      createdAt: scan.snapshot.scannedAt,
      abandoned: scan.current.colony?.isAbandoned ?? false,
    });
    return Array.from(latestByColony.values()).map((scan) => ({
      ...toListItem(scan),
      history: scans
        .filter((candidate) => candidate.colonyId === scan.colonyId)
        .map(toListItem),
    }));
  }

  async getColonyScan(scanId: number, userId: number) {
    const scan = (await this.colonyScanProjection.allAccessible(userId)).find(
      (candidate) => candidate.id === scanId,
    );
    if (!scan) throw new NotFoundException('Kolonie-Scan nicht gefunden');
    return {
      id: scan.id,
      colonyId: scan.colonyId,
      scanner: scan.scanner,
      provenance: scan.provenance,
      canDelete: scan.canDelete,
      colonyOwnerId: scan.snapshot.owner.id,
      colonyName: scan.snapshot.colonyName,
      colonyOwnerUsername: scan.snapshot.owner.username,
      starSystemId: scan.snapshot.system.id,
      celestialObjectId: scan.snapshot.system.celestialObjectId,
      colonyClassId: scan.snapshot.colonyClassId,
      surfaceWidth: scan.snapshot.surface.width,
      surfaceHeight: scan.snapshot.surface.height,
      deposits: scan.snapshot.surface.deposits,
      surface: scan.snapshot.surface.fields,
      createdAt: scan.snapshot.scannedAt,
      abandoned: scan.current.colony?.isAbandoned ?? false,
    };
  }

  async deleteColonyScan(scanId: number, userId: number) {
    const scan = await this.colonyScanRepo.findOne({
      where: { id: scanId, userId },
    });
    if (!scan) throw new NotFoundException('Kolonie-Scan nicht gefunden');
    await this.colonyScanRepo.remove(scan);
    return { deleted: true, id: scanId };
  }

  private async getSensorRange(ship: Spacecraft): Promise<number> {
    const modules =
      ship.modules ??
      (await this.moduleRepo.find({ where: { spacecraftId: ship.id } }));
    let maxRange = 3;
    for (const mod of modules) {
      const def = this.gameData
        .getAllModules()
        .find((m) => m.name === mod.moduleType);
      if (def?.category === 'SENSORS') {
        const base =
          (def.public as Record<string, number>)?.baseSensorRange ?? 2;
        const range = base + (mod.level - 1);
        if (range > maxRange) maxRange = range;
      }
    }
    return maxRange;
  }
}
