import { applyShipClassCrewRules } from './ship-class-crew-rules';
import { HANGAR_MODULE_NAMES, MULTI_ROLE, isColonySphereModule, isMultiSpecialModule, maxHangarModules, specialSlotCount, weaponAllowedForRole } from './ship-class-rules';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import * as yaml from 'js-yaml';
import * as fs from 'fs';
import * as path from 'path';

export interface Commodity {
  id: number;
  name: string;
  nameShort: string;
  description: string;
  density: number;
  type: number;
  visible: boolean;
  npcCommodity: boolean;
  bound: boolean;
  isBeamable: boolean;
  isTradeable: boolean;
  isTradeOnly: boolean;
  isSaveable: boolean;
  isEffect: boolean;
  isDeposit: boolean;
  isShuttle?: boolean;
  isWorkbee?: boolean;
  sort: number;
}

/** `trade/basic-trade.yaml`: basic trade per faction network (STU `BasicTrade`). */
export interface BasicTradeConfig {
  networks: number[];
  commodities: Array<{ commodityId: number; startValue: number }>;
}

export interface BuildingCosts {
  buildTime: number;
}

export interface ModuleCosts {
  credits: number;
  durastahl: number;
  tibannaGas: number;
  kyberKristalle: number;
  beskar: number;
  kristallinesSilizium: number;
}

export interface BuildingProduction {
  commodityId: number;
  amount: number;
}

export interface BuildingBonuses {
  energy: number;
  population: number;
  storage: number;
}

export interface BuildingFieldAlternative {
  fieldtype: number;
  alternateBuildingId: number;
  researchId: number | null;
}

export interface BuildingFunctionDef {
  id: number;
  key: string;
  name: string;
}

export interface BuildingDef {
  id: number;
  name: string;
  rawName?: string;
  source?: 'stu' | 'swu';
  sourceId?: number;
  category: string;
  /** Zahlen (alte STU-Feldtypen) und/oder SWU-Feldkategorie-Strings (z.B. "standard", "orbit"). */
  allowedFieldTypes: Array<number | string>;
  isUnique: boolean;
  /** Nur auf Planeten mit Atmosphaere baubar (Wohn-/Farmgebaeude); Planeten mit atmosphere "Keine" lehnen sie ab. */
  requiresAtmosphere?: boolean;
  visible?: boolean;
  researchId?: number | null;
  researchRequired?: string | null;
  researchPoints?: number;
  costs: BuildingCosts;
  resourceCosts?: Array<{ commodityId: number; amount: number }>;
  production: BuildingProduction[];
  bonuses: BuildingBonuses;
  fieldAlternatives?: BuildingFieldAlternative[];
  lager?: number;
  epsCost?: number;
  eps?: number;
  epsProc?: number;
  bevPro?: number;
  bevUse?: number;
  integrity?: number;
  /**
   * Start-Produktionsboost: the building consumes boosted chain goods without
   * producing one (e.g. Gen-Farm and its Chemikalien) and its consumption of
   * those goods scales with the boost, so supply chains stay balanced.
   */
  productionBoostConsumer?: boolean;
  /** STU global/user-wide building limit (raw blimit). */
  blimit?: number;
  /** STU per-colony building limit (raw bclimit). */
  bclimit?: number;
  globalLimit?: number;
  colonyLimit?: number;
  isActivateable?: boolean;
  bmCol?: number;
  functions?: number[];
}

export interface CombatFormulas {
  damage: {
    base_multiplier: number;
    level_scaling: number;
    variance_min: number;
    variance_max: number;
    crit_chance: number;
    crit_multiplier: number;
  };
  shields: {
    efficiency: number;
    recharge_rate: number;
    bleedthrough: number;
  };
  hit_chance: {
    base: number;
    speed_modifier: number;
    min: number;
    max: number;
  };
  ship_class_modifiers: Record<
    string,
    { damage: number; speed: number; hull: number; evasion: number }
  >;
  combat_flow: {
    initiative: { speed_weight: number; sensor_weight: number };
  };
  ion_effects: {
    disable_chance: number;
    disable_duration: number;
    systems_priority: string[];
  };
}

export interface ModuleDef {
  name: string;
  description: string;
  category: string;
  maxLevel: number;
  public: Record<string, unknown>;
  secret: Record<string, unknown>;
  costs: ModuleCosts;
  research: { name: string; level: number } | null;
}

export interface TechDependency {
  type: 'REQUIRE' | 'REQUIRE_SOME' | 'EXCLUDE';
  techIds: number[];
}

export interface ResearchUnlocks {
  buildings?: Array<
    number | { id: number; name?: string; rawName?: string; visible?: boolean }
  >;
  shipClasses?: number[];
  modules?: string[];
  colonyTypes?: number[];
}

/** Optional ship granted on research completion; absent means no reward. */
export interface ResearchShipRewardDef {
  faction: Faction;
  techId: number;
  shipClassKey: string;
  moduleSelections: Array<{ slotId: string; commodityId: number }>;
}

export interface TechColonyLimit {
  type: 'planet' | 'moon' | 'asteroid';
  amount: number;
}

export interface TechDef {
  id: number;
  key?: string;
  source?: 'stu' | 'swu';
  sourceId?: number;
  rawName?: string;
  name: string;
  description?: string;
  category?: string;
  tier?: number;
  sort?: number;
  duration?: number;
  effort?: number;
  commodityId?: number;
  mappedCommodityId?: number | null;
  researchMode?: 'commodity' | 'points';
  faction: Faction | 'SHARED';
  hidden?: boolean;
  adminOnly?: boolean;
  excludeFromNormalProgression?: boolean;
  dependencies: TechDependency[];
  /** One increase, or a list when a technology raises several limits (e.g. +1 planet and +1 moon). */
  colonyLimit?: TechColonyLimit | TechColonyLimit[];
  unlocks?: ResearchUnlocks;
  shipReward?: ResearchShipRewardDef;
  awardKey?: string;
  neededAwardKey?: string;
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
  /** Nur bei manchen SWU-Regeln: automatische Ruecktransformation, wenn die Bedingung (noch) zutrifft. */
  condition?: { operator: '<' | '>'; value: number };
  /** Anzahl Ticks, nach der die Regel bei erfuellter condition automatisch angewendet wird. */
  autoAfterTicks?: number;
}

export interface FieldBuildCategoryDef {
  id: string;
  semantics?: string;
  todo?: string;
  tiles: string[];
}

export interface FieldCategoryRuleDef {
  fieldCategory: string | string[];
  mode: string;
  buildings: string;
  researchId: string | number | null;
}

export interface FieldCategoriesSummary {
  /** terrainTileId -> Liste der Kategorien, denen dieses Tile angehoert. */
  tiles: Record<string, string[]>;
  /** Kategorien, deren Regel "buildings: any" ist (jedes Gebaeude erlaubt, gegated nur ueber seine eigene researchId). */
  anyCategories: string[];
}

export interface BuildingUpgradeDef {
  id: number;
  fromBuildingId: number;
  toBuildingId: number;
  researchId: number | null;
  description: string;
  energyCost: number;
  costs: Array<{ commodityId: number; amount: number }>;
  /** STU führt Downgrades als normale Upgrade-Zeilen (ohne Warenkosten). */
  downgrade?: boolean;
}

export interface FieldBuildRuleDef {
  id: number;
  type: number;
  buildingsId: number;
  researchId: number | null;
  visible?: boolean;
}

export interface ColonyClassDepositDef {
  commodityId: number;
  minAmount: number;
  maxAmount: number;
}

/** Rohstoff-Betrag/Tick fuer einen SWU-Biom-Buchstaben (siehe swu-letter-resources.yaml). */
export interface SwuLetterResourceEntry {
  commodityId: number;
  planet: number;
  moon: number;
}

export interface ColonyClassDef {
  classId: number;
  name: string;
  type: number;
  baseProduction: Array<{ commodityId: number; amount: number }>;
  deposits?: ColonyClassDepositDef[];
  bevGrowthRate: number;
  /** STU field types a colony may be founded on; absent for asteroid classes. */
  colonizeableFields?: number[];
  colonizeableFieldsSource?: 'stu' | 'swu-derived';
}

export interface FabricationCostDef {
  commodityId: number;
  amount: number;
}

export type ShipyardGroup =
  | 'CORE_SYSTEMS'
  | 'OFFENSE_SYSTEMS'
  | 'DEFENSE_SYSTEMS';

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

const SHIPYARD_TYPE_TO_GROUP: Record<ShipyardType, ShipyardGroup> = {
  HULL: 'DEFENSE_SYSTEMS',
  COMPUTER: 'CORE_SYSTEMS',
  SUBLIGHT_DRIVE: 'CORE_SYSTEMS',
  SENSORS: 'CORE_SYSTEMS',
  HYPERDRIVE: 'CORE_SYSTEMS',
  REACTOR: 'CORE_SYSTEMS',
  EPS: 'CORE_SYSTEMS',
  SPECIAL: 'CORE_SYSTEMS',
  SHIELDS: 'DEFENSE_SYSTEMS',
  ENERGY_WEAPON: 'OFFENSE_SYSTEMS',
  TORPEDO_BANK: 'OFFENSE_SYSTEMS',
};

export interface ShipyardModuleStatsDef {
  outputCommodityId: number;
  stuModuleId: number;
  stuName: string;
  level: number;
  upgradeFactor: number;
  downgradeFactor: number;
  crew: number;
  type: number;
  energyCost: number;
  defaultFactor: number;
  factionId: number | null;
  systemType: number | null;
}

export interface ShipyardRumpStatsDef {
  stuRumpId: number;
  stuName: string;
  moduleLevel: number;
  baseCrew: number;
  maxCrew: number;
  baseEps: number;
  baseReactor: number;
  baseHull: number;
  baseShield: number;
  baseDamage: number;
  baseSensorRange: number;
  baseEvadeChance: number;
  baseHitChance: number;
  baseWarpdrive: number;
  specialSlots: number;
  /** EPS the colony pays to build or retrofit this hull (STU `eps_cost`). */
  epsCost?: number;
  /** Damage factor of the ship class (category times base multiplier); set for the designer. */
  damageFactor?: number;
  /** Module level of the standard fit (the size of the class); set for the designer. */
  standardLevel?: number;
}

export interface ShipyardRumpCrewDef {
  stuRumpId: number;
  baseCrew: number;
  maxCrew: number;
}

/** STU `stu_rumps_cat_role_crew`: seats per position, CREWMAN unlimited and not listed. */
export type RumpCrewPositions = Partial<
  Record<'CAPTAIN' | 'COMMAND' | 'SECURITY' | 'SCIENCE' | 'TECHNICAL' | 'NAVIGATION', number>
>;

export interface ShipyardRumpModuleRuleDef {
  level: number;
  mandatory: number;
  min: number;
  max: number;
}

export interface ShipyardRumpModuleRulesDef {
  stuRumpId: number;
  moduleRules: Partial<Record<ShipyardType, ShipyardRumpModuleRuleDef>>;
}

export interface FabricationItemDef {
  itemKey: string;
  queueType: 'MODULE' | 'TORPEDO';
  displayName: string;
  outputCommodityId: number;
  outputAmount: number;
  moduleType?: string;
  moduleCategory?: string;
  fabricationCategory?: string;
  shipyardGroup?: ShipyardGroup;
  shipyardType?: ShipyardType;
  /** Restricts the module to these ship classes (SPECIAL modules on corvettes need an entry). */
  allowedShipClassKeys?: string[];
  shipyardModuleStats?: ShipyardModuleStatsDef;
  moduleLevel?: number;
  moduleClass?: number;
  moduleTier?: number;
  researchId?: number | null;
  researchRequired?: string | null;
  faction?: Faction;
  buildingFunctionIds: number[];
  /** EPS per produced unit (STU `ecost` / torpedo energy cost). */
  energyCost?: number;
  /** Free workers consumed per produced unit (the colony's unemployed move into the product). */
  populationCost?: number;
  /** Legacy timed-queue field; no longer evaluated. */
  durationSeconds: number;
  source?: string;
  costSource?: string;
  durationSource?: string;
  stuModuleId?: number;
  stuSourceCommodityId?: number;
  stuSourceTechId?: number | null;
  stuRawName?: string;
  costs: FabricationCostDef[];
}

export interface ShipClassLayoutSlotDef {
  slotId: string;
  moduleCategory: ShipyardType;
  label: string;
  anchorX: number;
  anchorY: number;
  calloutSide: 'left' | 'right' | 'top' | 'bottom';
  order: number;
  required?: boolean;
}

export interface ShipClassSlotRuleDef {
  category: string;
  allowedBuildingFunctionIds: number[];
  moduleSlots: Record<ShipyardType, number>;
  layoutKey: string;
  imageKey: string;
  slots: ShipClassLayoutSlotDef[];
}

export interface HangarShipDef {
  shipClassKey: string;
  crewRequired: number;
  hangarCommodityId: number;
  /** Only obtainable by salvage (e.g. crashed wrecks), never buildable at an airfield. */
  salvageOnly?: boolean;
  displayName: string;
  airfieldFunctionId: number;
  startEnergyCost: number;
  /** Goods consumed when the hull leaves the hangar (besides energy). */
  startCosts?: Array<{ commodityId: number; amount: number }>;
  buildEnergyCost: number;
  buildCosts: Array<{ commodityId: number; amount: number }>;
  defaultModuleCommodityIds: number[];
  defaultTorpedoCommodityId: number | null;
  defaultTorpedoAmount: number;
}

export interface ShipyardRumpSpecialDef {
  stuRumpId: number;
  fullyLoadedStart: boolean;
}

export interface ShipClassYamlDef {
  key: string;
  name: string;
  category: string;
  role: string;
  /** HULL | MODULE | DROID | WRECK, see ship-class-rules.ts. Stations carry none. */
  buildMode?: string;
  /** Size 0..6, see ship-class-rules.ts. Stations carry none. */
  sizeClass?: number;
  /** TODO flag: not offered and not buildable in the yard menu until the flag is taken out of ship-classes.yaml. */
  hiddenInYard?: boolean;
  factionKey?: string | null;
  allowedBuildingFunctionIds?: number[];
  /**
   * Hangar hull that is built from the airfield as before, but designed like a fighter once the
   * fighter shipyard (spaceport) exists: free level-1 modules, 1 crew.
   */
  fighterYardDesign?: boolean;
  unlockTechId: number | null;
  /** Build duration in seconds (despite the name). */
  buildTimeTicks: number;
  cargoCapacity: number;
  crewMin: number;
  crewMax: number;
  /** Keep crewMin/crewMax from the class instead of the STU rump (e.g. droid fighters). */
  crewFromClass?: boolean;
  /** Crew of the standard modules, already part of crewMin: only modules above it add crew. */
  baseModuleCrew?: number;
  hullBase: number;
  shieldBase: number;
  epsBase: number;
  batteryBase: number;
  reactorBase: number;
  warpdriveBase: number;
  evadeBase: number;
  hitChanceBase: number;
  sensorRangeBase: number;
  torpedoStorageBase: number;
  flightEnergyCost: number;
  shuttleSlots?: number;
  starterAllowed: boolean;
  /** Passenger ferries may carry colony population as cargo (see settlers.ts). */
  canTransportPopulation?: boolean;
  isNpc: boolean;
  isColonizer?: boolean;
  colonizerTier?: number | null;
  colonizationBuildingId?: number | null;
  stuRumpId?: number;
  prestige: number;
  buildCosts?: FabricationCostDef[];
  station?: {
    location: 'EVERYWHERE' | 'OVER_SYSTEM' | 'INSIDE_SYSTEM' | 'OUTSIDE_SYSTEM';
    buildLimit: number | null;
    requiredWorkbees: number;
    dockCapacity: number;
  };
}

export interface SocialEffectsDef {
  lifeStandardCommodityId: number;
  fallback: {
    primaryEffectCommodityId: number;
    secondaryEffectCommodityId: number;
  };
  factions: Record<
    string,
    { primaryEffectCommodityId: number; secondaryEffectCommodityId: number }
  >;
  /** Elend und Hoffnung: local misery of a colony. */
  misery?: {
    /** false: misery is calculated and shown, but does not lower the crew yet. */
    affectsCrew?: boolean;
    /** ceil(workers of these buildings / workersPerPoint). */
    workersPerPoint?: number;
    workerBuildingIds?: number[];
    /** Fixed extra points per active building (e.g. Genetik upgrade). */
    extraPoints?: Record<number, number>;
    /** ceil(housing of each of these buildings / housingPerPoint). */
    housingPerPoint?: number;
    housingBuildingIds?: number[];
  };
}

export type TorpedoDamageType =
  | 'PROTON'
  | 'QUANTUM'
  | 'HEAVY_QUANTUM'
  | 'PLASMA'
  | 'HEAVY_PLASMA';

export interface WeaponShieldModifierDef {
  weaponFamily: string;
  shieldFamily: string;
  modifier: number; // percent, 100 = neutral
}

export interface TorpedoTypeDef {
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
  damageType?: TorpedoDamageType;
  energyCost: number;
  productionAmount: number;
  researchId: number | null;
  compatibleShipCategories?: string[];
}

/** Areas whose content comes from the database instead of YAML (ADR-0010), added area by area. */
export const DB_DOMAINS = [] as const;
export type GameDataDomain = (typeof DB_DOMAINS)[number];
/** Reads one area completely from the database; the returned function swaps it in. */
type DbLoader = (manager: EntityManager) => Promise<() => void>;

@Injectable()
export class GameDataService implements OnModuleInit {
  private readonly logger = new Logger(GameDataService.name);
  private readonly dbLoaders = new Map<GameDataDomain, DbLoader>();

  // Optional: unit specs build the service without a database; DB_DOMAINS areas then fail to load.
  constructor(@Optional() private readonly dataSource?: DataSource) {}
  private dataPath: string;

  private commodities: Map<number, Commodity> = new Map();
  private buildings: Map<number, BuildingDef> = new Map();
  private buildingFunctions: Map<number, BuildingFunctionDef> = new Map();
  private buildingFunctionMap: Map<number, number[]> = new Map();
  private combatFormulas: CombatFormulas;
  private modules: Map<string, ModuleDef[]> = new Map();
  private techTree: TechDef[] = [];
  private colonyClasses: Map<number, ColonyClassDef> = new Map();
  private swuLetterResources: Map<string, SwuLetterResourceEntry[]> = new Map();
  private fieldBuildRules: FieldBuildRuleDef[] = [];
  private buildingUpgrades: Map<number, BuildingUpgradeDef> = new Map();
  private buildingUpgradesBySource: Map<number, BuildingUpgradeDef[]> =
    new Map();
  private terraforming: Map<string, TerraformingDef> = new Map();
  private terraformingBySourceField: Map<string, TerraformingDef[]> = new Map();
  private fieldTileCategories: Map<string, string[]> = new Map();
  private fieldCategoryRules: Map<string, FieldCategoryRuleDef> = new Map();
  private fabricationItems: Map<string, FabricationItemDef> = new Map();
  private shipClassSlotRules: Map<string, ShipClassSlotRuleDef> = new Map();
  private socialEffects: SocialEffectsDef | null = null;
  private torpedoTypes: Map<number, TorpedoTypeDef> = new Map();
  private torpedoTypesByCommodity: Map<number, TorpedoTypeDef> = new Map();
  private hangarShipDefsByClassKey: Map<string, HangarShipDef> = new Map();
  private hangarShipDefsByCommodity: Map<number, HangarShipDef> = new Map();
  private shipClassDefs: ShipClassYamlDef[] = [];
  private basicTrade: BasicTradeConfig = { networks: [], commodities: [] };
  private moduleStatsByOutputCommodity: Map<number, ShipyardModuleStatsDef> =
    new Map();
  private rumpStatsByStuRumpId: Map<number, ShipyardRumpStatsDef> = new Map();
  private rumpCrewByStuRumpId: Map<number, ShipyardRumpCrewDef> = new Map();
  private rumpCrewPositionsByStuRumpId: Map<number, RumpCrewPositions> = new Map();
  private rumpSpecialsByStuRumpId: Map<number, ShipyardRumpSpecialDef> =
    new Map();
  private rumpModuleRulesByStuRumpId: Map<number, ShipyardRumpModuleRulesDef> =
    new Map();
  private weaponShieldModifiers: WeaponShieldModifierDef[] = [];

  onModuleInit(): Promise<void> {
    this.dataPath =
      process.env.GAME_DATA_PATH ||
      path.resolve(process.cwd(), '../../game-data/data');
    if (!fs.existsSync(this.dataPath)) {
      this.dataPath = path.resolve(process.cwd(), '../game-data/data');
    }
    if (!fs.existsSync(this.dataPath)) {
      this.dataPath = path.resolve(process.cwd(), 'game-data/data');
    }
    this.logger.log(`Loading game data from: ${this.dataPath}`);
    this.loadCommodities();
    this.loadBuildings();
    this.loadFieldBuildRules();
    this.loadFieldBuildCategories();
    this.loadBuildingFunctions();
    this.loadBuildingUpgrades();
    this.loadTerraforming();
    this.loadCombatFormulas();
    this.loadModules();
    this.loadShipyardModuleStats();
    this.loadShipyardRumpStats();
    this.loadShipyardRumpCrew();
    this.loadRumpCrewPositions();
    this.loadShipyardRumpSpecials();
    this.loadShipyardRumpModuleRules();
    this.loadFabricationItems();

    this.loadShipClassSlotRules();
    this.loadSocialEffects();
    this.loadTorpedoTypes();
    this.loadShipClasses();
    this.loadHangarShipDefs();
    this.loadTechTree();
    this.loadColonyClasses();
    this.loadSwuLetterResources();
    this.loadWeaponShieldModifiers();
    this.loadBasicTrade();
    // YAML loads synchronously above, so callers that do not await still see those areas.
    return this.loadDbDomains();
  }

  /**
   * After an admin change has committed: loads the area anew and swaps it in.
   * On failure the previous data stays active and the error is logged.
   */
  async reload(domain: GameDataDomain): Promise<boolean> {
    try {
      await this.loadFromDb(domain);
      return true;
    } catch (error) {
      this.logger.error(
        `Neuladen der Spieldaten "${domain}" fehlgeschlagen, alter Stand bleibt aktiv`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  private async loadDbDomains(): Promise<void> {
    for (const domain of DB_DOMAINS) await this.loadFromDb(domain);
  }

  private async loadFromDb(domain: GameDataDomain): Promise<void> {
    if (!this.dataSource) {
      throw new Error(`Spieldaten "${domain}" brauchen eine Datenbankverbindung`);
    }
    const load = this.dbLoaders.get(domain);
    if (!load) throw new Error(`Spieldaten "${domain}" haben keinen Datenbank-Lader`);
    const swapIn = await load(this.dataSource.manager);
    swapIn();
  }

  private loadBasicTrade() {
    const data = this.loadYaml<Partial<BasicTradeConfig>>(
      'trade/basic-trade.yaml',
    );
    this.basicTrade = {
      networks: data?.networks ?? [],
      commodities: data?.commodities ?? [],
    };
  }

  /** Basic trade networks and commodities with their start rates. */
  getBasicTradeConfig(): BasicTradeConfig {
    return this.basicTrade;
  }

  private loadYaml<T>(relativePath: string): T | null {
    const fullPath = path.join(this.dataPath, relativePath);
    if (!fs.existsSync(fullPath)) {
      this.logger.warn(`Game data file not found: ${fullPath}`);
      return null;
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    return yaml.load(content) as T;
  }

  private loadCommodities() {
    const data = this.loadYaml<{
      commodities: Array<{
        id: number;
        name: string;
        rawName?: string;
        visible?: boolean;
        type?: number;
        bound?: boolean;
        npcCommodity?: boolean;
        sort?: number;
      }>;
    }>('commodities/stu-commodity-map.yaml');
    if (data?.commodities?.length) {
      for (const c of data.commodities) {
        const type = c.type ?? 1;
        const visible = c.visible !== false;
        const npcCommodity = c.npcCommodity === true;
        const isBeamable = type === 1 && visible;
        this.commodities.set(c.id, {
          id: c.id,
          name: c.name,
          nameShort: c.name.slice(0, 3).toUpperCase(),
          description: c.name,
          density: 1,
          type,
          visible,
          npcCommodity,
          bound: c.bound === true,
          isBeamable,
          isTradeable: isBeamable && !npcCommodity,
          isTradeOnly: !isBeamable,
          isSaveable: type === 1,
          isEffect: type !== 1,
          isDeposit: c.id >= 1500 && c.id < 1700,
          isShuttle: c.id >= 21600 && c.id < 21700,
          isWorkbee: c.id >= 21650 && c.id < 21660,
          sort: c.sort ?? c.id,
        });
      }
      this.logger.log(`Loaded ${this.commodities.size} commodities`);
    }
  }

  private loadBuildings() {
    const data = this.loadYaml<{ buildings: BuildingDef[] }>(
      'buildings/stu-buildings.yaml',
    );
    if (data?.buildings?.length) {
      for (const b of data.buildings) {
        b.globalLimit = b.blimit ?? 0;
        b.colonyLimit = b.bclimit ?? (b.isUnique ? 1 : 0);
        b.production = this.normalizeBuildingProduction(b);
        this.buildings.set(b.id, b);
      }
      this.logger.log(`Loaded ${this.buildings.size} buildings`);
    }
  }

  private normalizeBuildingProduction(building: BuildingDef) {
    const production = building.production ?? [];
    const producesResearchPoints = production.some(
      (entry) => entry.commodityId >= 1701 && entry.commodityId <= 1722,
    );
    if (!producesResearchPoints) return production;

    return production.filter(
      (entry) => !(entry.commodityId === 1700 && entry.amount < 0),
    );
  }

  private loadFieldBuildRules() {
    const data = this.loadYaml<{ fieldBuildRules: FieldBuildRuleDef[] }>(
      'buildings/stu-field-build.yaml',
    );
    this.fieldBuildRules = data?.fieldBuildRules ?? [];
    if (this.fieldBuildRules.length > 0) {
      this.logger.log(
        `Loaded ${this.fieldBuildRules.length} field build rules`,
      );
    }
  }

  /**
   * Laedt die SWU-Feldkategorien (bergbau/orbit/standard/...) und deren
   * Bauregeln - Ergaenzung zum alten, flachen stu-field-build.yaml. Ein Tile
   * kann mehreren Kategorien angehoeren (additiv, siehe Datei-Kommentar).
   */
  private loadFieldBuildCategories() {
    const data = this.loadYaml<{
      fieldBuildCategories: FieldBuildCategoryDef[];
      fieldBuildRules: FieldCategoryRuleDef[];
    }>('buildings/swu-field-build-categories.yaml');
    if (!data) return;

    for (const category of data.fieldBuildCategories ?? []) {
      for (const tile of category.tiles ?? []) {
        const list = this.fieldTileCategories.get(tile) ?? [];
        list.push(category.id);
        this.fieldTileCategories.set(tile, list);
      }
    }
    for (const rule of data.fieldBuildRules ?? []) {
      const categories = Array.isArray(rule.fieldCategory)
        ? rule.fieldCategory
        : [rule.fieldCategory];
      for (const category of categories) {
        this.fieldCategoryRules.set(category, rule);
      }
    }
    if (this.fieldTileCategories.size > 0) {
      this.logger.log(
        `Loaded ${this.fieldTileCategories.size} field build category tile mappings`,
      );
    }
  }

  private loadBuildingFunctions() {
    const data = this.loadYaml<{
      functionDefs: BuildingFunctionDef[];
      buildingFunctions: Array<{ buildingId: number; functions: number[] }>;
    }>('buildings/stu-building-functions.yaml');
    if (!data) return;

    for (const def of data.functionDefs ?? []) {
      this.buildingFunctions.set(def.id, def);
    }
    for (const mapping of data.buildingFunctions ?? []) {
      const functions = [...new Set(mapping.functions)].sort((a, b) => a - b);
      this.buildingFunctionMap.set(mapping.buildingId, functions);
      const building = this.buildings.get(mapping.buildingId);
      if (building) {
        building.functions = functions;
      }
    }
    this.logger.log(
      `Loaded ${this.buildingFunctions.size} building functions for ${this.buildingFunctionMap.size} buildings`,
    );
  }

  private loadBuildingUpgrades() {
    const data = this.loadYaml<{ upgrades: BuildingUpgradeDef[] }>(
      'buildings/stu-building-upgrades.yaml',
    );
    for (const upgrade of data?.upgrades ?? []) {
      this.buildingUpgrades.set(upgrade.id, upgrade);
      const list =
        this.buildingUpgradesBySource.get(upgrade.fromBuildingId) ?? [];
      list.push(upgrade);
      this.buildingUpgradesBySource.set(upgrade.fromBuildingId, list);
    }
    if (this.buildingUpgrades.size > 0) {
      this.logger.log(`Loaded ${this.buildingUpgrades.size} building upgrades`);
    }
  }

  private loadTerraforming() {
    const data = this.loadYaml<{ terraforming: TerraformingDef[] }>(
      'terraforming/stu-terraforming.yaml',
    );
    for (const raw of data?.terraforming ?? []) {
      // id/fromFieldType/toFieldType kommen aus YAML teils als number (alte STU-
      // Eintraege, z.B. 111) und teils als string (SWU-Codes, z.B. "E432") -
      // hier einheitlich auf string normalisieren, damit ein Lookup-Typ reicht.
      const option: TerraformingDef = {
        ...raw,
        id: String(raw.id),
        fromFieldType: String(raw.fromFieldType),
        toFieldType: String(raw.toFieldType),
      };
      this.terraforming.set(option.id, option);
      const list =
        this.terraformingBySourceField.get(option.fromFieldType) ?? [];
      list.push(option);
      this.terraformingBySourceField.set(option.fromFieldType, list);
    }
    if (this.terraforming.size > 0) {
      this.logger.log(`Loaded ${this.terraforming.size} terraforming options`);
    }
  }

  private loadCombatFormulas() {
    const data = this.loadYaml<{ combat: CombatFormulas }>(
      'combat/formulas.yaml',
    );
    if (data?.combat) {
      this.combatFormulas = data.combat;
      this.logger.log('Loaded combat formulas');
    }
  }

  private loadModules() {
    const moduleFiles = [
      'weapons',
      'shields',
      'engines',
      'hull',
      'sensors',
      'computer',
      'cargo',
      'life-support',
      'tractor-beam',
      'hyperdrive',
      'special',
    ];
    for (const file of moduleFiles) {
      const data = this.loadYaml<{ modules: ModuleDef[] }>(
        `modules/${file}.yaml`,
      );
      if (data?.modules) {
        this.modules.set(file, data.modules);
      }
    }
    const total = Array.from(this.modules.values()).reduce(
      (sum, m) => sum + m.length,
      0,
    );
    this.logger.log(
      `Loaded ${total} ship modules across ${this.modules.size} categories`,
    );
  }

  private loadShipyardModuleStats() {
    const data = this.loadYaml<{ moduleStats: ShipyardModuleStatsDef[] }>(
      'fabrication/stu-module-stats.yaml',
    );
    for (const stats of data?.moduleStats ?? []) {
      this.moduleStatsByOutputCommodity.set(stats.outputCommodityId, stats);
    }
    if (this.moduleStatsByOutputCommodity.size > 0) {
      this.logger.log(
        `Loaded ${this.moduleStatsByOutputCommodity.size} shipyard module stat rows`,
      );
    }
  }

  private loadShipyardRumpStats() {
    const data = this.loadYaml<{ rumpStats: ShipyardRumpStatsDef[] }>(
      'ship-building/stu-rump-stats.yaml',
    );
    for (const stats of data?.rumpStats ?? []) {
      this.rumpStatsByStuRumpId.set(stats.stuRumpId, stats);
    }
    if (this.rumpStatsByStuRumpId.size > 0) {
      this.logger.log(
        `Loaded ${this.rumpStatsByStuRumpId.size} shipyard rump stat rows`,
      );
    }
  }

  private loadShipyardRumpCrew() {
    const data = this.loadYaml<{ rumpCrew: ShipyardRumpCrewDef[] }>(
      'ship-building/stu-rump-crew.yaml',
    );
    for (const crew of data?.rumpCrew ?? []) {
      this.rumpCrewByStuRumpId.set(crew.stuRumpId, crew);
    }
    if (this.rumpCrewByStuRumpId.size > 0) {
      this.logger.log(
        `Loaded ${this.rumpCrewByStuRumpId.size} shipyard rump crew rows`,
      );
    }
  }

  private loadRumpCrewPositions() {
    const data = this.loadYaml<{
      rumpCrewPositions: Array<{ stuRumpId: number; positions: RumpCrewPositions }>;
    }>('ship-building/stu-rump-crew-positions.yaml');
    for (const row of data?.rumpCrewPositions ?? []) {
      this.rumpCrewPositionsByStuRumpId.set(row.stuRumpId, row.positions ?? {});
    }
  }

  private loadShipyardRumpSpecials() {
    const data = this.loadYaml<{
      rumpSpecials: ShipyardRumpSpecialDef[];
    }>('ship-building/stu-rump-specials.yaml');
    for (const special of data?.rumpSpecials ?? []) {
      this.rumpSpecialsByStuRumpId.set(special.stuRumpId, special);
    }
  }

  private loadShipyardRumpModuleRules() {
    const data = this.loadYaml<{
      rumpModuleRules: ShipyardRumpModuleRulesDef[];
    }>('ship-building/stu-rump-module-rules.yaml');
    for (const rules of data?.rumpModuleRules ?? []) {
      this.rumpModuleRulesByStuRumpId.set(rules.stuRumpId, rules);
    }
    if (this.rumpModuleRulesByStuRumpId.size > 0) {
      this.logger.log(
        `Loaded ${this.rumpModuleRulesByStuRumpId.size} shipyard rump module rule rows`,
      );
    }
  }

  private loadFabricationItems() {
    const data = this.loadYaml<{ fabricationItems: FabricationItemDef[] }>(
      'fabrication/stu-fabrication.yaml',
    );
    for (const rawItem of data?.fabricationItems ?? []) {
      const item = this.applyShipyardClassification(rawItem);
      this.fabricationItems.set(item.itemKey, item);
    }
    if (this.fabricationItems.size > 0) {
      this.logger.log(`Loaded ${this.fabricationItems.size} fabrication items`);
    }
  }

  private classifyShipyardType(
    item: Pick<
      FabricationItemDef,
      'displayName' | 'moduleType' | 'moduleCategory' | 'fabricationCategory'
    >,
  ): ShipyardType | null {
    const displayName = item.displayName ?? '';
    const moduleType = item.moduleType ?? '';
    const moduleCategory = item.moduleCategory ?? '';
    const fabricationCategory = item.fabricationCategory ?? moduleCategory;
    const haystack = `${displayName} ${moduleType}`;

    if (fabricationCategory === 'WEAPONS') {
      if (
        haystack.includes('Torpedorampe') ||
        haystack.includes('Torpedo-Werfer') ||
        haystack.includes('Protonenraketen-System')
      ) {
        return 'TORPEDO_BANK';
      }
      return 'ENERGY_WEAPON';
    }

    if (fabricationCategory === 'SHIELDS') return 'SHIELDS';

    if (fabricationCategory === 'DRIVE') {
      if (moduleCategory === 'HYPERDRIVE') return 'HYPERDRIVE';
      if (moduleCategory === 'SUBLIGHT_ENGINE') return 'SUBLIGHT_DRIVE';
      if (haystack.includes('Hypermaterie-Reaktor')) return 'REACTOR';
      if (haystack.includes('Hyperantrieb')) return 'HYPERDRIVE';
      if (haystack.includes('Ionenantrieb')) return 'SUBLIGHT_DRIVE';
      return null;
    }

    if (moduleCategory === 'HULL' || haystack.includes('Panzerung')) {
      return 'HULL';
    }
    if (moduleCategory === 'SENSORS' || haystack.includes('Sensor')) {
      return 'SENSORS';
    }
    if (moduleCategory === 'COMPUTER' || haystack.includes('Astromechdroide')) {
      return 'COMPUTER';
    }
    if (haystack.includes('Energieverteiler')) return 'EPS';
    if (moduleCategory === 'SPECIAL') return 'SPECIAL';

    return null;
  }

  private applyShipyardClassification(
    item: FabricationItemDef,
  ): FabricationItemDef {
    const shipyardType = item.shipyardType ?? this.classifyShipyardType(item);
    const shipyardModuleStats = this.moduleStatsByOutputCommodity.get(
      item.outputCommodityId,
    );
    return {
      ...item,
      shipyardType: shipyardType ?? undefined,
      shipyardGroup:
        item.shipyardGroup ??
        (shipyardType ? SHIPYARD_TYPE_TO_GROUP[shipyardType] : undefined),
      shipyardModuleStats,
    };
  }

  private loadShipClassSlotRules() {
    const data = this.loadYaml<{
      shipClassSlotRules: ShipClassSlotRuleDef[];
    }>('ship-building/ship-class-slots.yaml');
    for (const rule of data?.shipClassSlotRules ?? []) {
      rule.moduleSlots ??= this.buildModuleSlotCounts(rule.slots ?? []);
      rule.slots = (rule.slots ?? []).map((slot, index) => ({
        ...slot,
        order: slot.order ?? index,
      }));
      rule.layoutKey ??= `${rule.category.toLowerCase()}-layout`;
      rule.imageKey ??= rule.layoutKey;
      this.shipClassSlotRules.set(rule.category, rule);
    }
    if (this.shipClassSlotRules.size > 0) {
      this.logger.log(
        `Loaded ${this.shipClassSlotRules.size} ship class slot rules`,
      );
    }
  }

  private buildModuleSlotCounts(
    slots: ShipClassLayoutSlotDef[],
  ): Record<ShipyardType, number> {
    return slots.reduce<Record<ShipyardType, number>>(
      (counts, slot) => {
        counts[slot.moduleCategory] = (counts[slot.moduleCategory] ?? 0) + 1;
        return counts;
      },
      {} as Record<ShipyardType, number>,
    );
  }

  private loadSocialEffects() {
    this.socialEffects = this.loadYaml<SocialEffectsDef>(
      'colony-social/stu-social-effects.yaml',
    );
    if (this.socialEffects) {
      this.logger.log('Loaded colony social effects');
    }
  }

  private loadTorpedoTypes() {
    const data = this.loadYaml<{ torpedoTypes: TorpedoTypeDef[] }>(
      'torpedoes/stu-torpedoes.yaml',
    );
    for (const torpedo of data?.torpedoTypes ?? []) {
      this.torpedoTypes.set(torpedo.id, torpedo);
      this.torpedoTypesByCommodity.set(torpedo.commodityId, torpedo);
    }
    if (this.torpedoTypes.size > 0) {
      this.logger.log(`Loaded ${this.torpedoTypes.size} torpedo types`);
    }
  }

  private loadHangarShipDefs() {
    const data = this.loadYaml<{ hangarShips: HangarShipDef[] }>(
      'ship-building/ship-class-hangar.yaml',
    );
    for (const def of data?.hangarShips ?? []) {
      const shipClass = this.getShipClassDefByKey(def.shipClassKey);
      const sourceCosts = shipClass?.buildCosts ?? [];
      def.buildCosts =
        def.buildCosts.length > 0
          ? def.buildCosts
          : sourceCosts.filter((cost) => cost.commodityId < 10_000);
      if (def.defaultModuleCommodityIds.length === 0) {
        def.defaultModuleCommodityIds = sourceCosts
          .filter((cost) => cost.commodityId >= 10_000)
          .flatMap((cost) =>
            Array.from({ length: cost.amount }, () => cost.commodityId),
          );
      }
      def.defaultTorpedoCommodityId ??= null;
      def.defaultTorpedoAmount ??= 0;
      this.hangarShipDefsByClassKey.set(def.shipClassKey, def);
      this.hangarShipDefsByCommodity.set(def.hangarCommodityId, def);
    }
    if (this.hangarShipDefsByClassKey.size > 0) {
      this.logger.log(
        `Loaded ${this.hangarShipDefsByClassKey.size} hangar ship definitions`,
      );
    }
    for (const commodity of this.commodities.values()) {
      commodity.isShuttle = this.isSmallCraftCommodity(commodity.id);
      commodity.isWorkbee = commodity.id >= 20061 && commodity.id <= 20065;
    }
  }

  private loadShipClasses() {
    const data = this.loadYaml<{ shipClasses: ShipClassYamlDef[] }>(
      'ship-building/ship-classes.yaml',
    );
    this.shipClassDefs = (data?.shipClasses ?? []).map((definition) => {
      // Design fighters always carry exactly their class crew (1), never the STU rump range.
      const isDesignFighter =
        definition.category === 'FIGHTER' &&
        ['PULSE', 'STANDARD', 'TORPEDO'].includes(definition.role);
      const crew = definition.crewFromClass || isDesignFighter
        ? undefined
        : this.getShipyardRumpCrew(definition.stuRumpId);
      const sized = crew
        ? { ...definition, crewMin: crew.baseCrew, crewMax: crew.maxCrew }
        : definition;
      return applyShipClassCrewRules(sized, isDesignFighter);
    });
    if (this.shipClassDefs.length > 0) {
      this.logger.log(
        `Loaded ${this.shipClassDefs.length} ship class definitions`,
      );
    }
  }

  private loadTechTree() {
    this.techTree = [];
    const files = ['research/rebels.yaml', 'research/imperials.yaml'];
    const validFactions = new Set<string>([
      Faction.REBEL_ALLIANCE,
      Faction.GALACTIC_EMPIRE,
      'SHARED',
    ]);
    for (const file of files) {
      const data = this.loadYaml<{ technologies: TechDef[] }>(file);
      for (const tech of data?.technologies ?? []) {
        if (!validFactions.has(tech.faction)) {
          throw new Error(
            `Technology ${tech.id} in ${file} has invalid or missing faction`,
          );
        }
        if (tech.shipReward !== undefined) {
          this.validateShipReward(tech, file);
        }
        this.techTree.push(tech);
      }
    }
    this.logger.log(`Loaded ${this.techTree.length} technologies`);
  }

  private validateShipReward(tech: TechDef, file: string) {
    const reward = tech.shipReward as Partial<ResearchShipRewardDef> | null;
    const fail = (reason: string): never => {
      throw new Error(
        `Technology ${tech.id} in ${file} has an incomplete ship reward: ${reason}`,
      );
    };
    if (!reward || typeof reward !== 'object') fail('reward must be an object');
    const { faction, techId, shipClassKey, moduleSelections } = reward!;
    if (
      faction !== Faction.REBEL_ALLIANCE &&
      faction !== Faction.GALACTIC_EMPIRE
    ) {
      fail('faction is missing or invalid');
    }
    if (faction !== tech.faction) fail('faction does not match technology');
    if (techId !== tech.id) fail('techId does not match technology');
    if (typeof shipClassKey !== 'string' || !shipClassKey) {
      fail('shipClassKey is missing');
    }
    const shipClass = this.getShipClassDefByKey(shipClassKey!);
    if (!shipClass) fail(`unknown shipClassKey ${shipClassKey}`);
    if (!Array.isArray(moduleSelections) || moduleSelections.length === 0) {
      fail('moduleSelections are missing');
    }
    const selected = new Set<string>();
    for (const selection of moduleSelections!) {
      if (
        typeof selection?.slotId !== 'string' ||
        !selection.slotId ||
        !Number.isInteger(selection.commodityId) ||
        selection.commodityId < 1
      ) {
        fail('moduleSelections contain an invalid entry');
      }
      if (selected.has(selection.slotId)) {
        fail(`duplicate slot ${selection.slotId}`);
      }
      selected.add(selection.slotId);
    }
    const rule = this.getShipClassSlotRuleForShipClass(shipClass!);
    if (rule) {
      const slotIds = new Set(rule.slots.map((slot) => slot.slotId));
      // Special and weapon slots may stay empty (e.g. a droid freighter without torpedoes).
      const optional = new Set(['SPECIAL', 'ENERGY_WEAPON', 'TORPEDO_BANK']);
      for (const slot of rule.slots) {
        if (optional.has(slot.moduleCategory)) continue;
        if (!selected.has(slot.slotId)) fail(`slot ${slot.slotId} has no module`);
      }
      for (const slotId of selected) {
        if (!slotIds.has(slotId)) fail(`unknown slot ${slotId}`);
      }
    }
  }

  private loadColonyClasses() {
    const data = this.loadYaml<{ colonyClasses: ColonyClassDef[] }>(
      'colony-classes/stu-colony-classes.yaml',
    );
    if (data?.colonyClasses?.length) {
      for (const cc of data.colonyClasses) {
        cc.bevGrowthRate ??= 100;
        cc.deposits ??= [];
        this.colonyClasses.set(cc.classId, cc);
      }
      this.logger.log(`Loaded ${this.colonyClasses.size} colony classes`);
    }
  }

  private loadSwuLetterResources() {
    const data = this.loadYaml<{
      letterResources: Array<{
        letter: string;
        resources: SwuLetterResourceEntry[];
      }>;
    }>('colony-classes/swu-letter-resources.yaml');
    if (data?.letterResources?.length) {
      for (const entry of data.letterResources) {
        this.swuLetterResources.set(
          entry.letter.toUpperCase(),
          entry.resources,
        );
      }
      this.logger.log(
        `Loaded SWU letter resource profiles for ${this.swuLetterResources.size} letters`,
      );
    }
  }

  private loadWeaponShieldModifiers() {
    const data = this.loadYaml<{ modifiers: WeaponShieldModifierDef[] }>(
      'combat/weapon-shield-modifiers.yaml',
    );
    this.weaponShieldModifiers = data?.modifiers ?? [];
    if (this.weaponShieldModifiers.length > 0) {
      this.logger.log(
        `Loaded ${this.weaponShieldModifiers.length} weapon-shield modifiers`,
      );
    }
  }

  getCommodity(id: number): Commodity | undefined {
    return this.commodities.get(id);
  }

  getAllCommodities(): Commodity[] {
    return Array.from(this.commodities.values());
  }

  getBuilding(id: number): BuildingDef | undefined {
    return this.buildings.get(id);
  }

  getAllBuildings(): BuildingDef[] {
    return Array.from(this.buildings.values());
  }

  getBuildingsForFieldTypes(fieldTypes: number[]): BuildingDef[] {
    const candidates = fieldTypes.filter((fieldType, index) => {
      return fieldType != null && fieldTypes.indexOf(fieldType) === index;
    });
    return Array.from(this.buildings.values()).filter(
      (b) =>
        b.visible !== false &&
        candidates.some((fieldType) => b.allowedFieldTypes.includes(fieldType)),
    );
  }

  getBuildingsForFieldType(fieldType: number): BuildingDef[] {
    return this.getBuildingsForFieldTypes([fieldType]);
  }

  getBuildingsByName(name: string): BuildingDef[] {
    return Array.from(this.buildings.values()).filter((b) => b.name === name);
  }

  getBuildingFunction(id: number): BuildingFunctionDef | undefined {
    return this.buildingFunctions.get(id);
  }

  getAllBuildingFunctions(): BuildingFunctionDef[] {
    return Array.from(this.buildingFunctions.values());
  }

  getTerraforming(id: string | number): TerraformingDef | undefined {
    return this.terraforming.get(String(id));
  }

  getAllTerraforming(): TerraformingDef[] {
    return Array.from(this.terraforming.values());
  }

  getTerraformingForFieldType(fieldType: string | number): TerraformingDef[] {
    return this.terraformingBySourceField.get(String(fieldType)) ?? [];
  }

  /** Kategorien (z.B. ["standard", "bergbau"]), denen dieses SWU-Tile angehoert. */
  getCategoriesForTerrainTile(terrainTileId: string): string[] {
    return this.fieldTileCategories.get(terrainTileId) ?? [];
  }

  /** true, wenn diese Kategorie "buildings: any" ist (jedes Gebaeude, gegated ueber seine eigene researchId). */
  isCategoryOpenToAnyBuilding(category: string): boolean {
    return this.fieldCategoryRules.get(category)?.buildings === 'any';
  }

  /** Fuer's Frontend: dieselbe tile->Kategorien-Zuordnung plus die "any"-Kategorien, um Baubarkeit clientseitig zu spiegeln. */
  getFieldCategoriesSummary(): FieldCategoriesSummary {
    const tiles: Record<string, string[]> = {};
    for (const [tile, categories] of this.fieldTileCategories) {
      tiles[tile] = categories;
    }
    const anyCategories = Array.from(this.fieldCategoryRules.entries())
      .filter(([, rule]) => rule.buildings === 'any')
      .map(([category]) => category);
    return { tiles, anyCategories };
  }

  getBuildingUpgrade(id: number): BuildingUpgradeDef | undefined {
    return this.buildingUpgrades.get(id);
  }

  getBuildingUpgradesForBuilding(buildingId: number): BuildingUpgradeDef[] {
    return this.buildingUpgradesBySource.get(buildingId) ?? [];
  }

  getFieldBuildRule(
    buildingId: number,
    fieldType: number,
  ): FieldBuildRuleDef | undefined {
    return this.fieldBuildRules.find(
      (rule) => rule.buildingsId === buildingId && rule.type === fieldType,
    );
  }

  getFieldBuildRuleForFieldTypes(
    buildingId: number,
    fieldTypes: number[],
  ): FieldBuildRuleDef | undefined {
    for (const fieldType of fieldTypes) {
      const rule = this.getFieldBuildRule(buildingId, fieldType);
      if (rule) return rule;
    }
    return undefined;
  }

  getBuildingFunctions(buildingId: number): number[] {
    return this.buildingFunctionMap.get(buildingId) ?? [];
  }

  buildingHasFunction(buildingId: number, functionId: number): boolean {
    return this.getBuildingFunctions(buildingId).includes(functionId);
  }

  getBuildingsByFunction(functionId: number): BuildingDef[] {
    return Array.from(this.buildings.values()).filter((building) =>
      this.buildingHasFunction(building.id, functionId),
    );
  }

  getCombatFormulas(): CombatFormulas {
    return this.combatFormulas;
  }

  getModulesByCategory(category: string): ModuleDef[] {
    return this.modules.get(category) || [];
  }

  getAllModules(): ModuleDef[] {
    return Array.from(this.modules.values()).flat();
  }

  getFabricationItem(itemKey: string): FabricationItemDef | undefined {
    return this.fabricationItems.get(itemKey);
  }

  getFabricationItemByOutputCommodity(
    commodityId: number,
  ): FabricationItemDef | undefined {
    return Array.from(this.fabricationItems.values()).find(
      (item) => item.outputCommodityId === commodityId,
    );
  }

  getAllFabricationItems(): FabricationItemDef[] {
    return Array.from(this.fabricationItems.values());
  }

  getShipClassSlotRule(category: string): ShipClassSlotRuleDef | undefined {
    return this.shipClassSlotRules.get(category);
  }

  getShipClassSlotRuleForShipClass(shipClass: {
    category: string;
    key?: string;
  }): ShipClassSlotRuleDef | undefined {
    const rule = this.getShipClassSlotRule(shipClass.category);
    if (!rule) return undefined;
    const definition = shipClass.key
      ? this.getShipClassDefByKey(shipClass.key)
      : undefined;
    const specialSlots = this.specialSlotsFor(definition);
    if (specialSlots == null) return rule;

    const templates = rule.slots.filter((slot) => slot.moduleCategory === 'SPECIAL');
    const special = Array.from({ length: specialSlots }, (_, index) => {
      const template = templates[Math.min(index, templates.length - 1)];
      if (!template) return undefined;
      if (index < templates.length) return template;
      // The category template only draws two special slots: further ones reuse the last position.
      return {
        ...template,
        slotId: `${template.slotId.replace(/-\d+$/, '')}-extra-${index + 1}`,
        label: `Spezial ${index + 1}`,
      };
    }).filter((slot): slot is NonNullable<typeof slot> => slot !== undefined);
    const slots = [
      ...rule.slots.filter((slot) => slot.moduleCategory !== 'SPECIAL'),
      ...special,
    ].map((slot, index) => ({ ...slot, order: index }));

    return {
      ...rule,
      moduleSlots: {
        ...rule.moduleSlots,
        SPECIAL: specialSlots,
      },
      slots,
    };
  }

  /** Special slots follow the size (ship-class-rules.ts); classes without a size fall back to the STU rump. */
  private specialSlotsFor(definition?: ShipClassYamlDef): number | undefined {
    if (!definition) return undefined;
    if (definition.sizeClass != null) {
      return specialSlotCount(definition.sizeClass, definition.role);
    }
    return this.getShipyardRumpStats(definition.stuRumpId)?.specialSlots;
  }

  getShipyardRumpModuleRules(
    stuRumpId?: number | null,
  ): ShipyardRumpModuleRulesDef | undefined {
    return stuRumpId == null
      ? undefined
      : this.rumpModuleRulesByStuRumpId.get(stuRumpId);
  }

  isShipyardModuleAllowedForShipClass(
    item: FabricationItemDef,
    shipClass: { key?: string; category: string },
  ): boolean {
    if (!item.shipyardType) return false;
    const definition = shipClass.key
      ? this.getShipClassDefByKey(shipClass.key)
      : undefined;
    // The role fixes the weapon profile: only its blasters and launchers can be fitted.
    if (definition && !weaponAllowedForRole(definition.role, item.moduleType)) return false;
    // Multi ships take only the ship hangar and the colonization sphere as special modules (nothing else for now).
    if (definition?.role === MULTI_ROLE && item.shipyardType === 'SPECIAL' && !isMultiSpecialModule(item.moduleType)) {
      return false;
    }
    // The ship hangar fits corvettes and larger (corvettes and frigates one, destroyers and cruisers several).
    if (item.moduleType && HANGAR_MODULE_NAMES.has(item.moduleType.toLowerCase())) {
      return maxHangarModules(definition?.sizeClass, definition?.role ?? '') > 0 && (this.specialSlotsFor(definition) ?? 0) > 0;
    }
    // The colonization sphere fits only multi ships (role MULTI), in one of their special slots.
    if (isColonySphereModule(item.moduleType)) {
      return definition?.role === MULTI_ROLE && (this.specialSlotsFor(definition) ?? 0) > 0;
    }
    const stuRumpId = definition?.stuRumpId;
    const moduleRules = this.getShipyardRumpModuleRules(stuRumpId)?.moduleRules;
    const rule = moduleRules?.[item.shipyardType];
    if (item.allowedShipClassKeys?.length) {
      if (
        !shipClass.key ||
        !item.allowedShipClassKeys.includes(shipClass.key)
      ) {
        return false;
      }
    }
    if (item.shipyardType === 'SPECIAL') {
      return (this.specialSlotsFor(definition) ?? 0) > 0;
    }
    if (!rule || rule.level <= 0) return false;
    const level = item.shipyardModuleStats?.level ?? item.moduleLevel ?? 0;
    return level >= rule.min && level <= rule.max;
  }

  getAllShipClassSlotRules(): ShipClassSlotRuleDef[] {
    return Array.from(this.shipClassSlotRules.values());
  }

  getSocialEffects(): SocialEffectsDef | null {
    return this.socialEffects;
  }

  getTorpedoType(id: number): TorpedoTypeDef | undefined {
    return this.torpedoTypes.get(id);
  }

  getTorpedoTypeByCommodity(commodityId: number): TorpedoTypeDef | undefined {
    return this.torpedoTypesByCommodity.get(commodityId);
  }

  getAllTorpedoTypes(): TorpedoTypeDef[] {
    return Array.from(this.torpedoTypes.values());
  }

  getHangarShipDef(shipClassKey: string): HangarShipDef | undefined {
    return this.hangarShipDefsByClassKey.get(shipClassKey);
  }

  getHangarShipDefByCommodity(commodityId: number): HangarShipDef | undefined {
    return this.hangarShipDefsByCommodity.get(commodityId);
  }

  isSmallCraftCommodity(commodityId: number): boolean {
    if (commodityId >= 20061 && commodityId <= 20065) return true;
    const hangar = this.getHangarShipDefByCommodity(commodityId);
    return (
      !!hangar &&
      ['SHUTTLE', 'WORKBEE'].includes(
        this.getShipClassDefByKey(hangar.shipClassKey)?.role ?? '',
      )
    );
  }

  /**
   * Combat fighters are designed module by module like larger hulls (1er modules,
   * crew fixed at crewMin). Shuttles, workbees and colonizers keep fixed hangar layouts.
   */
  /** Design fighters and hangar hulls flagged `fighterYardDesign` use the fighter shipyard's designer with 1 crew. */
  buildsLikeFighterInYard(shipClass: { key?: string; category: string }): boolean {
    if (this.isDesignFighter(shipClass)) return true;
    return !!shipClass.key && this.getShipClassDefByKey(shipClass.key)?.fighterYardDesign === true;
  }

  isDesignFighter(shipClass: { key?: string; category: string }): boolean {
    if (shipClass.category !== 'FIGHTER' || !shipClass.key) return false;
    const role = this.getShipClassDefByKey(shipClass.key)?.role;
    return role === 'PULSE' || role === 'STANDARD' || role === 'TORPEDO';
  }

  getAllHangarShipDefs(): HangarShipDef[] {
    return Array.from(this.hangarShipDefsByClassKey.values());
  }

  getShipClassDefs(): ShipClassYamlDef[] {
    return this.shipClassDefs;
  }

  getShipClassDefByKey(key: string): ShipClassYamlDef | undefined {
    return this.shipClassDefs.find((definition) => definition.key === key);
  }

  getShipyardRumpStats(
    stuRumpId?: number | null,
  ): ShipyardRumpStatsDef | undefined {
    return stuRumpId == null
      ? undefined
      : this.rumpStatsByStuRumpId.get(stuRumpId);
  }

  getShipyardRumpCrew(
    stuRumpId?: number | null,
  ): ShipyardRumpCrewDef | undefined {
    return stuRumpId == null
      ? undefined
      : this.rumpCrewByStuRumpId.get(stuRumpId);
  }

  getRumpCrewPositions(stuRumpId?: number | null): RumpCrewPositions {
    return (stuRumpId == null ? undefined : this.rumpCrewPositionsByStuRumpId.get(stuRumpId)) ?? {};
  }

  hasFullyLoadedStart(stuRumpId?: number | null): boolean {
    return (
      stuRumpId != null &&
      this.rumpSpecialsByStuRumpId.get(stuRumpId)?.fullyLoadedStart === true
    );
  }

  getShipyardModuleStats(
    outputCommodityId: number,
  ): ShipyardModuleStatsDef | undefined {
    return this.moduleStatsByOutputCommodity.get(outputCommodityId);
  }

  getTechTree(): TechDef[] {
    return this.techTree;
  }

  getTech(id: number): TechDef | undefined {
    return this.techTree.find((t) => t.id === id);
  }

  getTechForFaction(id: number, faction?: Faction | null): TechDef | undefined {
    if (!faction) return this.getTech(id);
    return (
      this.techTree.find((t) => t.id === id && t.faction === faction) ??
      this.getTech(id)
    );
  }

  getColonyClass(classId: number): ColonyClassDef | undefined {
    return this.colonyClasses.get(classId);
  }

  /** Allowed start field types of a class; undefined = no list (asteroids, unknown class). */
  getColonizeableFields(classId: number): number[] | undefined {
    return this.getColonyClass(classId)?.colonizeableFields;
  }

  getColonyClassDeposits(classId: number): ColonyClassDepositDef[] {
    return this.getColonyClass(classId)?.deposits ?? [];
  }

  /** Rohstoff-Profil fuer einen SWU-Biom-Buchstaben (z.B. "A" fuer Polar), leer wenn unbekannt. */
  getSwuLetterResources(letter: string): SwuLetterResourceEntry[] {
    return this.swuLetterResources.get(letter.toUpperCase()) ?? [];
  }

  getColonyClassCount(): number {
    return this.colonyClasses.size;
  }

  getWeaponShieldModifier(weaponFamily: string, shieldFamily: string): number {
    const entry = this.weaponShieldModifiers.find(
      (m) => m.weaponFamily === weaponFamily && m.shieldFamily === shieldFamily,
    );
    return entry?.modifier ?? 100;
  }
}
