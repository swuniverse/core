import type { ShipyardGroup, ShipyardType } from './shipyard-types';
export { SHIPYARD_TYPE_TO_GROUP } from './shipyard-types';
export type { ShipyardGroup, ShipyardType } from './shipyard-types';
import { SurfaceCatalog, type SurfaceCatalogDocument } from './surface-catalog';
import { loadFabricationDocs, type FabricationDocs } from './fabrication-sync';
import {
  loadShipBuildingDocs,
  type ShipBuildingDocs,
} from './ship-building-sync';
import {
  HANGAR_MODULE_NAMES,
  MULTI_ROLE,
  isColonySphereModule,
  isMultiSpecialModule,
  maxHangarModules,
  weaponAllowedForRole,
} from './ship-class-rules';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Faction, type ModuleSpecialAbility } from '@swuniverse/shared';
import { CATALOG_SYNCS, type CatalogDocument } from './catalog-sync';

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
  isSmallCraft?: boolean;
  sort: number;
}

/** Stored basic trade configuration per faction network. */
export interface BasicTradeConfig {
  networks: number[];
  commodities: Array<{ commodityId: number; startValue: number }>;
}

export interface BuildingCosts {
  buildTime: number;
}

export interface ModuleCosts {
  buildTime?: number;
  energiemodule?: number;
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

export interface ResearchRequirement {
  faction: Faction | 'SHARED';
  techId: number;
}
export interface ResearchGated {
  researchId?: number | null;
  researchRequirements?: ResearchRequirement[];
}

export interface BuildingFieldAlternative extends ResearchGated {
  fieldtype: number;
  alternateBuildingId: number;
  researchId: number | null;
}

export interface BuildingFunctionDef {
  id: number;
  key: string;
  name: string;
}

export interface BuildingDef extends ResearchGated {
  id: number;
  name: string;
  category: string;
  /** Explicit stored status; the final DB loader rejects a missing value. */
  isRetired?: boolean;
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
  /** STU `stu_modules_specials`: the special ability that gives the ship a system. */
  specialAbility?: ModuleSpecialAbility | null;
}

export interface TechDependency {
  type: 'REQUIRE' | 'REQUIRE_SOME' | 'EXCLUDE';
  techIds: number[];
}

export interface ResearchUnlocks {
  buildings?: Array<number | { id: number; name?: string; visible?: boolean }>;
  shipClasses?: string[];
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

export interface TerraformingDef extends ResearchGated {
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
  terrainBaseTypes: Record<string, number>;
}

export interface BuildingUpgradeDef extends ResearchGated {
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

export interface FieldBuildRuleDef extends ResearchGated {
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

/** Gespeicherter Rohstoff-Betrag pro Tick für einen SWU-Biom-Buchstaben. */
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
}

export interface FabricationCostDef {
  commodityId: number;
  amount: number;
}

export interface ShipyardModuleStatsDef {
  outputCommodityId: number;
  level: number;
  shipyardType?: ShipyardType | null;
  shipyardGroup?: ShipyardGroup | null;
  upgradeFactor: number;
  downgradeFactor: number;
  crew: number;
  energyCost: number;
  defaultFactor: number;
  factionId: number | null;
  systemType: number | null;
  npcCommodity?: boolean;
  bound?: boolean;
}

export interface ShipyardRumpStatsDef {
  shipClassKey: string;
  resourceOnly?: boolean;
  moduleLevel: number;
  /** EPS the colony pays to build or retrofit this hull (STU `eps_cost`). */
  epsCost?: number;
  /** Damage factor of the ship class (category times base multiplier); set for the designer. */
  damageFactor?: number;
  /** Module level of the standard fit (the size of the class); set for the designer. */
  standardLevel?: number;
}

/** STU `stu_rumps_cat_role_crew`: seats per position, CREWMAN unlimited and not listed. */
export type RumpCrewPositions = Partial<
  Record<
    'CAPTAIN' | 'COMMAND' | 'SECURITY' | 'SCIENCE' | 'TECHNICAL' | 'NAVIGATION',
    number
  >
>;

export interface ShipyardRumpModuleRuleDef {
  level: number;
  mandatory: number;
  min: number;
  max: number;
}

export interface ShipyardRumpModuleRulesDef {
  shipClassKey: string;
  moduleRules: Partial<Record<ShipyardType, ShipyardRumpModuleRuleDef>>;
}

export interface FabricationItemDef extends ResearchGated {
  itemKey: string;
  queueType: 'MODULE' | 'TORPEDO';
  displayName: string;
  outputCommodityId: number;
  outputAmount: number;
  moduleType?: string;
  moduleCategory?: string;
  fabricationCategory?: string;
  shipyardGroup?: ShipyardGroup | null;
  shipyardType?: ShipyardType | null;
  /** Restricts the module to these ship classes (SPECIAL modules on corvettes need an entry). */
  allowedShipClassKeys?: string[];
  shipyardModuleStats?: ShipyardModuleStatsDef;
  moduleLevel?: number | null;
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
  shipClassKey: string;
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
  shipClassKey: string;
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
  /** Explicit flag: hidden and unavailable in the shipyard while enabled. */
  hiddenInYard?: boolean;
  factionKey?: string | null;
  allowedBuildingFunctionIds?: number[];
  /**
   * Hangar hull that is built from the airfield as before, but designed like a fighter once the
   * fighter shipyard (spaceport) exists: free level-1 modules, 1 crew.
   */
  fighterYardDesign?: boolean;
  /** One fixed fit, built as a hull in the fighter hangar: no module choice, no refit. */
  massProduced?: boolean;
  unlockTechId: number | null;
  /** Build duration in seconds (despite the name). */
  buildTimeTicks: number;
  cargoCapacity: number;
  /** Crew the ship needs, whatever modules it carries. */
  crewMin: number;
  crewMax: number;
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
  prestige: number;
  buildCosts?: FabricationCostDef[];
  station?: {
    location: 'EVERYWHERE' | 'OVER_SYSTEM' | 'INSIDE_SYSTEM' | 'OUTSIDE_SYSTEM';
    buildLimit: number | null;
    requiredWorkbees: number;
    dockCapacity: number;
    specialModuleCommodityIds: number[];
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
  'PROTON' | 'QUANTUM' | 'HEAVY_QUANTUM' | 'PLASMA' | 'HEAVY_PLASMA';

export interface WeaponShieldModifierDef {
  weaponFamily: string;
  shieldFamily: string;
  modifier: number; // percent, 100 = neutral
}

export interface TorpedoTypeDef extends ResearchGated {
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

/** Gameplay catalogs loaded exclusively from PostgreSQL (ADR-0010). */
export const DB_DOMAINS = [
  'surfaces',
  'commodities',
  'buildings',
  'field_rules',
  'upgrades',
  'colonies',
  'research',
  'combat',
  'trade_torpedoes',
  'ship_building',
  'fabrication',
] as const;
export type GameDataDomain = (typeof DB_DOMAINS)[number];
/** Reads one area completely from the database; the returned function swaps it in. */
type DbLoader = (manager: EntityManager) => Promise<() => void>;

@Injectable()
export class GameDataService implements OnModuleInit {
  private readonly logger = new Logger(GameDataService.name);
  private readonly dbLoaders = new Map<GameDataDomain, DbLoader>();

  // Optional: unit specs build the service without a database; DB_DOMAINS areas then fail to load.
  constructor(@Optional() private readonly dataSource?: DataSource) {
    for (const sync of CATALOG_SYNCS)
      this.dbLoaders.set(sync.domain as GameDataDomain, async (manager) => {
        const docs = await manager.transaction('REPEATABLE READ', (m) =>
          sync.read(m),
        );
        if (sync.domain === 'buildings' && (docs.buildings as BuildingDef[]).some(row => typeof row.isRetired !== 'boolean')) throw new Error('Gebäudestatus fehlt; Datenbankmigration ausführen');
        return () => this.applyCatalog(sync.domain, docs);
      });
    this.dbLoaders.set('fabrication', async (manager) => {
      const docs = await manager.transaction(
        'REPEATABLE READ',
        loadFabricationDocs,
      );
      return () => this.applyFabrication(docs);
    });
    this.dbLoaders.set('ship_building', async (manager) => {
      const docs = await manager.transaction(
        'REPEATABLE READ',
        loadShipBuildingDocs,
      );
      return () => this.applyShipBuilding(docs);
    });
  }

  private commodities: Map<number, Commodity> = new Map();
  private buildings: Map<number, BuildingDef> = new Map();
  private buildingFunctions: Map<number, BuildingFunctionDef> = new Map();
  private buildingFunctionMap: Map<number, number[]> = new Map();
  private combatFormulas: CombatFormulas;
  private modules: Map<string, ModuleDef[]> = new Map();
  private techTree: TechDef[] = [];
  private researchRoots = new Map<string, number[]>();
  getResearchRoots(faction?: string | null): number[] {
    return faction ? [...(this.researchRoots.get(faction) ?? [])] : [...this.researchRoots.values()].flat();
  }
  isResearchRoot(techId: number, faction?: string | null): boolean {
    return this.getResearchRoots(faction).includes(techId);
  }
  private colonyClasses: Map<number, ColonyClassDef> = new Map();
  private swuLetterResources: Map<string, SwuLetterResourceEntry[]> = new Map();
  private fieldBuildRules: FieldBuildRuleDef[] = [];
  private buildingUpgrades: Map<number, BuildingUpgradeDef> = new Map();
  private buildingUpgradesBySource: Map<number, BuildingUpgradeDef[]> =
    new Map();
  private terraforming: Map<string, TerraformingDef> = new Map();
  private terraformingBySourceField: Map<string, TerraformingDef[]> = new Map();
  private surfaceCatalog: SurfaceCatalog;
  getSurfaceCatalog(): SurfaceCatalog {
    if (!this.surfaceCatalog) throw new Error('Oberflächenkatalog fehlt');
    return this.surfaceCatalog;
  }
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
  private rumpStatsByClassKey: Map<string, ShipyardRumpStatsDef> = new Map();
  private rumpCrewPositionsByClassKey: Map<string, RumpCrewPositions> =
    new Map();
  private rumpSpecialsByClassKey: Map<string, ShipyardRumpSpecialDef> =
    new Map();
  private rumpModuleRulesByClassKey: Map<string, ShipyardRumpModuleRulesDef> =
    new Map();
  private weaponShieldModifiers: WeaponShieldModifierDef[] = [];

  onModuleInit(): Promise<void> {
    return this.loadDbDomains();
  }

  /** Explicit synchronous fixture; production initialization always requires PostgreSQL. */
  static fromFixture(domains: Record<string, unknown>): GameDataService {
    const service = new GameDataService();
    for (const domain of DB_DOMAINS) {
      if (!Object.hasOwn(domains, domain))
        throw new Error(`Fixture-Bereich fehlt: ${domain}`);
      if (domain === 'ship_building')
        service.applyShipBuilding(domains[domain] as ShipBuildingDocs);
      else if (domain === 'fabrication') {
        const docs = domains[domain] as Omit<FabricationDocs, 'modules'> & {
          modules: Record<string, ModuleDef[]>;
        };
        service.applyFabrication({
          ...docs,
          modules: new Map(Object.entries(docs.modules)),
        });
      } else service.applyCatalog(domain, domains[domain] as CatalogDocument);
    }
    return service;
  }

  private applyCatalog(domain: string, docs: CatalogDocument): void {
    const map = <T extends object>(
      rows: unknown,
      key: keyof T,
    ): Map<T[typeof key], T> =>
      new Map((rows as T[]).map((row) => [row[key], row]));
    if (domain === 'surfaces') this.surfaceCatalog = new SurfaceCatalog(docs as unknown as SurfaceCatalogDocument);
    else if (domain === 'commodities')
      this.commodities = map<Commodity>(docs.commodities, 'id') as Map<
        number,
        Commodity
      >;
    else if (domain === 'trade_torpedoes') {
      const torpedoes = docs.torpedoes as TorpedoTypeDef[];
      this.basicTrade = docs.trade as BasicTradeConfig;
      this.torpedoTypes = new Map(torpedoes.map((row) => [row.id, row]));
      this.torpedoTypesByCommodity = new Map(
        torpedoes.map((row) => [row.commodityId, row]),
      );
    } else if (domain === 'buildings') {
      const functions = new Map(
        Object.entries(docs.buildingFunctions as Record<string, number[]>).map(
          ([id, rows]) => [Number(id), rows],
        ),
      );
      const buildings = (docs.buildings as BuildingDef[]).map((row) => ({
        ...row,
        ...(functions.has(row.id) ? { functions: functions.get(row.id) } : {}),
      }));
      this.buildings = new Map(buildings.map((row) => [row.id, row]));
      this.buildingFunctions = new Map(
        (docs.functions as BuildingFunctionDef[]).map((row) => [row.id, row]),
      );
      this.buildingFunctionMap = functions;
    } else if (domain === 'field_rules') {
      this.fieldBuildRules = docs.rules as FieldBuildRuleDef[];
      this.fieldTileCategories = new Map(
        Object.entries(docs.tiles as Record<string, string[]>),
      );
      this.fieldCategoryRules = new Map(
        Object.entries(docs.categories as Record<string, FieldCategoryRuleDef>),
      );
    } else if (domain === 'upgrades') {
      const upgrades = docs.upgrades as BuildingUpgradeDef[],
        terraforming = docs.terraforming as TerraformingDef[];
      const byBuilding = new Map<number, BuildingUpgradeDef[]>(),
        byField = new Map<string, TerraformingDef[]>();
      for (const row of upgrades)
        byBuilding.set(row.fromBuildingId, [
          ...(byBuilding.get(row.fromBuildingId) ?? []),
          row,
        ]);
      for (const row of terraforming)
        byField.set(row.fromFieldType, [
          ...(byField.get(row.fromFieldType) ?? []),
          row,
        ]);
      this.buildingUpgrades = new Map(upgrades.map((row) => [row.id, row]));
      this.buildingUpgradesBySource = byBuilding;
      this.terraforming = new Map(terraforming.map((row) => [row.id, row]));
      this.terraformingBySourceField = byField;
    } else if (domain === 'colonies') {
      this.colonyClasses = new Map(
        (docs.classes as ColonyClassDef[]).map((row) => [row.classId, row]),
      );
      this.swuLetterResources = new Map(
        Object.entries(
          docs.resources as Record<string, SwuLetterResourceEntry[]>,
        ),
      );
      this.socialEffects = docs.social as SocialEffectsDef;
    } else if (domain === 'research') {
      this.techTree = docs.technologies as TechDef[];
      this.researchRoots = new Map((docs.roots as {faction:string;techIds:number[]}[]).map(row => [row.faction,row.techIds]));
    }
    else if (domain === 'combat') {
      this.combatFormulas = docs.formulas as CombatFormulas;
      this.weaponShieldModifiers = docs.modifiers as WeaponShieldModifierDef[];
    } else throw new Error(`Unbekannter Spieldaten-Bereich: ${domain}`);
  }

  researchRequirementMet(
    entry: ResearchGated,
    completed: ReadonlySet<number>,
    faction?: string | null,
  ): boolean {
    if (entry.researchRequirements?.length) {
      const required = entry.researchRequirements.filter(
        (row) =>
          !faction || row.faction === faction || row.faction === 'SHARED',
      );
      return (
        required.length > 0 && required.some((row) => completed.has(row.techId))
      );
    }
    return entry.researchId == null || completed.has(entry.researchId);
  }

  researchRequirementId(entry: ResearchGated, faction: string): number | null {
    if (entry.researchRequirements?.length)
      return (
        entry.researchRequirements.find(
          (row) => row.faction === faction || row.faction === 'SHARED',
        )?.techId ?? null
      );
    return entry.researchId ?? null;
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
    if (!this.dataSource)
      throw new Error('Spieldaten brauchen eine Datenbankverbindung');
    for (const domain of DB_DOMAINS) {
      try {
        await this.loadFromDb(domain);
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === '42P01' || code === '42703') {
          throw new Error(
            `Spieldaten ${domain} fehlen. Ausstehende Datenbankmigration ausführen.`,
            { cause: error },
          );
        }
        throw error;
      }
    }
  }

  /**
   * Swaps rumps, ship classes, slot rules and hangar hulls in at once. If the new data fails the checks against
   * the research tree, the previous data stays.
   */
  private applyShipBuilding(docs: ShipBuildingDocs): void {
    const previous = {
      rumpStatsByClassKey: this.rumpStatsByClassKey,
      rumpCrewPositionsByClassKey: this.rumpCrewPositionsByClassKey,
      rumpSpecialsByClassKey: this.rumpSpecialsByClassKey,
      rumpModuleRulesByClassKey: this.rumpModuleRulesByClassKey,
      shipClassSlotRules: this.shipClassSlotRules,
      shipClassDefs: this.shipClassDefs,
      hangarShipDefsByClassKey: this.hangarShipDefsByClassKey,
      hangarShipDefsByCommodity: this.hangarShipDefsByCommodity,
    };
    Object.assign(this, {
      rumpStatsByClassKey: new Map(
        docs.rumpStats.map((stats) => [stats.shipClassKey, stats]),
      ),
      rumpCrewPositionsByClassKey: new Map(
        docs.rumpCrewPositions.map((row) => [
          row.shipClassKey,
          row.positions ?? {},
        ]),
      ),
      rumpSpecialsByClassKey: new Map(
        docs.rumpSpecials.map((special) => [special.shipClassKey, special]),
      ),
      rumpModuleRulesByClassKey: new Map(
        docs.rumpModuleRules.map((rules) => [rules.shipClassKey, rules]),
      ),
      shipClassSlotRules: new Map(),
      hangarShipDefsByClassKey: new Map(),
      hangarShipDefsByCommodity: new Map(),
    });
    try {
      for (const definition of docs.shipClasses) {
        if (definition.category !== 'STATION') continue;
        const station = definition.station;
        if (
          !station ||
          !Array.isArray(station.specialModuleCommodityIds) ||
          ![
            'EVERYWHERE',
            'OVER_SYSTEM',
            'INSIDE_SYSTEM',
            'OUTSIDE_SYSTEM',
          ].includes(station.location) ||
          !Number.isInteger(station.requiredWorkbees) ||
          station.requiredWorkbees < 0 ||
          !Number.isInteger(station.dockCapacity) ||
          station.dockCapacity < 0 ||
          (station.buildLimit !== null &&
            (!Number.isInteger(station.buildLimit) ||
              station.buildLimit < 0)) ||
          station.specialModuleCommodityIds.some(
            (id) => !Number.isInteger(id) || id <= 0,
          ) ||
          new Set(station.specialModuleCommodityIds).size !==
            station.specialModuleCommodityIds.length
        ) {
          throw new Error(
            `Unvollständige explizite Stationswerte: ${definition.key}`,
          );
        }
      }
      this.loadShipClassSlotRules(docs.shipClassSlotRules);
      this.loadShipClasses(docs.shipClasses);
      this.loadHangarShipDefs(docs.hangarShips);
      this.validateShipRewards();
    } catch (error) {
      Object.assign(this, previous);

      throw error;
    }
    this.logger.log(
      `Loaded ${this.rumpStatsByClassKey.size} rumps, ${this.shipClassDefs.length} ship classes, ` +
        `${this.shipClassSlotRules.size} slot rules, ${this.hangarShipDefsByClassKey.size} hangar hulls`,
    );
  }

  private async loadFromDb(domain: GameDataDomain): Promise<void> {
    if (!this.dataSource) {
      throw new Error(
        `Spieldaten "${domain}" brauchen eine Datenbankverbindung`,
      );
    }
    const load = this.dbLoaders.get(domain);
    if (!load)
      throw new Error(`Spieldaten "${domain}" haben keinen Datenbank-Lader`);
    const swapIn = await load(this.dataSource.manager);
    swapIn();
  }

  /** Basic trade networks and commodities with their stored start rates. */
  getBasicTradeConfig(): BasicTradeConfig {
    return this.basicTrade;
  }

  private applyFabrication(docs: FabricationDocs) {
    for (const item of docs.fabricationItems) {
      if (
        item.moduleLevel === undefined ||
        item.shipyardType === undefined ||
        item.shipyardGroup === undefined ||
        (item.moduleType &&
          (item.moduleLevel === null ||
            item.shipyardType === null ||
            item.shipyardGroup === null))
      )
        throw new Error(`Unvollständige explizite Modulwerte: ${item.itemKey}`);
    }
    for (const stat of docs.moduleStats) {
      if (!Number.isInteger(stat.level) || stat.level < 1 || stat.level > 10)
        throw new Error(
          `Unvollständige explizite Modulstufe: ${stat.outputCommodityId}`,
        );
    }
    const stats = new Map(
      docs.moduleStats.map((row) => [row.outputCommodityId, row]),
    );
    const items = new Map<string, FabricationItemDef>();
    for (const raw of docs.fabricationItems) {
      items.set(raw.itemKey, {
        ...raw,
        shipyardModuleStats: stats.get(raw.outputCommodityId),
      });
    }
    this.modules = docs.modules;
    this.moduleStatsByOutputCommodity = stats;
    this.fabricationItems = items;
    this.logger.log(
      `Loaded ${this.getAllModules().length} ship modules, ${stats.size} stat rows, ${items.size} fabrication items`,
    );
  }

  private loadShipClassSlotRules(rules: ShipClassSlotRuleDef[]) {
    for (const rule of rules)
      this.shipClassSlotRules.set(rule.shipClassKey, rule);
  }

  private loadHangarShipDefs(hangarShips: HangarShipDef[]) {
    for (const def of hangarShips) {
      this.hangarShipDefsByClassKey.set(def.shipClassKey, def);
      this.hangarShipDefsByCommodity.set(def.hangarCommodityId, def);
    }
  }

  private loadShipClasses(shipClasses: ShipClassYamlDef[]) {
    this.shipClassDefs = shipClasses;
  }

  /** Ship rewards name classes and slots, so they are checked once rumps and classes are loaded. */
  private validateShipRewards() {
    for (const tech of this.techTree) {
      if (tech.shipReward !== undefined)
        this.validateShipReward(tech, `research (${tech.faction})`);
      for (const key of tech.unlocks?.shipClasses ?? []) {
        if (typeof key !== 'string' || !this.getShipClassDefByKey(key)) {
          throw new Error(
            `Technology ${tech.id} refers to unknown ship class ${key}`,
          );
        }
      }
    }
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
        if (!selected.has(slot.slotId))
          fail(`slot ${slot.slotId} has no module`);
      }
      for (const slotId of selected) {
        if (!slotIds.has(slotId)) fail(`unknown slot ${slotId}`);
      }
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
    const terrainBaseTypes: Record<string, number> = {};
    for (const tile of this.getSurfaceCatalog().tiles.values()) {
      if (
        tile.numericId !== null &&
        tile.surfaceTypeId !== null &&
        tile.numericId !== tile.surfaceTypeId
      ) {
        terrainBaseTypes[tile.key] = tile.surfaceTypeId;
      }
    }
    return { tiles, anyCategories, terrainBaseTypes };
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

  getShipClassSlotRuleForShipClass(shipClass: {
    key?: string;
    category?: string;
  }) {
    return shipClass.key
      ? this.shipClassSlotRules.get(shipClass.key)
      : undefined;
  }

  private specialSlotsFor(definition?: ShipClassYamlDef): number {
    return (
      (definition &&
        this.getShipClassSlotRuleForShipClass(definition)?.slots.filter(
          (slot) => slot.moduleCategory === 'SPECIAL',
        ).length) ||
      0
    );
  }

  getShipyardRumpModuleRules(
    shipClassKey?: string | null,
  ): ShipyardRumpModuleRulesDef | undefined {
    return shipClassKey == null
      ? undefined
      : this.rumpModuleRulesByClassKey.get(shipClassKey);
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
    if (definition && !weaponAllowedForRole(definition.role, item.moduleType))
      return false;
    // Multi ships take only the ship hangar and the colonization sphere as special modules (nothing else for now).
    if (
      definition?.role === MULTI_ROLE &&
      item.shipyardType === 'SPECIAL' &&
      !isMultiSpecialModule(item.moduleType)
    ) {
      return false;
    }
    // The ship hangar fits corvettes and larger (corvettes and frigates one, destroyers and cruisers several).
    if (
      item.moduleType &&
      HANGAR_MODULE_NAMES.has(item.moduleType.toLowerCase())
    ) {
      return (
        maxHangarModules(definition?.sizeClass, definition?.role ?? '') > 0 &&
        (this.specialSlotsFor(definition) ?? 0) > 0
      );
    }
    // The colonization sphere fits only multi ships (role MULTI), in one of their special slots.
    if (isColonySphereModule(item.moduleType)) {
      return (
        definition?.role === MULTI_ROLE &&
        (this.specialSlotsFor(definition) ?? 0) > 0
      );
    }
    const shipClassKey = definition?.key;
    const moduleRules =
      this.getShipyardRumpModuleRules(shipClassKey)?.moduleRules;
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
    return this.commodities.get(commodityId)?.isSmallCraft === true;
  }

  /**
   * Combat fighters are designed module by module like larger hulls (1er modules,
   * crew fixed at crewMin). Shuttles, workbees and colonizers keep fixed hangar layouts.
   */
  /** Design fighters and hangar hulls flagged `fighterYardDesign` use the fighter shipyard's designer with 1 crew. */
  buildsLikeFighterInYard(shipClass: {
    key?: string;
    category: string;
  }): boolean {
    if (this.isDesignFighter(shipClass)) return true;
    return (
      !!shipClass.key &&
      this.getShipClassDefByKey(shipClass.key)?.fighterYardDesign === true
    );
  }

  /** TIEs: one fixed fit, see `ShipClassYamlDef.massProduced`. */
  isMassProduced(shipClass: { key?: string } | null | undefined): boolean {
    return !!shipClass?.key && this.getShipClassDefByKey(shipClass.key)?.massProduced === true;
  }

  isDesignFighter(shipClass: { key?: string; category: string }): boolean {
    if (shipClass.category !== 'FIGHTER' || !shipClass.key) return false;
    const role = this.getShipClassDefByKey(shipClass.key)?.role;
    return role === 'PULSE' || role === 'STANDARD' || role === 'TORPEDO';
  }

  /** X-, Y- and B-Wing: built module by module in the designer only, never as a finished hull. */
  isDesignerOnlyFighter(shipClass: { key?: string; category: string }): boolean {
    return this.isDesignFighter(shipClass) && !this.isMassProduced(shipClass);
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
    shipClassKey?: string | null,
  ): ShipyardRumpStatsDef | undefined {
    return shipClassKey == null
      ? undefined
      : this.rumpStatsByClassKey.get(shipClassKey);
  }

  getRumpCrewPositions(shipClassKey?: string | null): RumpCrewPositions {
    return (
      (shipClassKey == null
        ? undefined
        : this.rumpCrewPositionsByClassKey.get(shipClassKey)) ?? {}
    );
  }

  hasFullyLoadedStart(shipClassKey?: string | null): boolean {
    return (
      shipClassKey != null &&
      this.rumpSpecialsByClassKey.get(shipClassKey)?.fullyLoadedStart === true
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
      this.techTree.find((t) => t.id === id && t.faction === 'SHARED')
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
    if (!entry)
      throw new Error(`Waffen-/Schildmodifikator fehlt: ${weaponFamily}/${shieldFamily}`);
    return entry.modifier;
  }
}
