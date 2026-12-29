export * from './nebula-cloud.js';
export * from './planet-classes.js';
export * from './colonization-rules.js';
export * from './swu-planet-assets.js';
export * from './anomalies.js';
export * from './star-tiles.js';

export type SpaceLocationDto =
  | {
      scope: 'SYSTEM';
      locationId?: number;
      systemId: number;
      layerId?: number;
      galaxyX?: number;
      galaxyY?: number;
      x: number;
      y: number;
    }
  | {
      scope: 'GALAXY';
      locationId?: number;
      layerId: number;
      x: number;
      y: number;
    };

export interface StarmapLayerDto {
  id: number;
  name: string;
  width: number;
  height: number;
  sectorSize: number;
  isDefault: boolean;
  isFinished: boolean;
  isHidden: boolean;
  awardKey?: string | null;
}

export enum LayerKnowledgeStatus {
  KNOWN = 'KNOWN',
  EXPLORED = 'EXPLORED',
}

export interface LayerKnowledgeDto {
  userId: number;
  layerId: number;
  status: LayerKnowledgeStatus;
  knownAt: string;
  exploredAt: string | null;
}

export interface StarmapSystemListItemDto {
  id: number;
  name: string;
  cx: number;
  cy: number;
  maxX: number;
  maxY: number;
  systemTypeId: number;
  systemTypeName?: string;
  isLandmark?: boolean;
  isMapOnly?: boolean;
  landmarkKey?: string | null;
  landmarkCategory?: string | null;
}

export interface StarmapSectorDto {
  layerId: number;
  sectorX: number;
  sectorY: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  fieldCount: number;
  systemCount: number;
  dominantFactionZone?: StarmapFactionZone | null;
  availableStarterPlanets?: number;
  totalStarterPlanets?: number;
  playableSystemCount?: number;
  exploredCount?: number;
  totalCount?: number;
  explorationPercent?: number;
  isDiscovered?: boolean;
}

export interface OnboardingLayerSectorsDto {
  layerId: number;
  layerName: string;
  sectorSize: number;
  sectorColumns: number;
  sectorRows: number;
  suggestedFactionId: number | null;
  sectors: StarmapSectorDto[];
}

export interface StarmapFieldTypeDto {
  miningResources?: import('../spacecraft/index.js').FieldMiningResourceDto[];
  id: number;
  key: string;
  name: string;
  passable: boolean;
  energyCost: number;
  damage: number;
  isSystem: boolean;
  colorKey: string | null;
  category: string | null;
}

export * from './field-effects.js';
export * from './nebula.js';
export * from './nebula-landscape.js';

export type StarmapFactionZone =
  'REBEL' | 'EMPIRE' | 'CONTESTED' | 'UNKNOWN' | 'NEUTRAL';

export interface StarmapGalaxyFieldDto {
  /** Visual descriptors are editor-only; player views receive a cropped texture. */
  nebulaVisual?: import('./nebula.js').NebulaVisualDto | null;
  nebulaTexture?: string;
  id: number;
  cx: number;
  cy: number;
  fieldTypeId: number;
  systemTypeId: number | null;
  factionZone: StarmapFactionZone;
  adminRegionKey: string | null;
  starSystemId: number | null;
  regionId: number | null;
  borderTypeId: number | null;
  effects: string[] | null;
  passableOverride: boolean | null;
  fieldType: StarmapFieldTypeDto;
  starSystem: StarmapSystemListItemDto | null;
  /** STU field info; only on fully explored fields of the layer field list. */
  details?: StarmapGalaxyFieldDetailsDto;
}

export interface StarmapGalaxyFieldDetailsDto {
  /** Owner of the strongest station influence; null in admin regions or without station influence. */
  territoryOwner: StarmapTerritoryOwnerDto | null;
  tradePost: StarmapFieldTradePostDto | null;
  /** Only when the viewer discovered the region (ADR-0009). */
  region: StarmapRegionInfoDto | null;
  effectTexts: string[];
  isImpassable: boolean;
  /** Target of `/database/systems/:id`; only when the viewer discovered and charted the system. */
  databaseSystemId: number | null;
}

export interface StarmapTerritoryOwnerDto {
  playerId: number;
  playerName: string;
  allianceId: number | null;
  allianceName: string | null;
}

export interface StarmapFieldTradePostDto {
  id: number;
  name: string;
  licenseCondition: {
    commodityId: number;
    commodityName: string;
    amount: number;
    durationDays: number;
  } | null;
}

export interface StarmapSystemFieldDto {
  id: number;
  sx: number;
  sy: number;
  fieldTypeId: number;
  celestialObjectId: number | null;
  isPassable: boolean;
  energyCost: number;
  damage: number;
  effects: string[];
  regionKey: string | null;
  adminRegionKey: string | null;
  influenceAreaId: number | null;
  borderMask: string | null;
  fieldType: StarmapFieldTypeDto;
  celestialObject?: StarmapCelestialObjectDto | null;
}

export interface StarmapColonyShieldDto {
  colonyId: number;
  systemId: number;
  posX: number;
  posY: number;
  shielded: boolean;
}

export interface StarmapSystemGridDto {
  system: StarmapSystemListItemDto;
  fields: StarmapSystemFieldDto[];
  celestialObjects?: StarmapCelestialObjectDto[];
  colonyShields?: StarmapColonyShieldDto[];
}

export interface StarmapCelestialObjectDto {
  id: number;
  objectType: number;
  name: string | null;
  description: string | null;
  posX: number;
  posY: number;
  classId: number | null;
  isColonizable: boolean;
}

export interface StarmapSystemDetailDto {
  id: number;
  name: string;
  cx: number;
  cy: number;
  systemTypeId: number;
  systemTypeName?: string;
  maxX: number;
  maxY: number;
  isLandmark?: boolean;
  isMapOnly?: boolean;
  landmarkKey?: string | null;
  landmarkCategory?: string | null;
  celestialObjects: StarmapCelestialObjectDto[];
}

export interface HyperspaceRouteSegmentDto {
  id: number;
  routeId: number;
  sortOrder: number;
  fromSystem: StarmapSystemListItemDto;
  toSystem: StarmapSystemListItemDto;
  controlPoints: Array<{ x: number; y: number }> | null;
}

export interface HyperspaceRouteDto {
  id: number;
  layerId: number;
  key: string;
  name: string;
  color: string;
  sortOrder: number;
  segments: HyperspaceRouteSegmentDto[];
}

export type StarWarsPresetModeDto = 'landmarks' | 'curated' | 'full';

export interface ApplyStarWarsPresetOptionsDto {
  mode?: StarWarsPresetModeDto;
  recreateRoutes?: boolean;
  overwriteExisting?: boolean;
  fullLimit?: number;
  fullOffset?: number;
  regionFilter?: string;
}

export interface ApplyStarWarsPresetResultDto extends StarmapOperationResultDto {
  createdLandmarks: number;
  updatedLandmarks: number;
  createdRoutes: number;
  conflicts: string[];
}

export interface DefaultStarWarsGalaxySeedResultDto extends StarmapOperationResultDto {
  layerId: number;
  createdLayer: boolean;
  createdFields: number;
  fieldTypes: number;
  seededPlayableFields: number;
  generatedPlayableSystems: number;
  preset: ApplyStarWarsPresetResultDto | null;
  conflicts: string[];
  skippedPreset: boolean;
}

export interface StarmapFieldContextDto {
  layerId: number;
  cx: number;
  cy: number;
  sectorX: number;
  sectorY: number;
  factionZone?: string | null;
  adminRegionKey?: string | null;
  regionName?: string | null;
  nearestSystem?: StarmapSystemListItemDto | null;
}

export interface StarmapSystemTypeOptionDto {
  id: number;
  key: string;
  name: string;
}

export interface StarmapCreateLayerDto {
  name: string;
  width: number;
  height: number;
  sectorSize?: number;
  isDefault?: boolean;
  isFinished?: boolean;
  isHidden?: boolean;
  awardKey?: string | null;
}

export interface StarmapInitializeGridDto {
  defaultFieldTypeId: number;
}

export interface StarmapOperationResultDto {
  created?: number;
  updated?: number;
  deleted?: boolean;
  generated?: number;
}

export interface StarmapSetEmptyToSwuResultDto extends StarmapOperationResultDto {
  converted: number;
  skippedInhabited: number;
  skippedNoMapping: number;
}

export interface StarmapSetEmptyToStuResultDto extends StarmapOperationResultDto {
  reverted: number;
  skippedInhabited: number;
}

export interface StarmapResetUninhabitedResultDto extends StarmapOperationResultDto {
  /** Anzahl geloeschter Kolonie-Datensaetze (aufgegeben/besitzerlos) */
  removedColonies: number;
  /** Anzahl Himmelskoerper, die dadurch wieder unbespielt sind */
  resetObjects: number;
  /** Aktiv bewohnte Kolonien, die unangetastet blieben */
  skippedInhabited: number;
}

export interface StarmapFillSectorDto {
  layerId: number;
  sectorX: number;
  sectorY: number;
  fieldTypeId?: number;
  systemTypeId?: number | null;
  factionZone?: StarmapFactionZone;
  adminRegionKey?: string | null;
}

export interface StarmapCreateSystemDto {
  layerId: number;
  name: string;
  cx: number;
  cy: number;
  systemTypeId: number;
  maxX?: number;
  maxY?: number;
  seed?: string;
  /** Counts towards the database catalog; default true (tmw-D5c). */
  inDatabaseCatalog?: boolean;
}

export interface StarmapUpdateSystemCatalogDto {
  inDatabaseCatalog: boolean;
}

export interface StarmapUpdateGalaxyFieldDto {
  fieldTypeId?: number;
  systemTypeId?: number | null;
  factionZone?: StarmapFactionZone;
  adminRegionKey?: string | null;
  starSystemId?: number | null;
  regionId?: number | null;
  borderTypeId?: number | null;
  effects?: string[] | null;
  passableOverride?: boolean | null;
}

export interface StarmapUpdateSystemFieldDto {
  fieldTypeId?: number;
  celestialObjectId?: number | null;
  regionKey?: string | null;
  adminRegionKey?: string | null;
  influenceAreaId?: number | null;
  borderMask?: string | null;
}

export interface StarmapUpdateCelestialObjectDto {
  name?: string | null;
  description?: string | null;
}

export interface StarmapGenerateSystemsDto {
  layerId?: number;
  limit?: number;
}

export interface StarmapGenerateTacticalGalaxyDto {
  /** Deterministic placement seed. */
  seed?: string;
  /** Target number of systems; defaults to the 56-system tactical season. */
  systemCount?: number;
}

export interface StarmapGenerateTacticalGalaxyResultDto extends StarmapOperationResultDto {
  seed: string;
  systems: number;
  routes: number;
  wormholes: number;
  reachableSystems: number;
  nebulaFields: number;
  regions: number;
}

export interface StarmapWorldResetTacticalDto {
  seed: string;
}

export interface StarmapWorldResetTacticalResultDto {
  layerId: number;
  systems: number;
  routes: number;
  wormholes: number;
  seed: string;
}

export interface StarmapRegenerateSystemDto {
  systemTypeId?: number;
  seed?: string;
}

// --- Phase 2: Regions, Borders, Bulk Edit ---

export interface StarmapMapRegionDto {
  id: number;
  layerId: number;
  name: string;
  description: string | null;
  colorKey: string;
}

export interface StarmapRegionInfoDto {
  id: number;
  name: string;
  description: string | null;
}

export interface StarmapCreateMapRegionDto {
  layerId: number;
  name: string;
  description?: string | null;
  colorKey?: string;
}

export interface StarmapUpdateMapRegionDto {
  name?: string;
  description?: string | null;
  colorKey?: string;
}

export interface StarmapBorderTypeDto {
  id: number;
  name: string;
  colorKey: string;
  style: string;
}

export interface StarmapCreateBorderTypeDto {
  name: string;
  colorKey?: string;
  style?: string;
}

export interface StarmapUpdateBorderTypeDto {
  name?: string;
  colorKey?: string;
  style?: string;
}

export interface StarmapBulkEditFieldsDto {
  fieldIds: number[];
  fieldTypeId?: number;
  factionZone?: StarmapFactionZone;
  regionId?: number | null;
  borderTypeId?: number | null;
  adminRegionKey?: string | null;
  systemTypeId?: number | null;
  effects?: string[] | null;
  passableOverride?: boolean | null;
}

export interface StarmapUpdateFieldEffectsDto {
  effects: string[] | null;
}

export interface StarmapUpdateFieldPassableDto {
  passableOverride: boolean | null;
}

export interface StarmapLayerOverviewDto {
  layerId: number;
  sectors: StarmapSectorOverviewEntry[];
}

export interface StarmapSectorOverviewEntry {
  sectorX: number;
  sectorY: number;
  fieldCount: number;
  systemCount: number;
  dominantFactionZone: StarmapFactionZone;
  dominantRegionId: number | null;
  dominantRegionName: string | null;
}

// --- Phase 4: Exploration / Fog of War ---

export type StarmapExplorationLevel = 'UNKNOWN' | 'TERRAIN' | 'FULL';

export interface StarmapExplorationStateDto {
  cx: number;
  cy: number;
  explorationLevel: StarmapExplorationLevel;
}

export interface StarmapDiscoverFieldDto {
  layerId: number;
  cx: number;
  cy: number;
  radius?: number;
  level?: StarmapExplorationLevel;
  source?: string;
}

export interface StarmapExploredGalaxyFieldDto extends StarmapGalaxyFieldDto {
  explorationLevel: StarmapExplorationLevel;
}

export interface StarmapExploredSectorDto {
  fields: StarmapExploredGalaxyFieldDto[];
  hiddenCount: number;
}

// --- Phase 5: Planet Surfaces ---

export type StarmapPlanetFieldLayer = 'ORBIT' | 'SURFACE' | 'UNDERGROUND';

export interface StarmapPlanetFieldDto {
  id: number;
  celestialObjectId: number;
  fieldLayer: StarmapPlanetFieldLayer;
  px: number;
  py: number;
  fieldType: number;
  terrainTileId: number;
  buildingId: number | null;
  isBuildable: boolean;
  resourceModifier: number;
}

export interface StarmapPlanetSurfaceDto {
  celestialObject: StarmapCelestialObjectDto & {
    surfaceWidth: number | null;
    surfaceHeight: number | null;
  };
  orbit: StarmapPlanetFieldDto[];
  surface: StarmapPlanetFieldDto[];
  underground: StarmapPlanetFieldDto[];
}

export interface StarmapGeneratePlanetSurfaceDto {
  celestialObjectId: number;
  classId?: number;
  terrainSeed?: string;
}

// --- Phase 6: Influence Areas & Wormholes ---

export type StarmapInfluenceSourceType = 'STATION' | 'PLAYER' | 'ALLIANCE' | 'FACTION';

export interface StarmapInfluenceAreaDto {
  cx: number;
  cy: number;
  sourceType: StarmapInfluenceSourceType;
  sourceId: number;
  strength: number;
  /** Current display color of the player, alliance, or faction. */
  color: string;
}

export interface StarmapWormholeDto {
  id: number;
  entryLayerId: number;
  entryCx: number;
  entryCy: number;
  exitLayerId: number;
  exitCx: number;
  exitCy: number;
  isBidirectional: boolean;
  isRandomExit: boolean;
  name: string | null;
  isActive: boolean;
}

export interface StarmapCreateWormholeDto {
  entryLayerId: number;
  entryCx: number;
  entryCy: number;
  exitLayerId: number;
  exitCx: number;
  exitCy: number;
  isBidirectional?: boolean;
  isRandomExit?: boolean;
  name?: string;
}


export type AdminLiveMapDirection = 'NORTH' | 'EAST' | 'SOUTH' | 'WEST';

/** Admin live map (STU `ShowLiveMapData`): every spacecraft, trace and anomaly of a layer. */
export interface AdminLiveMapDto {
  /** Server time in epoch milliseconds. */
  generatedAt: number;
  layer: { id: number; name: string; width: number; height: number };
  spacecraft: AdminLiveMapSpacecraftDto[];
  flightSignatures: AdminLiveMapSignatureDto[];
  /** Traces of the requested `shipId`, independent of the signature limit. */
  selectedShipSignatures: AdminLiveMapSignatureDto[];
  signatureLimit: number;
  /** Seconds. */
  maxSignatureAge: number;
  anomalies: AdminLiveMapAnomalyDto[];
}

interface AdminLiveMapOwner {
  /** For `shipImage(shipClassId, shipClassKey)`; the key is null for deleted classes. */
  shipClassId: number;
  shipClassKey: string | null;
  userId: number;
  userName: string;
  allianceId: number | null;
  allianceName: string | null;
}

export interface AdminLiveMapSpacecraftDto extends AdminLiveMapOwner {
  id: number;
  name: string;
  kind: string;
  className: string | null;
  /** Galaxy coordinates; ships inside a system sit on the system's field. */
  cx: number;
  cy: number;
  inSystem: boolean;
  systemName: string | null;
  cloaked: boolean;
  rpgHidden: boolean;
}

export interface AdminLiveMapSignatureDto extends AdminLiveMapOwner {
  id: number;
  spacecraftId: number;
  spacecraftName: string;
  className: string;
  cx: number;
  cy: number;
  /** Epoch milliseconds. */
  time: number;
  fromDirection: AdminLiveMapDirection | null;
  toDirection: AdminLiveMapDirection | null;
  inSystem: boolean;
  systemName: string | null;
  cloaked: boolean;
}

export interface AdminLiveMapAnomalyDto {
  id: number;
  type: string;
  typeName: string;
  cx: number;
  cy: number;
  remainingTicks: number;
  rootId: number;
  /** Ion storms only. */
  movement?: { directionInDegrees: number; velocity: number; movementType: 'STATIC' | 'VARIABLE' };
}

/** STU admin overview "Wetterbericht": ion storm fields per layer. */
export interface AdminWeatherLayerDto {
  layerId: number;
  name: string;
  width: number;
  height: number;
  stormFields: Array<{ cx: number; cy: number }>;
}

export interface CivilWarFrontDto {
  systemId: number;
  name: string;
  cx: number;
  cy: number;
  score: number;
  status: 'EMPIRE' | 'EMPIRE_INFLUENCE' | 'CONTESTED' | 'REBEL_INFLUENCE' | 'REBEL';
  lastChange: { at: string; delta: number } | null;
}

export type FrontMissionKind = 'SCAN' | 'IDENTIFY' | 'SUPPLY';
export interface FrontSupply {
  commodityId: number;
  name: string;
  amount: number;
}
export interface FrontMissionOrder {
  id: string;
  kind: FrontMissionKind;
  /** Control score around the completed mission; `null` while it is open. */
  before: number | null;
  after: number | null;
  prestige: number | null;
  /** Units delivered so far (SUPPLY only). */
  progress: number;
  /** The good and amount this mission was accepted with (SUPPLY only). */
  supply: FrontSupply | null;
  targetName: string | null;
  /** The target ship was destroyed: the mission can no longer be fulfilled today. */
  lost: boolean;
}
export interface FrontMissionTarget {
  systemId: number;
  name: string;
  layerId: number;
  cx: number;
  cy: number;
  score: number;
  faction: 1 | 2;
  day: string;
  used: number;
  factionUsed: number;
  /** What the system needs today; `null` when supply is unavailable. */
  supply: FrontSupply | null;
  missions: Array<{ kind: FrontMissionKind; points: number; prestige: number }>;
  orders: FrontMissionOrder[];
}
/** Field an open reconnaissance mission asks for, while the ship's long range sensors see it. Ships are only counted, like all contacts. */
export interface FrontMissionSighting {
  x: number;
  y: number;
}
/** One completed mission of the player, for the popup and the log under "Einsätze". */
export interface FrontMissionResult {
  id: string;
  at: string;
  systemId: number;
  systemName: string;
  kind: FrontMissionKind;
  targetName: string | null;
  faction: 1 | 2;
  before: number;
  after: number;
  /** Ansehen including `takeoverBonus`. */
  prestige: number;
  takeoverBonus: number;
}
/** Payload of FRONT_MISSION_UPDATED: a completed mission, or why an attempt did not count. */
export interface FrontMissionUpdate {
  result: FrontMissionResult | null;
  error: string | null;
}

export type StarmapTextureDto = Pick<StarmapGalaxyFieldDto, 'id' | 'fieldTypeId'> & {
  nebulaTexture: string;
};

/** Only connected, known endpoints. Never expose route names or hidden stops. */
export interface StarmapLaneDto {
  from: number;
  to: number;
}
