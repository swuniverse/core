import type {
  ColonyFieldYieldDto,
  ProductionBoostState,
  ShipModuleSelection,
  SpaceLocationDto,
} from '@swuniverse/shared';

export type { ShipModuleSelection };

export interface ColonyFieldUpgrade {
  id: number;
  fromBuildingId: number;
  toBuildingId: number;
  researchId: number | null;
  description: string;
  energyCost: number;
  costs: Array<{ commodityId: number; amount: number }>;
  downgrade?: boolean;
  /** Ertrag des Zielgebäudes auf diesem Feld (Backend). */
  yield?: ColonyFieldYieldDto | null;
}

export interface ColonyField {
  id: number;
  fieldIndex: number;
  fieldType: number;
  terrainTileId: string | null;
  /** SWU planetarer Bonus-Marker (KYBER|PHRIK|FERTILE|ENERGY|ATTRACTIVE). */
  bonusMarker?: string | null;
  /** false = Marker am Feld, passt aber nicht (mehr) zum aktuellen Tile -> ausgegraut. */
  bonusMarkerActive?: boolean | null;
  /** Ertrag des Gebäudes auf diesem Feld aus der Koloniebilanz (Backend). */
  yield?: ColonyFieldYieldDto | null;
  layer?: 'ORBIT' | 'SURFACE' | 'UNDERGROUND' | null;
  buildingId: number | null;
  isBuilding: boolean;
  isActive: boolean;
  integrity?: number;
  maxIntegrity?: number;
  buildProgress: number;
  buildFinishesAt: string | null;
  /** Server-berechneter Baufortschritt 0..100 (null, wenn unbekannt). */
  buildProgressPercent?: number | null;
  activateAfterBuild?: boolean;
  terraformingId?: string | null;
  terraformingFinishesAt?: string | null;
  /** 0–100; null when the duration is unknown. */
  terraformingProgressPercent?: number | null;
  terraformingTargetTileId?: string | null;
  /** Kuppel fertig / im Bau (Fertigstellung). */
  hasDome?: boolean;
  domeFinishesAt?: string | null;
  /** Wrack-Kachel: repariert / Fertigstellung / Reparaturplan (nur solange offen). */
  wreckRepaired?: boolean;
  wreckRepairFinishesAt?: string | null;
  wreckRepair?: {
    damage: number;
    costs: Array<{ commodityId: number; amount: number }>;
    durationMinutes: number;
    hasRepairStationBonus: boolean;
  } | null;
  availableUpgrades?: ColonyFieldUpgrade[];
  /** Untergrund vor Forschung "Untergrund-Wissen" gesperrt. */
  locked?: boolean;
  /** Admin sieht echte Daten trotz `locked` (Frontend zeigt z.B. Graustufen). */
  adminPreview?: boolean;
}

export interface ColonyStorageItem {
  id: number;
  commodityId: number;
  amount: number;
}

export interface HangarRefitShip {
  key: string | null;
  name: string;
  amount: number;
  shipClassId: number;
  shipClassName: string;
  modules: ShipModuleSelection[];
}

export type ShipyardQueueMode = 'BUILD' | 'REPAIR' | 'RETROFIT';
export type ShipyardQueueEntry = {
  id: number;
  shipClassId: number;
  spacecraftId?: number | null;
  /** Shipyard function a BUILD/RETROFIT job occupies; null for legacy/repair jobs. */
  buildingFunctionId?: number | null;
  mode?: ShipyardQueueMode;
  name: string;
  canReactivate?: boolean;
  reactivationBlockedReason?: string | null;
  buildPlanName: string | null;
  buildPlanId?: number | null;
  buildPlanSignature?: string | null;
  moduleSelections: ShipModuleSelection[];
  moduleTypes: string[];
  moduleCommodityIds?: number[];
  moduleNames?: string[];
  repairSnapshot?: {
    hullBefore: number;
    hullAfter: number;
    moduleIntegrityBefore: Array<{ moduleId: number; integrity: number }>;
    costs: Array<{ commodityId: number; amount: number }>;
  } | null;
  retrofitSnapshot?: {
    oldModuleSelections: ShipModuleSelection[];
    newModuleSelections: ShipModuleSelection[];
    newModuleTypes: string[];
    returnedModuleCommodityIds: number[];
    consumedModuleCommodityIds: number[];
  } | null;
  finishesAt: string;
  stoppedAt?: string | null;
  status: string;
};

export type TorpedoDamageTypeDto =
  | 'PROTON'
  | 'QUANTUM'
  | 'HEAVY_QUANTUM'
  | 'PLASMA'
  | 'HEAVY_PLASMA';

export interface TorpedoTypeDto {
  id: number;
  commodityId: number;
  name: string;
  level: number;
  baseDamage: number;
  criticalChance: number;
  hitFactor: number;
  hullDamageFactor: number;
  shieldDamageFactor: number;
  variance: number;
  damageType?: TorpedoDamageTypeDto;
  energyCost: number;
  productionAmount: number;
  researchId: number | null;
  amount?: number;
}

export enum BuildingMassActionMode {
  EPS_CONSUMERS = 1,
  SELECTION = 2,
  EPS_PRODUCERS = 3,
  INDUSTRY = 4,
  RESIDENTIALS = 5,
  COMMODITY_CONSUMERS = 6,
  COMMODITY_PRODUCERS = 7,
}

export interface BuildingRepairPlan {
  fieldIndex: number;
  buildingId: number | null;
  buildingName: string;
  integrity: number;
  maxIntegrity: number;
  damageRatio: number;
  energyCost: number;
  costs: Array<{ commodityId: number; amount: number }>;
  repairable: boolean;
  reason?: string;
}

export interface BuildingRepairPreview {
  fields: BuildingRepairPlan[];
  totalEnergyCost: number;
  totalCosts: Array<{ commodityId: number; amount: number }>;
}

export interface BuildingRepairResult {
  action: 'REPAIR';
  repaired: Array<{
    fieldIndex: number;
    buildingId: number;
    buildingName: string;
  }>;
  skipped: Array<{
    fieldIndex: number;
    buildingId: number | null;
    reason: string;
  }>;
  totalEnergyCost: number;
  totalCosts: Array<{ commodityId: number; amount: number }>;
  previewAfter: BuildingRepairPreview;
}

export interface BuildingMassActionResult {
  mode: BuildingMassActionMode;
  action: 'ACTIVATE' | 'DEACTIVATE' | 'REPAIR';
  changed: Array<{
    fieldIndex: number;
    buildingId: number;
    buildingName: string;
  }>;
  skipped: Array<{
    fieldIndex: number;
    buildingId: number | null;
    reason: string;
    reasonCode?: string;
  }>;
  summaryAfter: {
    energyDelta: number;
    workersUsed: number;
    freeWorkers: number;
    maxStorage: number;
    maxHousing: number;
    storageFree?: number;
    energyCurrent?: number;
    energyMax?: number;
    activeFunctionIds?: number[];
  };
}

export interface ColonyEffectiveFunction {
  id: number;
  key: string;
  name: string;
  buildingIds: number[];
}

export interface ColonyFeatureTabAccess {
  visible: boolean;
  reason?: string;
  requiredFunctionIds?: number[];
  presentFunctionIds?: number[];
  activeFunctionIds?: number[];
}

export interface ColonyFeatureAccess {
  tabs: Record<string, ColonyFeatureTabAccess>;
  functions: {
    present: ColonyEffectiveFunction[];
    active: ColonyEffectiveFunction[];
    groups: Record<
      string,
      { presentFunctionIds: number[]; activeFunctionIds: number[] }
    >;
  };
}

export interface ColonyEffectiveState {
  orbitalMaintenance: {
    production: number;
    consumption: number;
    balance: number;
  };
  population: {
    current: number;
    workers: number;
    available: number;
    maxHousing: number;
    freeHousing: number;
    housingBonus: number;
  };
  energy: {
    current: number;
    max: number;
    delta: number;
    production: number;
    consumption: number;
  };
  storage: {
    current: number;
    max: number;
    free: number;
    delta: number;
    bonus: number;
  };
  functions: {
    active: ColonyEffectiveFunction[];
    activeIds: number[];
  };
  production: {
    storage: Array<{ commodityId: number; amount: number }>;
    effects: Array<{ commodityId: number; amount: number }>;
    deposits: Array<{ commodityId: number; amount: number }>;
  };
  shortages: Array<{
    code: string;
    label: string;
    commodityId?: number;
    amount?: number;
  }>;
}

export type ShipyardGroup =
  | 'CORE_SYSTEMS'
  | 'DEFENSE_SYSTEMS'
  | 'OFFENSE_SYSTEMS';

export type ShipyardType =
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

export interface ColonyDetailV2 {
  featureAccess?: ColonyFeatureAccess;
  activeFunctions?: ColonyEffectiveFunction[];
  effectiveState?: ColonyEffectiveState;
  /** Energie je Solargebaeude bei diesem Solarertrag (Backend). */
  solarEnergy?: Record<number, number>;
  surface?: {
    width: number;
    rotationFactor: number | null;
    layers: Array<'ORBIT' | 'SURFACE' | 'UNDERGROUND'>;
    hasUnderground: boolean;
  };
  buildingManagement?: {
    counts: {
      active: number;
      inactive: number;
      damaged: number;
      building: number;
    };
    fields: Array<{
      fieldIndex: number;
      layer?: 'ORBIT' | 'SURFACE' | 'UNDERGROUND' | null;
      buildingId: number | null;
      buildingName: string;
      isActive: boolean;
      isBuilding: boolean;
      integrity: number;
      maxIntegrity: number;
      epsProc: number;
      bevUse: number;
      bevPro: number;
      production: Array<{ commodityId: number; amount: number }>;
      functions?: ColonyEffectiveFunction[];
      skipReason?: { code: string; label: string } | null;
    }>;
    usableCommodities: Array<{ id: number; name: string }>;
  };
  energy: { current: number; max: number; delta: number };
  storage: { current: number; max: number; delta: number };
  /** Was der nächste Tick abschaltet und ob das Lager voll läuft (Koloniebilanz). */
  tickForecast?: {
    deactivations: Array<{
      fieldIndex: number;
      buildingId: number;
      buildingName: string;
      reason: string;
      commodityId?: number;
    }>;
    storageFull: { commodityId: number; name: string } | null;
  };
  waste?: { canDiscard: boolean; requiredFunctionId: number };
  options?: {
    name: string;
    colonyMessage: string | null;
    populationLimit: number;
    immigrationEnabled: boolean;
  };
  population: {
    current: number;
    max: number;
    growth: number;
    workers: number;
    available: number;
    housing: number;
    housingFree?: number;
    housingMax?: number;
    housingBonus?: number;
    populationLimit?: number;
    immigrationEnabled?: boolean;
  };
  inventory: Array<{
    id: number;
    commodityId: number;
    name: string;
    nameShort: string;
    amount: number;
    delta: number;
  }>;
  productionDeltas: Array<{
    commodityId: number;
    name: string;
    nameShort: string;
    amount: number;
  }>;
  deposits?: Array<{
    commodityId: number;
    name: string;
    nameShort: string;
    amountLeft: number;
    delta: number;
    /** Nachschub pro Tick vor Abbau. */
    inflow?: number;
    depleted: boolean;
  }>;
  asteroidExhausted?: boolean;
  activeBuildJobs: Array<{
    fieldIndex: number;
    buildingId: number;
    buildingName: string;
    finishesAt: string | null;
    progress: number;
  }>;
  effects: Array<{ label: string; value: number; source: string }>;
  /** STU "Station im Orbit": own station, or an uncloaked foreign one. */
  orbitStation?: {
    id: number;
    name: string;
    shipClassId: number;
    shipClassKey: string | null;
    shipClassName: string;
    ownerId: number;
    ownerName: string | null;
    isOwn: boolean;
  } | null;
  /** Uncloaked foreign ships in orbit, public data only (STU). */
  foreignOrbitShips?: Array<{
    id: number;
    name: string;
    shipClassId: number;
    shipClassKey: string | null;
    shipClassName: string;
    ownerId: number;
    ownerName: string | null;
    fleetId: number | null;
    fleetName: string | null;
  }>;
  orbitShips: Array<{
    id: number;
    name: string;
    shipClassId: number;
    shipClassKey?: string | null;
    shipClassName?: string;
    shipCategory?: string | null;
    shipRole?: string | null;
    status: string;
    hull: number;
    hullMax: number;
    shields: number;
    shieldsMax: number;
    energy: number;
    energyMax: number;
    warpdrive: number;
    warpdriveMax: number;
    crew: number;
    crewRequired: number;
    crewMax: number;
    hasEnoughCrew: boolean;
    canLand?: boolean;
    landReason?: string | null;
    disassemblyReturns?: import('@swuniverse/shared').ShipDisassemblyReturns;
    canDisassemble?: boolean;
    canRepair?: boolean;
    canRetrofit?: boolean;
    canManage?: boolean;
    canDefend?: boolean;
    canBlock?: boolean;
    canManageShuttle?: boolean;
    shuttleCapacity?: number;
    shuttleStored?: number;
    orbitAssignment?: {
      id: number;
      mode: 'DEFEND' | 'BLOCKADE';
      fleetId: number;
    } | null;
    orbitGroup?: 'SINGLE' | 'FLEET';
    orbitGroupLabel?: string;
    fleetId?: number | null;
    actionBlockers?: {
      defend?: string | null;
      block?: string | null;
      shuttleManagement?: string | null;
      station?: string | null;
    };
    station?: {
      id: number;
      name: string;
      type?: string | null;
    } | null;
    damageSummary?: { hullDamage: number; damagedModules: number };
    modules?: Array<{
      id: number;
      moduleType: string;
      category: string;
      level: number;
      integrity: number;
      isActive: boolean;
      commodityId: number | null;
      slotId?: string | null;
    }>;
    cargoMax?: number;
  }>;
  research: { pointsPerTick: number };
  planetaryDefense?: Array<{
    fieldIndex: number;
    buildingId: number;
    buildingName: string;
    functionId: number;
    functionName: string;
  }>;
  shipBuildQueue?: ShipyardQueueEntry[];
  shipyardQueue?: ShipyardQueueEntry[];
  availableShipModules?: Array<{
    commodityId: number;
    commodityName: string;
    amount: number;
    moduleType: string;
    moduleCategory: string;
    shipyardGroup: ShipyardGroup;
    shipyardType: ShipyardType;
    moduleLevel: number;
    moduleClass: number;
    researchRequired: string | null;
    faction: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE' | null;
    displayName: string;
    /** Load at the standard level in percent of the reactor output (see moduleReactorLoad). */
    reactorLoad?: number;
    effects: string[];
    /** What the module adds to the ship's figures (see the backend moduleStatDeltas). */
    statDeltas?: Partial<Record<'hullPercent' | 'shieldPercent' | 'sensorRange' | 'weaponDamage' | 'torpedoFactor' | 'evadeBonus' | 'warpdrive' | 'eps' | 'reactor' | 'cargo', number>>;
    shipyardModuleStats: {
      level: number;
      upgradeFactor: number;
      downgradeFactor: number;
      crew: number;
      energyCost: number;
      defaultFactor: number;
    } | null;
    compatibleShipClassIds?: number[];
  }>;
  buildplans?: Array<{
    id: number;
    shipClassId: number;
    name: string;
    signature: string;
    moduleSelections: ShipModuleSelection[];
    moduleCommodityIds: number[];
    moduleTypes: string[];
    /** Name per selected slot, same order as moduleSelections. */
    moduleNames?: string[];
    shipCount?: number;
    /** Scaled build time in seconds; null when the hull is unknown. */
    buildSeconds?: number | null;
    crewRequired?: number | null;
    canDelete: boolean;
  }>;
  fabricationQueue?: Array<{
    id: number;
    queueType: 'MODULE' | 'TORPEDO';
    itemKey: string;
    displayName: string;
    amount: number;
    outputCommodityId: number | null;
    outputAmount: number;
    buildingFunctionId: number;
    functionName: string;
    finishesAt: string;
    status: string;
  }>;
  fabricationCatalog?: Array<{
    itemKey: string;
    queueType: 'MODULE' | 'TORPEDO';
    displayName: string;
    outputCommodityId: number;
    outputAmount: number;
    moduleType?: string;
    moduleCategory?: string;
    fabricationCategory?: string;
    moduleLevel?: number | null;
    shipyardGroup?: ShipyardGroup | null;
    shipyardType?: ShipyardType | null;
    moduleClass?: number;
    moduleTier?: number;
    researchId?: number | null;
    researchRequired?: string | null;
    faction?: 'REBEL_ALLIANCE' | 'GALACTIC_EMPIRE';
    buildingFunctionIds: number[];
    energyCost?: number;
    /** Free workers consumed per unit (the colony's unemployed move into the product). */
    populationCost?: number;
    durationSeconds: number;
    costs: Array<{ commodityId: number; amount: number }>;
    available: boolean;
    /** Hulls this module fits (level range, role, special slots). */
    compatibleShipClassIds?: number[];
  }>;
  activeFabricationFunctionIds?: number[];
  defense?: {
    shields: { current: number; max: number; frequency: number | null };
    activeFunctionIds: number[];
    energyPhalanx: boolean;
    particlePhalanx: boolean;
    antiParticle: boolean;
    torpedoTypeId: number | null;
    selectedTorpedoType?: TorpedoTypeDto | null;
    availableTorpedoTypes?: TorpedoTypeDto[];
  };
  hangar?: {
    hasAirfield: boolean;
    hasFighterShipyard: boolean;
    inventory: Array<{
      shipClassKey: string;
      hangarCommodityId: number;
      displayName: string;
      amount: number;
    }>;
    buildable: Array<{
      shipClassId: number;
      shipClassKey: string;
      shipClassName: string;
      hangarCommodityId: number;
      displayName: string;
      buildEnergyCost: number;
      startEnergyCost: number;
      startCosts?: Array<{ commodityId: number; amount: number }>;
      buildCosts: Array<{ commodityId: number; amount: number }>;
      defaultModules: Array<{ commodityId: number; name: string }>;
      maxBuildable: number;
      crewRequired: number;
      /** One fixed fit instead of a module choice (TIEs). */
      massProduced?: boolean;
      /** Values of the finished ship with its modules. */
      hull?: number;
      shields?: number;
    }>;
    /** Ships in the hangar that a yard here can refit; `key` null stands for the new hulls of the class. */
    refittable?: HangarRefitShip[];
    startable: Array<{
      shipClassId: number;
      shipClassKey: string;
      shipClassName: string;
      hangarCommodityId: number;
      displayName: string;
      amount: number;
      /** Ships that landed here, part of `amount`; they start as they were. */
      landedShips?: Array<{
        key: string;
        name: string;
        modules: Array<{ name: string; level: number }>;
        crewRequired: number;
        startLockReason?: string | null;
      }>;
      startLockReason?: string | null;
      startEnergyCost: number;
      startCosts?: Array<{ commodityId: number; amount: number }>;
      crewRequired: number;
      defaultModules: Array<{ commodityId: number; name: string }>;
    }>;
    landableOrbitShips: Array<{
      id: number;
      name: string;
      shipClassId: number;
    }>;
  };
  orbitBlockers?: {
    shuttleManagement?: string | null;
    station?: string;
    defense?: string | null;
  };
  orbitAssignments?: Array<{
    id: number;
    mode: 'DEFEND' | 'BLOCKADE';
    fleetId: number;
    spacecraftId: number;
    createdAt: string;
  }>;
  social?: {
    local: {
      primaryEffect: { commodityId: number; name: string; value: number };
      secondaryEffect: { commodityId: number; name: string; value: number };
      negativeEffect: number;
      /** ceil(population / 70) */
      populationEffect: number;
      /** Elend: ceil(farm workers / 10), part of negativeEffect. */
      misery: number;
      miseryBreakdown: {
        /** Workers of misery-causing buildings (farms, breweries). */
        workers: number;
        fromWorkers: number;
        fromUpgrades: number;
        fromHousing: number;
        total: number;
      };
      /** false: Elend is shown, but does not lower the crew yet. */
      miseryActive: boolean;
      lifeStandard: {
        commodityId: number;
        name: string;
        value: number;
        absolute: number;
        percent: number;
      };
      /** Pooled over all active colonies of the account (Elend und Hoffnung). */
      accountLifeStandard: {
        absolute: number;
        population: number;
        workers: number;
        percent: number;
      };
      generatedCrew: number;
      workers: number;
      population: number;
    };
    global: {
      globalCrewLimit: number;
      crewOnShips: number;
      availableCrewOnColony: number;
      inTraining: number;
      trainableRemaining: number;
    };
    calculatorDefaults: {
      primaryEffect: number;
      secondaryEffect: number;
      negativeEffect: number;
      misery: number;
      workers: number;
      lifeStandardAbsolute: number;
      accountPopulation: number;
      population: number;
      generatedCrew: number;
    };
  };
  crew?: {
    available: number;
    assignedToColony: number;
    inTraining: number;
    localLimit: number;
    globalLimit: number;
    remainingGlobal: number;
    trainableNow: number;
    trainingFacility?: {
      present: boolean;
      active: boolean;
      mode: 'ACADEMY' | 'CENTRAL' | null;
      maxConcurrent: number | null;
      presentFunctionIds: number[];
      activeFunctionIds: number[];
    };
    trainingQueue: Array<{
      id: number;
      amount: number;
      finishesAt: string;
      status: string;
    }>;
  };
  shipyard: {
    unlocked: boolean;
    completed: boolean;
    inProgress: boolean;
    buildingId: number;
    buildingName: string;
    hasAirfield?: boolean;
    airfieldPresentFunctionIds?: number[];
    airfieldActiveFunctionIds?: number[];
    airfield?: {
      present: boolean;
      active: boolean;
      buildableCount: number;
      startableCount: number;
      landableCount: number;
    };
    orbitalMaintenance?: {
      production: number;
      consumption: number;
      balance: number;
    };
    fighterPresentFunctionIds?: number[];
    fighterActiveFunctionIds?: number[];
    presentFunctionIds?: number[];
    activeFunctionIds?: number[];
    repairPresentFunctionIds?: number[];
    repairActiveFunctionIds?: number[];
    shipClassLayouts?: Array<{
      shipClassId: number;
      /** Hull's unlock tech has been researched by the player (or needs none). */
      unlocked?: boolean;
      /** Own non-destroyed ships of this hull. */
      inUseCount?: number;
      buildplanCount?: number;
      imageKey: string;
      layoutKey: string;
      fixedModuleCommodityIds?: number[] | null;
      /** Base modules are taken this many times, the same module each time (special slots stay single). */
      baseModuleCount?: number;
      fixedBuildCosts?: Array<{ commodityId: number; amount: number }> | null;
      hullBuildCosts?: Array<{ commodityId: number; amount: number }> | null;
      resourceOnly?: boolean;
      baseStats: {
        moduleLevel: number;
        baseCrew: number;
        /** What the modules may draw together in percent; null: no limit. */
        reactorLimit?: number | null;
        /** The hull of these classes never grows with armour. */
        fixedHull?: boolean;
        baseEvadeChance: number;
        baseHull: number;
        baseShield: number;
        baseDamage: number;
        baseSensorRange: number;
        baseWarpdrive: number;
        baseEps: number;
        baseReactor: number;
        /** Damage factor of the ship class applied to energy weapons. */
        damageFactor?: number;
        /** Module level of the standard fit (the size of the class). */
        standardLevel?: number;
        /** EPS paid by the colony to build or retrofit this hull. */
        epsCost?: number;
      } | null;
      slots: Array<{
        slotId: string;
        moduleCategory: ShipyardType;
        label: string;
        anchorX: number;
        anchorY: number;
        calloutSide: 'left' | 'right' | 'top' | 'bottom';
        order: number;
        required?: boolean;
      }>;
    }>;
  };
}

export interface Colony {
  id: number;
  name: string;
  colonyClassId?: number;
  energy: number;
  energyMax: number;
  population: number;
  populationMax: number;
  storageUsed: number;
  storageMax: number;
  locationLabel?: string;
  location?: SpaceLocationDto | null;
  fieldCount?: number;
  storageItemCount?: number;
  posX?: number;
  posY?: number;
  celestialObject?: {
    name: string | null;
    description: string | null;
    classId: number | null;
    objectType?: number;
  };
  starSystem?: {
    id: number;
    name: string;
    cx?: number;
    cy?: number;
    layerId?: number;
    systemTypeId: number;
    systemTypeName?: string;
    maxX: number;
    maxY: number;
  };
  fields?: ColonyField[];
  storage?: ColonyStorageItem[];
  detailV2?: ColonyDetailV2;
  stats?: {
    isBlockaded?: boolean;
  };
  signatureCount?: number;
  overview?: {
    location: {
      x: number;
      y: number;
      systemName: string | null;
      systemX: number | null;
      systemY: number | null;
      systemTypeId: number | null;
    };
    status: {
      blocked: boolean;
      defended: boolean;
    };
    population: {
      current: number;
      max: number;
      immigration: number;
    };
    energy: {
      current: number;
      max: number;
      production: number;
    };
    storage: {
      current: number;
      max: number;
      production: number;
    };
    /** Grundversorgung des ganzen Accounts, gleich für alle Kolonien. */
    accountFoodSupply?: { absolute: number; population: number; percent: number };
  };
  crewSummary?: { assigned: number; limit: number; inTraining: number };
  /** Start-Produktionsboost des Besitzers; null ohne Boost. */
  productionBoost?: ProductionBoostState | null;
  productionDeltas?: Array<{ commodityId: number; amount: number }>;
  /** Negative balances with range in ticks (STU CommodityConsumption). */
  consumption?: Array<{ commodityId: number; amount: number; rounds: number }>;
  terraformingJobs?: Array<{
    fieldIndex: number;
    name: string;
    finishesAt: string | null;
    /** 0–100; null when the duration is unknown. */
    progress?: number | null;
  }>;
  moduleJobs?: Array<{ name: string; amount: number }>;
  activeBuildJobs?: Array<{
    fieldIndex: number;
    buildingId: number;
    buildingName: string;
    finishesAt: string | null;
    activateAfterBuild?: boolean;
  }>;
}

export interface BuildingDef {
  id: number;
  name: string;
  rawName?: string;
  nameShort?: string;
  description: string;
  category: string;
  costs: Record<string, number>;
  resourceCosts?: Array<{ commodityId: number; amount: number }>;
  /** Zahlen (alte STU-Feldtypen) und/oder SWU-Feldkategorie-Strings (z.B. "standard", "orbit"). */
  allowedFieldTypes: Array<number | string>;
  isUnique: boolean;
  visible?: boolean;
  researchId?: number | null;
  production: Array<{ commodityId: number; amount: number }>;
  lager?: number;
  bonuses: { energy: number; population: number; storage: number };
  fieldAlternatives?: Array<{
    fieldtype: number;
    alternateBuildingId: number;
    researchId: number | null;
  }>;
  researchPoints?: number;
  researchRequired?: string;
  bmCol?: number;
  epsCost?: number;
  epsProc?: number;
  bevUse?: number;
  bevPro?: number;
  integrity?: number;
  functions?: number[];
}

export interface CommodityDef {
  id: number;
  name: string;
  nameShort: string;
  sort?: number;
  type?: number;
  visible?: boolean;
  npcCommodity?: boolean;
  bound?: boolean;
  isBeamable?: boolean;
  isTradeable?: boolean;
  isSaveable?: boolean;
  isEffect?: boolean;
  isDeposit?: boolean;
  isShuttle?: boolean;
  isWorkbee?: boolean;
}

export interface TerraformingDef {
  /** String, damit sowohl alte STU-Zahlen-IDs als auch neue SWU-IDs (z.B. "J810J840") passen. */
  id: string;
  description: string;
  /** SWU-Tile-Codes (z.B. "E432") oder alte STU-Feldtyp-Zahlen, jeweils als String normalisiert. */
  fromFieldType: string;
  toFieldType: string;
  energyCost: number;
  duration: number;
  researchId: number | null;
  costs: Array<{ commodityId: number; amount: number }>;
  condition?: { operator: '<' | '>'; value: number };
  autoAfterTicks?: number;
}

export interface FieldCategoriesSummary {
  tiles: Record<string, string[]>;
  anyCategories: string[];
  terrainBaseTypes?: TerrainBaseTypes;
}

export type TerrainBaseTypes = Record<string, number>;

export interface ShipClassDef {
  id: number;
  key: string;
  name: string;
  category: string;
  role: string;
  hullBase: number;
  shieldBase: number;
  cargoCapacity: number;
  crewMin: number;
  crewMax: number;
  warpBase: number;
  starterAllowed: boolean;
  unlockTechId?: number | null;
  unlocked?: boolean;
  requirementLabel?: string | null;
  buildCosts?: Array<{ commodityId: number; amount: number; name: string }>;
  allowedBuildingFunctionIds?: number[] | null;
}

/** Planetarer Schild errichtet (Schildenergie > 0) - waehlt die Schild-Variante der Planetengrafik. */
export function isColonyShielded(colony: Colony): boolean {
  return (colony.detailV2?.defense?.shields.current ?? 0) > 0;
}
