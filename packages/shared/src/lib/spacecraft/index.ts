import type { Stance } from '../alliance/index.js';
import type {
  AnomalyViewDto,
  SpaceLocationDto,
  StarmapTerritoryOwnerDto,
} from '../starmap/index.js';
import type { ShipModuleSelection } from '../colony/index.js';
import type { CombatReportDto } from './movement-result.js';

export interface StationShipBuildRequestDto {
  shipClassId?: number;
  buildPlanId?: number;
  buildPlanName?: string;
  name: string;
  moduleSelections?: ShipModuleSelection[];
}

export interface ShipBuildplanDto {
  id: number;
  shipClassId: number;
  name: string;
  signature: string;
  moduleSelections: ShipModuleSelection[];
  moduleCommodityIds: number[];
  moduleTypes: string[];
}

export type ShipyardModuleCategory =
  | 'HULL'
  | 'SHIELDS'
  | 'COMPUTER'
  | 'SUBLIGHT_DRIVE'
  | 'SENSORS'
  | 'HYPERDRIVE'
  | 'REACTOR'
  | 'EPS'
  | 'ENERGY_WEAPON'
  | 'TORPEDO_BANK'
  | 'SPECIAL';

export interface ShipDesignerLayoutDto {
  shipClassId: number;
  imageKey: string;
  layoutKey: string;
  resourceOnly?: boolean;
  fixedModuleCommodityIds?: number[] | null;
  fixedBuildCosts?: Array<{ commodityId: number; amount: number }> | null;
  baseModuleCount?: number;
  hullBuildCosts?: Array<{ commodityId: number; amount: number }> | null;
  baseStats: {
    moduleLevel: number;
    baseCrew: number;
    baseModuleCrew: number;
    fixedCrew: number | null;
    baseEvadeChance: number;
    baseHull: number;
    baseShield: number;
    baseDamage: number;
    baseSensorRange: number;
    baseWarpdrive: number;
    baseEps: number;
    baseReactor: number;
    epsCost?: number;
    standardLevel?: number;
    damageFactor?: number;
  } | null;
  slots: Array<{
    slotId: string;
    moduleCategory: ShipyardModuleCategory;
    label: string;
    anchorX: number;
    anchorY: number;
    calloutSide: 'left' | 'right' | 'top' | 'bottom';
    order: number;
    required?: boolean;
  }>;
}

export interface ShipDesignerModuleDto {
  commodityId: number;
  commodityName: string;
  amount: number;
  moduleType: string;
  moduleCategory: string;
  shipyardGroup: 'CORE_SYSTEMS' | 'DEFENSE_SYSTEMS' | 'OFFENSE_SYSTEMS';
  shipyardType: ShipyardModuleCategory;
  moduleLevel: number;
  moduleClass: number;
  researchRequired: string | null;
  faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null;
  displayName: string;
  crewRequired: number;
  effects: string[];
  shipyardModuleStats: {
    level: number;
    upgradeFactor: number;
    downgradeFactor: number;
    crew: number;
    energyCost: number;
    defaultFactor: number;
  } | null;
  compatibleShipClassIds?: number[];
}

export interface StationShipyardOverviewDto {
  stationId: number;
  role: string;
  options: Array<{
    id: number;
    key: string;
    name: string;
    buildTimeTicks: number;
    crewMax: number;
    buildCosts: Array<{ commodityId: number; amount: number; stored: number }>;
    layout: ShipDesignerLayoutDto;
  }>;
  availableModules: ShipDesignerModuleDto[];
  buildplans: ShipBuildplanDto[];
  queues: Array<{
    id: number;
    name: string;
    buildPlanName?: string | null;
    finishesAt: string;
  }>;
}

export const SPACECRAFT_RUNTIME_SYSTEM_KEYS = [
  'SHIELDS',
  'REACTOR',
  'EPS',
  'WARPDRIVE',
  'SUBLIGHT_DRIVE',
  'LONG_RANGE_SENSORS',
  'SHORT_RANGE_SENSORS',
  'COMPUTER',
  'WEAPONS',
  'TORPEDO_BANK',
  'SPECIAL',
  'ASTROMETRY_LAB',
  'CLOAK',
  'TRACTOR_BEAM',
  'REACTOR_CHARGE_TRANSFER',
  'HYPERDRIVE_BOOSTER',
  'SUBSPACE_SCANNER',
  'TACHYON_SCANNER',
  'MATRIX_SCANNER',
  'TRACKER',
  'HYPERSPACE_COIL',
  'RESOURCE_COLLECTOR',
  'RESOURCE_CONVERTER',
  'SHUTTLE_RAMP',
  'COLONY_SPHERE',
  'LIFE_SUPPORT',
  'DEFLECTOR',
  'BEAM_BLOCKER',
  'UPLINK',
] as const;

export type SpacecraftRuntimeSystemKey =
  (typeof SPACECRAFT_RUNTIME_SYSTEM_KEYS)[number];

/**
 * STU `ModuleSpecialAbilityEnum::getSystemType`: the system a module's special
 * ability (`module_defs.specialAbility`) provides. Abilities, not module names.
 */
export const MODULE_SPECIAL_ABILITY_SYSTEMS = {
  MATRIX_SENSOR: 'MATRIX_SCANNER',
} as const satisfies Record<string, SpacecraftRuntimeSystemKey>;

export type ModuleSpecialAbility = keyof typeof MODULE_SPECIAL_ABILITY_SYSTEMS;

export interface SpacecraftRuntimeSystemStateDto {
  active: boolean;
  cooldown: number;
  integrity: number;
  current?: number;
  max?: number;
  targetId?: number;
  ticksRemaining?: number;
  resourceCommodityId?: number;
  resourceLocationId?: number;
  lastScanAt?: number;
  lastScanLocationId?: number;
  /** SHIELDS: epoch-ms timer for regeneration, reset on every shield hit. */
  regenerationStartedAt?: number;
}

export interface SpacecraftTrackerDto {
  targetId: number;
  /** STU `canAttackCloakedTarget`: target cloaked in the tracker's own sector. */
  canAttack: boolean;
  targetName: string;
  ticksRemaining: number;
  /** Marked target condition (STU TRACKER.twig); owner's tracker only. */
  hull: number;
  hullMax: number;
  shields: number;
  shieldsMax: number;
  energy: number;
  energyMax: number;
  shipClassId: number;
  shipClassKey: string | null;
  location: {
    scope: 'SYSTEM' | 'GALAXY';
    x: number;
    y: number;
    fieldId: number;
  } | null;
}

/** STU `subspaceScanner.twig` box „Subraum-Sensor Erfassung“. */
export interface SubspaceSignatureDto {
  id: number;
  spacecraftId: number;
  spacecraftName: string;
  shipClassId: number;
  shipClassName: string;
  createdAt: string;
}

export interface SubspaceSensorDto {
  /** Matrix sensors or the subspace scanner are not operational. */
  systemWarning: boolean;
  signatures: SubspaceSignatureDto[];
  analysis: {
    signature: SubspaceSignatureDto;
    startedAt: string;
    completesAt: string;
    expiresAt: string;
  } | null;
}

export type SpacecraftRuntimeSystemsDto = Partial<
  Record<SpacecraftRuntimeSystemKey, SpacecraftRuntimeSystemStateDto>
>;

export type SpacecraftOperatingMode = 'NORMAL' | 'STANDBY';
export type SpacecraftAlertState = 'GREEN' | 'YELLOW' | 'RED';

export type SpacecraftRepairTargetType = 'HULL' | 'MODULE';
export type SpacecraftRepairPartsType =
  'SPARE_PARTS' | 'SYSTEM_COMPONENTS' | 'BOTH';

export interface SpacecraftRepairOptionsDto {
  targets: Array<{
    type: SpacecraftRepairTargetType;
    moduleId: number | null;
    label: string;
    integrity: number;
  }>;
  engineers: number;
  cost: number;
  durationSeconds: number;
  activeRepair: {
    targetType: SpacecraftRepairTargetType;
    moduleId: number | null;
    completesAt: string;
  } | null;
}

export interface SpacecraftSelfRepairDto {
  targetType: SpacecraftRepairTargetType;
  moduleId: number | null;
  partsType: SpacecraftRepairPartsType;
  instant: boolean;
}
export type SpacecraftLssMode =
  'DISABLED' | 'TERRITORY' | 'IMPASSABLE' | 'CARTOGRAPHY';

export interface SpacecraftActionAvailabilityDto {
  available: boolean;
  reason: string | null;
}

export interface SpacecraftTakeoverDto {
  attackerId: number;
  targetId: number;
  ticksRemaining: number;
  totalTicks: number;
  prestigeCost: number;
  completed: boolean;
}

export interface SpacecraftTractorResultDto {
  message: string;
  /** One-way battle the alerted target fired before the beam (STU ThreatReaction). */
  threatReport: CombatReportDto | null;
}

export interface SpacecraftBoardingResultDto {
  attackerId: number;
  targetId: number;
  /** ABORTED: the threat reaction left the boarding ship unable to board. */
  outcome: 'ATTACKER_VICTORY' | 'DEFENDER_VICTORY' | 'ABORTED';
  attackerCrewBefore: number;
  attackerCrewLost: number;
  attackerCrewAfter: number;
  defenderCrewBefore: number;
  defenderCrewLost: number;
  defenderCrewAfter: number;
  prestigeCost: number;
  message: string;
  /** One-way battle the alerted target fired before boarding (STU ThreatReaction). */
  threatReport?: CombatReportDto | null;
}

export interface SpacecraftCrewMemberDto {
  id: number;
  name: string;
  position: string;
  rank: string;
  rankLabel?: string;
  /** Crew of another player aboard (STU "Gast-Crew"). */
  guest?: boolean;
}

export const SPACECRAFT_CREW_POSITIONS = [
  'CAPTAIN',
  'COMMAND',
  'SECURITY',
  'SCIENCE',
  'TECHNICAL',
  'NAVIGATION',
  'CREWMAN',
] as const;
export type SpacecraftCrewPosition = (typeof SPACECRAFT_CREW_POSITIONS)[number];

/** STU `CrewTypeEnum::getDescription`; STU "Taktik" is SWU security. */
export const SPACECRAFT_CREW_POSITION_LABELS: Record<SpacecraftCrewPosition, string> = {
  CAPTAIN: 'Kommandierender Offizier',
  COMMAND: '1. Offizier',
  SECURITY: 'Taktik',
  SCIENCE: 'Wissenschaftler',
  TECHNICAL: 'Ingenieur',
  NAVIGATION: 'Navigator',
  CREWMAN: 'Crewman',
};

export interface SpacecraftCrewManagementMemberDto {
  id: number;
  name: string;
  type: SpacecraftCrewPosition;
  gender: 'MALE' | 'FEMALE' | 'DIVERSE';
  position: SpacecraftCrewPosition | null;
  rank: string;
  rankLabel: string;
  speciesLabel: string;
  portraitUrl: string | null;
  expertise: Array<{ position: SpacecraftCrewPosition; amount: number }>;
  promotion: { rank: string; label: string } | null;
}

/** Settings „Crew-Ränge“: default label and the player's own name (null = default). */
export interface CrewRankNameDto {
  rank: string;
  defaultName: string;
  customName: string | null;
}

/** Settings „Crew-Spezies“ (STU crew race management): selectable species and the player's chance. */
export interface CrewSpeciesSelectionDto {
  id: number;
  name: string;
  /** Fixed catalog species; otherwise submitted by `creatorName`. */
  standard: boolean;
  creatorName: string | null;
  maleRatio: number;
  /** Own weight 1–100; null = not selected. */
  chance: number | null;
  /** Resulting share of new crew in percent. */
  share: number | null;
  /** Portraits of accepted species; empty for the catalog without graphics. */
  portraits: string[];
}

export type CrewSpeciesStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

/** A player-submitted crew species (STU custom crew race), for its creator and the moderators. */
export interface CrewSpeciesSubmissionDto {
  id: number;
  name: string;
  creatorId: number | null;
  creatorName: string | null;
  maleRatio: number;
  chance: number;
  shared: boolean;
  factions: string[];
  status: CrewSpeciesStatus;
  rejectionReason: string | null;
  /** `data:` URLs by key `m1`…`m6`, `w1`…`w6`; unmoderated images never get a public URL. */
  graphics: Record<string, string>;
}

export interface CrewSpeciesModerationDto {
  pending: CrewSpeciesSubmissionDto[];
  accepted: CrewSpeciesSubmissionDto[];
  rejected: CrewSpeciesSubmissionDto[];
}

/** STU crew image types 1–6 by position. */
export const CREW_PORTRAIT_SLOTS: Record<string, number> = {
  CAPTAIN: 1, COMMAND: 1, SECURITY: 2, SCIENCE: 3, TECHNICAL: 4, NAVIGATION: 5, CREWMAN: 6,
};

/** 80/20: one droid in five, by id, shows the alternative picture. */
export const isAlternativeDroidPortrait = (id: number): boolean => id % 5 === 0;

/** Portrait from the assets repo, `/assets/crew/<folder>/<m|w><slot>.png`, slot 1–6 by position like `CREW_PORTRAIT_SLOTS`. */
export function assetCrewPortraitUrl(folder: string, gender: 'm' | 'w', position: string | null | undefined): string {
  const slot = CREW_PORTRAIT_SLOTS[position ?? 'CREWMAN'] ?? CREW_PORTRAIT_SLOTS.CREWMAN;
  return `/assets/crew/${folder}/${gender}${slot}.png`;
}

/** Droid portrait by position; droids have no gender, so `m` is the primary and `w` the alternative picture. */
export function droidPortraitUrl(position: string | null | undefined, alternative: boolean): string {
  return assetCrewPortraitUrl('droide', alternative ? 'w' : 'm', position);
}

/** Public portrait of an accepted species: `/api/crew-species/<id>/graphics/<m|w><slot>?v=<version>`. */
export function crewSpeciesPortraitUrl(speciesId: number, key: string, version: number): string {
  return `/api/crew-species/${speciesId}/graphics/${key}?v=${version}`;
}

export interface SpacecraftCrewManagementDto {
  foreignCrew?: Array<{ id: number; name: string; ownerId: number }>;
  positions: Array<{
    slot: SpacecraftCrewPosition;
    target: number | null;
    crew: SpacecraftCrewManagementMemberDto[];
  }>;
  unassignedCrew: SpacecraftCrewManagementMemberDto[];
}

export interface StationUplinkDto {
  system: SpacecraftRuntimeSystemStateDto;
  ownCrew: number;
  crewRequired: number;
  capacity: number;
  activationEps: number;
  epsPerTick: number;
  activationReason: string | null;
  guests: Array<{ id: number; name: string; ownerId: number; ownerName: string }>;
}

export interface SpacecraftEffectiveStatsDto {
  hullMax: number;
  shieldsMax: number;
  energyMax: number;
  warpdriveMax: number;
  batteryMax: number;
  reactorOutput: number;
  sensorRange: number;
  cargoMax: number;
  crewMin: number;
  crewMax: number;
  evadeChance: number;
}

export type CartographyPlanStatus =
  'PLANNED' | 'MEASURED' | 'FINISHING' | 'DONE';

export type CartographyState = 'NONE' | 'PLANNABLE' | CartographyPlanStatus;

export type CartographyCompletionOutcome = 'SUCCESS' | 'INVALIDATED' | null;

export interface CartographyActionAvailabilityDto {
  available: boolean;
  reason: string | null;
}

export type CartographyTargetType = 'SYSTEM' | 'REGION';

export interface CartographyPlanDto {
  id: number | null;
  /** Chart target; `null` while no plan exists. */
  targetType: CartographyTargetType | null;
  starSystemId: number | null;
  mapRegionId: number | null;
  status: CartographyState;
  remainingFieldIds: number[];
  remainingCoordinates: Array<{ x: number; y: number }>;
  finalizationStartedAt: string | null;
  finalizationTick: number | null;
  finalizingSpacecraftId: number | null;
  completedAt: string | null;
  completionOutcome: CartographyCompletionOutcome;
  actions: {
    plan: CartographyActionAvailabilityDto;
    finalize: CartographyActionAvailabilityDto;
  };
}

export interface ColonyScanDepositDto {
  commodityId: number;
  commodityName: string;
  minAmount: number;
  maxAmount: number;
}

export interface ColonyScanSurfaceFieldDto {
  fieldIndex: number;
  fieldType: number;
  terrainTileId: string | null;
  buildingId: number | null;
  buildingName: string | null;
  hasBuilding: boolean;
  isConstruction: boolean;
  isActive: boolean;
  integrityPercent: number | null;
}

export interface ColonyScanProjectionDto {
  id: number;
  colonyId: number;
  scanner: { id: number; username: string | null };
  provenance: 'OWN' | 'ALLIANCE';
  canDelete: boolean;
  systemId: number | null;
  snapshot: {
    colonyName: string | null;
    owner: { id: number | null; username: string | null };
    scannedAt: string;
    system: { id: number | null; celestialObjectId: number | null };
    colonyClassId: number | null;
    surface: {
      width: number | null;
      height: number | null;
      deposits: ColonyScanDepositDto[];
      fields: ColonyScanSurfaceFieldDto[];
    };
  };
  current: {
    colony: {
      id: number;
      name: string;
      owner: { id: number; username: string | null } | null;
      isAbandoned: boolean;
      posX: number;
      posY: number;
      celestialObjectId: number | null;
    } | null;
  };
}

export interface SpacecraftListSystemDto {
  present: boolean;
  active: boolean;
  damaged: boolean;
}

export interface SpacecraftListDto {
  id: number;
  name: string;
  shipClassId: number;
  shipClassName?: string;
  shipClassKey?: string | null;
  isShuttle?: boolean;
  kind: 'SHIP' | 'STATION';
  stationRole: string | null;
  dockCapacity: number;
  dockedShips: number;
  dockedAtId: number | null;
  dockedAtName: string | null;
  /** Ship hangar: the carrier this ship sits in; such a ship is shown inactive. */
  carriedById?: number | null;
  carriedByName?: string | null;
  status: string;
  specialStatus: 'STANDBY' | 'CARTOGRAPHY_FINALIZATION' | null;
  alertState: SpacecraftAlertState;
  layer: { id: number; name: string };
  location: SpaceLocationDto & {
    layerId: number;
    galaxyX?: number;
    galaxyY?: number;
  };
  hull: number;
  hullMax: number;
  shields: number;
  shieldsMax: number;
  shieldActive: boolean;
  shieldRegeneration: number;
  energy: number;
  energyMax: number;
  energyGain: number;
  energyConsumption: number;
  reactorUsage: number;
  warpdrive: number;
  warpdriveMax: number;
  warpdriveGain: number;
  reactorFuel: number;
  reactorFuelMax: number;
  battery: number;
  batteryMax: number;
  crew: number;
  crewRequired: number;
  crewMax: number;
  cargoMax: number;
  fleetId: number | null;
  fleetName: string | null;
  fleetLeaderId: number | null;
  fleetSort?: number;
  fleetIsHidden?: boolean;
  /** STU shiplist fleet head: colony the fleet defends or blockades. */
  fleetOrbitOrder?: { mode: SpacecraftOrbitOrderMode; colonyName: string } | null;
  systems: Record<
    'SHORT_RANGE_SENSORS' | 'LONG_RANGE_SENSORS' | 'WEAPONS' | 'TORPEDO_BANK',
    SpacecraftListSystemDto
  > & { CLOAK?: SpacecraftListSystemDto; WARPDRIVE?: SpacecraftListSystemDto };
  /** Systems below 100 % integrity (STU fleet status). */
  damagedSystems?: Array<{ key: SpacecraftRuntimeSystemKey; integrity: number }>;
}

export interface StationRepairJobDto {
  shipId: number;
  name: string;
  hull: number;
  hullMax: number;
  status: 'ACTIVE' | 'WAITING' | 'STOPPED';
  finishesAt: string | null;
  steps: number;
}

export interface StationRepairDto {
  canRepairShips: boolean;
  queue: StationRepairJobDto[];
  repairable: Array<{
    shipId: number;
    name: string;
    hull: number;
    hullMax: number;
    steps: number;
  }>;
  selfRepair: {
    needed: boolean;
    active: boolean;
    workbees: { docked: number; required: number };
  };
}

export interface StationExpansionOptionDto {
  classKey: string;
  name: string;
  role: string;
  buildTimeTicks: number;
  workbees: { docked: number; required: number; sufficient: boolean };
  location: {
    rule: 'EVERYWHERE' | 'OVER_SYSTEM' | 'INSIDE_SYSTEM' | 'OUTSIDE_SYSTEM';
    allowed: boolean;
  };
  limit: { maximum: number | null; current: number; reached: boolean };
  modules: Array<{
    commodityId: number;
    name: string;
    level: number | null;
    stored: number;
    required: number;
    sufficient: boolean;
  }>;
  /** STU "Auswahl der Spezialmodule": allowed for the role; one stored item is consumed per choice. */
  specialModules: Array<{ commodityId: number; name: string; stored: number }>;
  canStart: boolean;
}

/** STU `control_right.twig` "Baufortschritt" of a station under construction. */
export interface StationConstructionProgressDto {
  remainingTicks: number;
  workbees: { docked: number; required: number; sufficient: boolean };
}

export interface SpacecraftTractorPeerDto {
  id: number;
  name: string;
  shipClassId: number;
  shipClassKey: string | null;
}

export interface SpacecraftDetailDto {
  /** Current free shield gain when regeneration is eligible and due. */
  shieldRegeneration?: number;
  id: number;
  name: string;
  shipClassId: number;
  shipClassName?: string;
  shipClassKey?: string | null;
  isShuttle?: boolean;
  kind?: 'SHIP' | 'STATION';
  stationRole?: string | null;
  dockCapacity?: number;
  /** Station switch: the tick reloads the backup battery from produced EPS. */
  reloadBattery?: boolean;
  dockedAtId?: number | null;
  dockedAtName?: string | null;
  /** STU "Zu Station wechseln": the station the ship is docked at belongs to the viewer. */
  dockedAtOwned?: boolean;
  dockedShips?: Array<{
    id: number;
    name: string;
    shipClassId: number;
    shipClassName?: string;
    shipClassKey?: string | null;
    /** The docked ship belongs to the station owner (STU ship selector preselects one). */
    owned?: boolean;
    hull: number;
    hullMax: number;
    shields?: number;
    shieldsMax?: number;
    energy?: number;
    energyMax?: number;
  }>;
  constructionTicksRemaining?: number;
  status: string;
  alertState: SpacecraftAlertState;
  operatingMode: SpacecraftOperatingMode;
  lssMode?: SpacecraftLssMode;
  hull: number;
  hullMax: number;
  shields: number;
  shieldsMax: number;
  energy: number;
  energyMax: number;
  epsMax: number;
  reactorOutput: number;
  warpdrive: number;
  warpdriveMax: number;
  warpSpeed: number;
  battery: number;
  batteryMax: number;
  reactorFuel: number;
  reactorFuelMax: number;
  evadeChance: number;
  crew: number;
  crewRequired?: number;
  crewMax: number;
  cargoMax?: number;
  reactorWarpSplit: number;
  reactorAutoCarryOver: boolean;
  runtimeSystems: SpacecraftRuntimeSystemsDto;
  tractor?: {
    heldBy: SpacecraftTractorPeerDto | null;
    /** The ship this spacecraft holds with its own tractor beam. */
    holding: SpacecraftTractorPeerDto | null;
    canEscape: boolean;
  };
  location: SpaceLocationDto;
  region?: {
    id: number;
    name: string;
    description: string | null;
  } | null;
  adminRegion?: { key: string; name: string } | null;
  navigationBounds?: { minX: number; maxX: number; minY: number; maxY: number };
  locationLabel?: string;
  moduleCount?: number;
  moduleCategories?: string[];
  fleetId?: number | null;
  fleetName?: string | null;
  fleetLeaderId?: number | null;
  fleetIsFixed?: boolean;
  fleetMembers?: Array<{ id: number; name: string }>;
  /** Class key of the fleet's flagship; drives the map cursor of all members. */
  fleetFlagshipClassKey?: string | null;
  starSystem?: { id: number; name: string } | null;
  celestialObject?: { id: number; name: string | null } | null;
  isColonizer?: boolean;
  colonizerTier?: number | null;
  colonizationBuildingId?: number | null;
  crewRoster?: SpacecraftCrewMemberDto[];
  effectiveStats?: SpacecraftEffectiveStatsDto;
  actions?: Record<string, SpacecraftActionAvailabilityDto>;
}

export interface SharedLivePositionDto {
  spacecraftId: number;
  spacecraftName: string;
  shipClassId: number;
  ownerId: number;
  ownerName: string | null;
  location: SpaceLocationDto;
}

/**
 * Why a ship is visible on the viewer's starmap. Reasons are assigned in this
 * priority order; a ship appears at most once, with its highest reason.
 */
export type StarmapContactReason = 'OWN' | 'ALLIANCE' | 'SHARED_LIVE_POSITION';

/** Central stance of the viewer towards a contact's owner. */
export type StarmapContactStance = Stance;

export interface StarmapContactAllianceDto {
  id: number;
  name: string;
  /** Validated hex color, or null when the alliance has none set. */
  color: string | null;
}

/**
 * Management details. Only delivered for the viewer's own ships and, for a
 * president or vice, for alliance ships. Omitted entirely otherwise.
 */
export interface StarmapContactManagementDto {
  status: string;
  alertState: SpacecraftAlertState;
  shipClassKey: string | null;
  shipClassName: string;
  hull: number;
  hullMax: number;
  shields: number;
  shieldsMax: number;
  /** EPS. */
  energy: number;
  energyMax: number;
  warpdrive: number;
  warpdriveMax: number;
  crew: number;
  crewMax: number;
}

/** Galaxy cell a contact is drawn at; ships inside a system use the system cell. */
export interface StarmapContactGalaxyCellDto {
  layerId: number;
  x: number;
  y: number;
}

export interface StarmapContactDto {
  spacecraftId: number;
  spacecraftName: string;
  shipClassId: number;
  ownerId: number;
  ownerName: string | null;
  /** Resolved canonical position (galaxy or system coordinates). */
  location: SpaceLocationDto;
  galaxyCell: StarmapContactGalaxyCellDto;
  reason: StarmapContactReason;
  /** Operational long-range sensor radius; omitted without map-sharing permission. */
  sensorRange?: number;
  /** Omitted for the viewer's own ships. */
  stance?: StarmapContactStance;
  /** Present for contacts with reason ALLIANCE. */
  alliance?: StarmapContactAllianceDto;
  management?: StarmapContactManagementDto;
}

export interface StarmapContactsDto {
  layerId: number;
  contacts: StarmapContactDto[];
  /**
   * Alliance the viewer currently belongs to; null when the viewer has none
   * or it cannot be resolved.
   */
  viewerAlliance: StarmapContactAllianceDto | null;
}

export interface SpacecraftEnergyFlowRowDto {
  systemKey: SpacecraftRuntimeSystemKey;
  label: string;
  active: boolean;
  epsPerTick: number;
}

export interface SpacecraftEnergyFlowDto {
  energy: { current: number; max: number };
  warpdrive: { current: number; max: number };
  battery: { current: number; max: number };
  reactorFuel: { current: number; max: number; commodityId: number };
  reactorOutput: number;
  reactorWarpSplit: number;
  reactorAutoCarryOver: boolean;
  flightCost: number;
  epsProduction: number;
  warpProduction: number;
  effectiveEpsProduction: number;
  effectiveWarpProduction: number;
  reactorUsage: number;
  totalSystemConsumption: number;
  netEps: number;
  systems: SpacecraftEnergyFlowRowDto[];
}

export interface SpacecraftAlertMutationResultDto {
  applied: boolean;
  alertState: SpacecraftAlertState;
  operatingMode: SpacecraftOperatingMode;
  systems: SpacecraftRuntimeSystemsDto;
  rejections: Array<{
    systemKey: SpacecraftRuntimeSystemKey;
    reason: string;
  }>;
}

export interface SpacecraftOperatingModeResultDto {
  operatingMode: SpacecraftOperatingMode;
  systems: SpacecraftRuntimeSystemsDto;
  /** Alert fights after leaving hyperspace or cloak, like MovementResultDto. */
  combatReports?: CombatReportDto[];
}

export interface SpacecraftScanResultDto {
  id: number;
  type: 'SECTOR' | 'SYSTEM_FIELD';
  spacecraftId: number;
  createdAt: string;
  energyCost: number;
  cooldown: number;
  layerId: number | null;
  starSystemId: number | null;
  locationId: number | null;
  location: SpaceLocationDto | null;
  x: number;
  y: number;
  result: unknown;
  buoys?: SpacecraftBuoyDto[];
}

export interface SpacecraftBuoyDto {
  id: number;
  text: string;
  ownerId: number;
  ownerName: string;
  createdAt: string;
}

/** Own buoy in the buoy list; `sector` follows STU `getSectorString`. */
export interface SpacecraftOwnBuoyDto extends SpacecraftBuoyDto {
  sector: string;
}

/** Ship hulls stored in one of the user's colony hangars (Schiffsliste). */
export interface SpacecraftColonyHangarDto {
  colonyId: number;
  colonyName: string;
  sector: string;
  shipClassId: number | null;
  shipClassKey: string;
  displayName: string;
  amount: number;
}

export interface SpacecraftScanPageDto {
  data: SpacecraftScanResultDto[];
  total: number;
  page: number;
  limit: number;
}

export interface ShipCentredMapFieldDto {
  id: number;
  x: number;
  y: number;
  name: string;
  fieldTypeKey: string;
  fieldTypeId: number;
  systemTypeId?: number | null;
  factionZone: string | null;
  passable: boolean;
  effects: string[];
  systemName: string | null;
  tooltip: string;
}

export interface ShipCentredMapDto {
  layerId: number;
  origin: { x: number; y: number };
  center: { x: number; y: number };
  section: { x: number; y: number; size: number };
  navigation: {
    north: boolean;
    east: boolean;
    south: boolean;
    west: boolean;
    returnToShip: { x: number; y: number };
  };
  overlays: { territory: boolean; impassability: boolean; effects: boolean };
  fields: ShipCentredMapFieldDto[];
}

export interface SpacecraftTargetScanDto {
  id: number;
  name: string;
  shipClassId: number;
  username: string | null;
  hull: number;
  hullMax: number;
  crewMax: number;
  /** STU `showshipscan.twig`: only with healthy matrix sensors on an uncloaked scanner. */
  details: SpacecraftTargetScanDetailsDto | null;
  runtimeSystems: SpacecraftRuntimeSystemsDto;
  discovery?: {
    discovered: boolean;
    prestigeAwarded: number;
    name: string;
  };
  /** STU `getBySpacecraftIdUntil`: non-private entries up to the scan. */
  logbook: SpacecraftLogbookEntryDto[];
  /** STU `scancrew`: read-only crew by position. */
  crewPositions: Array<{
    slot: SpacecraftCrewPosition;
    target: number | null;
    crew: Array<{ id: number; name: string; rankLabel: string; speciesLabel: string; ownerName: string | null }>;
  }>;
}

export interface SpacecraftTargetScanDetailsDto {
  crew: number;
  alertState: SpacecraftAlertState;
  shields: number;
  shieldsMax: number;
  energy: number;
  battery: number;
  reactorFuel: number;
  reactorFuelMax: number;
  modules: Array<{
    moduleType: string;
    category: string;
    integrity: number;
    isActive: boolean;
  }>;
  /** Name (with BB-Code) of the ship holding the target in its tractor beam. */
  tractoredBy: string | null;
}

export interface SpacecraftLogbookEntryDto {
  id: number;
  body: string;
  createdAt: string;
  editedAt: string | null;
}

/** STU `getGroupedLogbooksForProfile`: one group per spacecraft. */
export interface ProfileLogbookDto {
  spacecraftId: number;
  name: string;
  shipClassName: string | null;
  /** Null on the own profile; otherwise the visitor's scan time. */
  scannedAt: string | null;
  entries: SpacecraftLogbookEntryDto[];
}

export interface SpacecraftNearbyTargetDto {
  /** Still cloaked, but this contact is visible to its owner or a fresh scan. */
  cloaked?: boolean;
  id: number;
  name: string;
  shipClassId: number;
  shipClassKey?: string | null;
  username: string | null;
  hull: number;
  hullMax: number;
  shields: number;
  shieldsActive: boolean;
  hyperdriveActive: boolean;
  isOwn: boolean;
  inHyperspace: boolean;
  fleetId?: number | null;
  isFleetLeader?: boolean;
  kind?: 'SHIP' | 'STATION';
  /** STU hasLogBook: the target has readable logbook entries. */
  hasLogBook?: boolean;
  /** STU getRPGModuleState: an RPG transponder is assigned. */
  rpgActive?: boolean;
  /** The ship is held by a tractor beam (and cannot fly on its own). */
  tractored?: boolean;
  takeover?: SpacecraftTakeoverDto | null;
  actions: {
    dock?: boolean;
    attack: boolean;
    attackReason?: string | null;
    scan: boolean;
    intercept: boolean;
    contact: boolean;
    transfer: boolean;
    energyTransfer: boolean;
    tractor: boolean;
    boarding: boolean;
    takeover?: boolean;
    /** STU `B_SALVAGE_EPODS`: the target is an escape pod with crew aboard. */
    salvagePods?: boolean;
  };
}

/** One fleet ship in a ship-by-ship (un)docking run, as in STU's per-ship messages. */
export interface SpacecraftDockShipResultDto {
  shipId: number;
  name: string;
  /** `aborted`: missing EPS or full slots stopped the run at this ship. */
  status: 'docked' | 'undocked' | 'skipped' | 'aborted';
  reason: string | null;
}

export interface SpacecraftDockResultDto {
  message: string;
  /** Ships whose docking state changed. */
  shipIds: number[];
  /** Fleet actions only: result per ship in fleet order. */
  ships?: SpacecraftDockShipResultDto[];
}

export type DockingPrivilegeTargetType = 'USER' | 'ALLIANCE' | 'FACTION' | 'SHIP';
export type DockingPrivilegeMode = 'ALLOW' | 'DENY';

export interface DockingPrivilegeDto {
  id: number;
  targetType: DockingPrivilegeTargetType;
  targetId: number;
  targetName: string;
  mode: DockingPrivilegeMode;
}

export interface DockingPrivilegesDto {
  privileges: DockingPrivilegeDto[];
  /** Notices about foreign docking arrive already read. */
  autoRead: boolean;
}

export const WORMHOLE_RESTRICTION_TARGET_TYPES = ['USER', 'ALLIANCE', 'FACTION', 'SHIP'] as const;
export const WORMHOLE_RESTRICTION_MODES = ['ALLOW', 'DENY'] as const;
export type WormholeRestrictionTargetType = DockingPrivilegeTargetType;
export type WormholeRestrictionMode = DockingPrivilegeMode;

export interface CreateWormholeRestrictionDto {
  targetType: WormholeRestrictionTargetType;
  targetId: number;
  mode: WormholeRestrictionMode;
}

export interface WormholeRestrictionDto extends CreateWormholeRestrictionDto {
  id: number;
}

/** Admin wormhole control (STU "Wurmlochkontrolle"); a wormhole without rules is closed. */
export interface AdminWormholeRestrictionsDto {
  wormholes: Array<{
    id: number;
    name: string | null;
    isActive: boolean;
    isBidirectional: boolean;
    entry: { layerId: number; x: number; y: number };
    exit: { layerId: number; x: number; y: number };
    restrictions: WormholeRestrictionDto[];
  }>;
}

export interface SpacecraftWormholePassageOptionDto {
  id: number;
  name: string | null;
  targetLayer: { id: number; name: string };
}

export interface SpacecraftWormholePassageResultDto {
  wormholeId: number;
  direction: 'ENTRY' | 'EXIT';
  shipIds: number[];
  locationId: number;
  /** STU `ShipMover::leaveFleet`: members that stayed behind and why. */
  leftFleet: { shipId: number; name: string; reason: string }[];
  combatReports?: CombatReportDto[];
}

/** STU `GameEnum::CREW_PER_FLEET`: summed buildplan crew of all members. */
export const CREW_PER_FLEET = 100;

/** Systems the fleet leader can switch for every member (STU `isfleet`). */
export const FLEET_SWITCHABLE_SYSTEM_KEYS = [
  'SHORT_RANGE_SENSORS',
  'SHIELDS',
  'WEAPONS',
  'TORPEDO_BANK',
  'CLOAK',
  'WARPDRIVE',
] as const satisfies readonly SpacecraftRuntimeSystemKey[];

export type FleetSwitchableSystemKey =
  (typeof FLEET_SWITCHABLE_SYSTEM_KEYS)[number];

/** Per-ship outcome of a fleet system command; one ship never blocks another. */
export interface FleetSystemToggleResultDto {
  systemKey: FleetSwitchableSystemKey;
  active: boolean;
  applied: Array<{ shipId: number; shipName: string }>;
  failed: Array<{ shipId: number; shipName: string; reason: string }>;
  combatReports?: CombatReportDto[];
}

/** Fleet-wide colony orbit order (STU defend/block colony). */
export type SpacecraftOrbitOrderMode = 'DEFEND' | 'BLOCKADE';

export interface SpacecraftOrbitOrderDto {
  colonyId: number;
  fleetId: number;
  mode: SpacecraftOrbitOrderMode;
}

/** Server-computed availability of one orbit order action with its reason. */
export interface SpacecraftOrbitOrderActionDto {
  available: boolean;
  reason: string | null;
}

/** Fleet-wide orbit order as seen from one ship, with its allowed actions. */
export interface SpacecraftOrbitOrderViewDto {
  /** Current order of the ship's fleet, at any colony. */
  order: (SpacecraftOrbitOrderDto & { colonyName: string }) | null;
  defend: SpacecraftOrbitOrderActionDto;
  blockade: SpacecraftOrbitOrderActionDto;
  stop: SpacecraftOrbitOrderActionDto;
}

export interface SpacecraftOrbitOrderResultDto {
  order: SpacecraftOrbitOrderDto;
  message: string;
}

export interface SpacecraftOrbitOrderStopResultDto {
  cleared: boolean;
  order: SpacecraftOrbitOrderDto | null;
  message: string;
}

export interface SpacecraftFieldContextDto {
  coordinates: { x: number; y: number };
  wormholePassages: SpacecraftWormholePassageOptionDto[];
  region?: {
    id: number;
    name: string;
    description: string | null;
  } | null;
  adminRegion?: { key: string; name: string } | null;
  starSystem: {
    id: number;
    name: string;
    systemTypeId?: number | null;
    canLeave: boolean;
    leaveReason: string | null;
  } | null;
  colony: {
    id: number;
    name: string;
    planetName: string;
    classId?: number | null;
    isOwn: boolean;
    /** Quick PM recipient; null for an ownerless colony. */
    owner?: { id: number; name: string } | null;
    canLand: boolean;
    canSurfaceScan: boolean;
    canAttack?: boolean;
    attackReason?: string | null;
  } | null;
  runtimeSystems?: SpacecraftRuntimeSystemsDto;
  /** Set in a colony orbit or while the fleet holds an orbit order. */
  orbitOrder?: SpacecraftOrbitOrderViewDto | null;
  /** STU `canBuildConstruction`: workbees, materials and an intact shuttle ramp. */
  construction?: {
    canBuild: boolean;
  };
  buoys?: SpacecraftBuoyDto[];
  anomalies?: AnomalyViewDto[];
  information: {
    canSectorScan: boolean;
    cartographyKnown: boolean;
    /** Active LSS range; the hint colours scale with twice this range like STU. */
    sensorRange?: number;
    /** STU "Anomalie in der Nähe": nearest active anomaly within twice the LSS range, only without anomalies on this field. */
    nearbyAnomalyDistance?: number | null;
    /** STU `influenceArea` macro: station territory of the galaxy field; `administrated` reads "Einflussbereich". */
    territory?: (StarmapTerritoryOwnerDto & { administrated: boolean }) | null;
    entrySystem?: {
      id: number;
      name: string;
      x: number;
      y: number;
      systemTypeId: number | null;
    } | null;
    colonizationTarget?: {
      celestialObjectId: number;
      name: string | null;
      classId: number | null;
      className: string | null;
      isColonizable: boolean;
      isAbandoned: boolean;
    } | null;
  };
}

/** Fleet header of the grouped NBS (STU FleetNfsItem); counts only visible ships. */
export interface SpacecraftNearbyFleetDto {
  id: number;
  name: string;
  leadShipId: number;
  username: string | null;
  isOwn: boolean;
  visibleShips: number;
  defending: boolean;
  blocking: boolean;
  canJoin: boolean;
  /** STU B_DOCK_FLEET: the viewing spacecraft is an own station and the fleet is own. */
  canDockFleet: boolean;
}

export interface SpacecraftNearbyDto {
  tachyonScanExpiresAt?: number | null;
  /** STU CLOAK_NBS: foreign cloaked ships are present but not revealed. */
  cloakedShipsHint?: boolean;
  /** STU order: sort DESC, id DESC. Ships reference these via `fleetId`. */
  fleets?: SpacecraftNearbyFleetDto[];
  actionsAvailable: boolean;
  hyperdriveActive: boolean;
  ships: SpacecraftNearbyTargetDto[];
  wrecks: Array<{
    id: number;
    hull: number;
    cargo: Array<{ commodityId: number; amount: number; name?: string | null }>;
    modules: Array<{ commodityId: number; amount: number; name?: string | null }>;
  }>;
}

export interface SpacecraftTransferQuoteDto {
  available: boolean;
  reason: string | null;
  colonyId: number;
  cargo: { shipUsed: number; shipMax: number; colonyFree: number };
  shipCargo: Array<{
    commodityId: number;
    commodityName: string;
    amount: number;
  }>;
  colonyCargo: Array<{
    commodityId: number;
    commodityName: string;
    amount: number;
  }>;
  /** Colony population carried as cargo on passenger ferries. */
  settlers?: {
    enabled: boolean;
    onShip: number;
    colonyWorkless: number;
    colonyPopulation: number;
    colonyPopulationMax: number;
    maxLoad: number;
    maxUnload: number;
  };
  energyPerCapacity: number;
}

/** STU `Transfer`: one generic action for all transfer types; crew is the first one moved here. */
export type TransferEntityType = 'SHIP' | 'COLONY';
export type TransferType = 'CREW';

export interface TransferEntityRefDto {
  type: TransferEntityType;
  id: number;
}

/** `isUnload` true: source → target, false: target → source (STU). The source is the acting side. */
export interface TransferRequestDto {
  source: TransferEntityRefDto;
  target: TransferEntityRefDto;
  isUnload: boolean;
  transferType: TransferType;
  amount: number;
  /**
   * STU "Einzelne Crewman transferieren": own crew that each switch to the other side, with the
   * target position on a ship (null = staffed automatically). Replaces `amount` when set.
   */
  crew?: Array<{ crewId: number; slot: SpacecraftCrewPosition | null }>;
}

export interface CrewTransferSideDto extends TransferEntityRefDto {
  name: string;
  /** All crew aboard (ship) or assigned (colony). */
  crew: number;
  /** Crew of the acting player. */
  ownCrew: number;
  /** Minimum crew of a ship; 0 for a colony. */
  minimum: number;
  /** Crew quarters (ship) or local crew limit (colony). */
  capacity: number;
  shipClassId: number | null;
  shipClassKey: string | null;
  /** Planet image input of a colony. */
  planet: { classId: number; name: string | null; objectType: number | null } | null;
  /** The player's own crew on this side (empty when hidden). */
  members: SpacecraftCrewManagementMemberDto[];
  /** Positions with their target of a ship (CREWMAN: null); empty for a colony. */
  positions: Array<{ slot: SpacecraftCrewPosition; target: number | null }>;
}

export interface CrewTransferQuoteDto {
  available: boolean;
  reason: string | null;
  maximum: number;
  source: CrewTransferSideDto;
  target: CrewTransferSideDto;
}

export interface TransferResultDto {
  amount: number;
  message: string;
}

export interface SpacecraftCommunicationLogDto {
  id: number;
  spacecraftId: number;
  authorId: number;
  body: string;
  isPrivate: boolean;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SpacecraftCommunicationLogPageDto {
  data: SpacecraftCommunicationLogDto[];
  total: number;
  page: number;
  limit: number;
}

export interface SpacecraftColonyMessageDto {
  colonyId: number;
  colonyName: string;
  message: string | null;
}

export interface SpacecraftCommunicationRecipientDto {
  userId: number;
  username: string;
  source: 'COLONY' | 'STATION' | 'SPACECRAFT';
}

export type SpacecraftEngineeringAmount = number | 'MAX';

export interface SpacecraftSalvagePodsResultDto {
  salvaged: number;
  /** Own crew that stays in the pod because the ship is full. */
  remaining: number;
  /** Foreign crew transferred to accessible trade posts. */
  foreign: number;
  /** Source ship EPS after the action. */
  energy: number;
  message: string;
}

/** One escape pod holding crew of the viewer ("Verschollene Crew"). */
export interface LostCrewPodDto {
  podId: number;
  /** STU "Rettungskapseln von (ship id)". */
  name: string;
  crewCount: number;
  /** Name of the pod class. */
  displayName: string;
  location: {
    scope: 'SYSTEM' | 'GALAXY';
    x: number;
    y: number;
    systemId?: number;
    layerId?: number;
  } | null;
}

export interface LostCrewTradePostDto {
  tradePostId: number;
  name: string;
  crewCount: number;
  location: LostCrewPodDto['location'];
}

export interface LostCrewShipDto {
  crewId: number;
  name: string;
  shipId: number;
  shipName: string;
}

export interface SpacecraftEpsTransferResultDto {
  transferred: number;
  requested: number;
  /** Source ship EPS after the transfer. */
  energy: number;
  message: string;
}

export interface SpacecraftReactorTransferTargetDto {
  shipId: number;
  name: string;
  reactorFuel: number;
  reactorFuelMax: number;
}

export interface SpacecraftReactorTransferRequestDto {
  transfers: Array<{ targetShipId: number; amount: number }>;
}

export interface SpacecraftReactorTransferResultDto {
  transferred: number;
  reactorFuel: number;
  message: string;
}

export interface SpacecraftEngineeringResultDto {
  transferred: number;
  energy: number;
  energyMax: number;
  battery: number;
  batteryMax: number;
  reactorFuel: number;
  reactorFuelMax: number;
}

export interface SpacecraftSelfDestructResultDto {
  spacecraftId: number;
  status: 'DESTROYED';
  alreadyDestroyed: boolean;
}

/**
 * Active distress call on the Maindesk. `details` only for the viewer's own
 * ships and ships of friends (STU `EmergencyWrapper#showDetails`); everyone
 * else sees the sector only.
 */
export interface SpacecraftDistressSignalDto {
  id: number;
  message: string;
  startedAt: string;
  sectorLabel: string;
  details: {
    spacecraftId: number;
    shipName: string;
    ownerId: number;
    ownerName: string;
    locationLabel: string;
  } | null;
}
export * from './movement-result.js';

/** Potential disassembly returns before the colony storage limit is applied. */
export interface ShipDisassemblyReturns {
  reactorFuel: Array<{ commodityId: number; amount: number }>;
  torpedoes: Array<{ commodityId: number; amount: number }>;
  /** Cargo destroyed with the ship (STU `SpacecraftRemover`). */
  lostCargo: Array<{ commodityId: number; amount: number }>;
}

export interface SpacecraftCargoDisposeRequestDto {
  items: Array<{ commodityId: number; amount: number }>;
}

export interface SpacecraftCargoDisposeResultDto {
  messages: string[];
  cargo: Array<{
    id: number;
    commodityId: number;
    amount: number;
    commodityName: string;
  }>;
  cargoUsed: number;
}

export interface NavicomputerDestinationDto {
  layerId: number;
  x: number;
  y: number;
}

export interface NavicomputerLayerDto {
  id: number;
  name: string;
  width: number;
  height: number;
}

export interface NavicomputerJumpResultDto {
  shipIds: number[];
  locationId: number;
  cooldownUntil: number;
  /** Alert fights at the destination. */
  combatReports?: CombatReportDto[];
}

export interface FieldMiningResourceDto {
  commodityId: number;
  rate: number;
  /** Highest stock per field of this type (sc-AUD-12b, SWU balance). */
  maxStock: number;
}

export interface ResourceCollectionDto {
  state: 'IDLE' | 'GATHER_RESOURCES';
  selectedCommodityId: number | null;
  /** `stock`/`maxStock`: remaining and full field supply (STU `LocationMining`). */
  options: Array<
    FieldMiningResourceDto & { name: string; stock: number; maxStock: number }
  >;
  freeCargo: number;
  activationEps: number;
  epsPerTick: number;
  blockReason: string | null;
}

export interface ResourceConversionDto {
  active: boolean;
  selectedCommodityId: number | null;
  options: Array<{
    sourceCommodityId: number;
    targetCommodityId: number;
    sourceName: string;
    targetName: string;
    inputAmount: number;
    outputAmount: number;
    mode: 'COMPRESSOR' | 'SUBLIMATOR';
    producible: boolean;
  }>;
  activationEps: number;
  epsPerTick: number;
  blockReason: string | null;
}

export interface ShuttleManagementDto {
  isShuttle: boolean;
  capacity: number;
  storedCount: number;
  blockReason: string | null;
  stored: Array<{
    commodityId: number;
    name: string;
    amount: number;
    energyCost: number;
    crewRequired: number;
    blockReason: string | null;
  }>;
  nearby: Array<{ id: number; name: string; blockReason: string | null }>;
  colonies: Array<{ id: number; name: string; blockReason: string | null }>;
}

/** Ship hangar of a carrier: what it carries, what fits, and which own ships nearby could be taken in. */
export interface ShipHangarDto {
  hangarModules: number;
  /** Hangar points of all hangar modules (5 each) and the points the carried ships use. */
  capacity: number;
  used: number;
  /** Crew places left for carried ships. */
  crewFree: number;
  launchEnergy: number;
  launchHypermatter: number;
  /** Why the carrier cannot take in or launch anything at all, or null. */
  blockReason: string | null;
  carried: Array<{ id: number; name: string; points: number; crew: number; hull: number; hullMax: number; blockReason: string | null }>;
  nearby: Array<{ id: number; name: string; points: number; blockReason: string | null }>;
}

export interface StationScrappingDto {
  confirmationCode: string;
  active: boolean;
  immediate: boolean;
  remainingTicks: number;
  requiredWorkbees: number;
  dockedWorkbees: number;
  blockReason: string | null;
}

export interface SignatureMaskChoiceDto {
  shipClassId: number;
  name: string;
  driveLevel: number;
  epsCost: number;
}
export interface SignatureMaskDto {
  energy: number;
  blockReason: string | null;
  choices: SignatureMaskChoiceDto[];
  active: { shipClassId: number; name: string; expiresAt: string } | null;
}

export interface RpgSceneSpacecraftDto {
  id: number;
  name: string;
  shipClassId: number;
  plotId: number | null;
  plotTitle: string | null;
  hidden: boolean;
  location: SpaceLocationDto | null;
  /** STU database entry of category "RPG-Schiffe" attached to this ship. */
  databaseEntry: { name: string; description: string } | null;
}
export interface RpgScenePlotDto { id: number; title: string; }
export type SpacecraftVisibilityPayload =
  | { type: 'REMOVED'; shipId: number }
  | { type: 'STATE'; shipId: number; state: SharedLivePositionDto };

export { getShieldRegenerationRate, SHIELD_REGENERATION_INTERVAL_MS, type ShieldRegenerationInput } from './shield-regeneration.js';

/** STU `ShowSensorScan`: a sensor array scans one field within its long-range sensor range. */
export interface StationSensorScanDto {
  energyCost: number;
  energy: number;
  field: {
    scope: 'GALAXY' | 'SYSTEM';
    x: number;
    y: number;
    fieldType: { id: number; name: string };
    effects: string[];
    celestialObject: { name: string | null; classId: number | null; objectType: number } | null;
    starSystem: { id: number; name: string } | null;
  };
  ships: Array<{
    id: number;
    name: string;
    shipClassId: number;
    kind: 'SHIP' | 'STATION';
    ownerName: string | null;
    isOwn: boolean;
  }>;
  signatures: Array<{
    id: number;
    shipClassName: string | null;
    spacecraftName: string | null;
    fromDirection: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST' | null;
    toDirection: 'NORTH' | 'EAST' | 'SOUTH' | 'WEST' | null;
    isCloaked: boolean;
    createdAt: string;
  }>;
  fadedSignatures: { uncloaked: number; cloaked: number };
}

/** STU `ShowSystemSensorScan`: the whole star system behind a galaxy field a sensor array scanned. */
export interface StationSystemSensorScanDto {
  systemId: number;
  systemName: string;
  systemTypeId: number;
  maxX: number;
  maxY: number;
  stars: Array<{ centerX: number; centerY: number; role: 'primary' | 'secondary' }>;
  fields: Array<{
    id: number;
    sx: number;
    sy: number;
    fieldType: { id: number; key: string; name: string; effects: string[] };
    effects: string[];
    celestialObject: {
      id: number;
      name: string | null;
      objectType: number;
      classId: number | null;
      posX: number;
      posY: number;
      shielded: boolean;
    } | null;
  }>;
  /** Ships visible to the viewer; cloaked ships only while the station's tachyon scan is fresh. */
  ships: Array<{
    id: number;
    name: string;
    shipClassId: number;
    kind: 'SHIP' | 'STATION';
    ownerName: string | null;
    isOwn: boolean;
    x: number;
    y: number;
  }>;
}
export * from './ship-name.js';
