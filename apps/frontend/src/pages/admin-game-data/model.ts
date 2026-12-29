import type { AdminGameDataReferences } from '@swuniverse/shared';

export type GameDataKind =
  'rump' | 'class' | 'layout' | 'hangar' | 'module' | 'item' | 'stats';
export type Entry = Record<string, unknown>;

export const kindLabels: Record<GameDataKind, string> = {
  rump: 'Rümpfe',
  class: 'Schiffsklassen',
  layout: 'Slots',
  hangar: 'Hangar',
  module: 'Module',
  item: 'Fertigungsposten',
  stats: 'Modulwerte',
};

export const keyFields: Record<GameDataKind, string> = {
  rump: 'shipClassKey',
  class: 'key',
  layout: 'shipClassKey',
  hangar: 'shipClassKey',
  module: 'name',
  item: 'itemKey',
  stats: 'outputCommodityId',
};

export const collectionPaths: Record<GameDataKind, string> = {
  rump: '/admin/game-data/rumps',
  class: '/admin/game-data/classes',
  layout: '/admin/game-data/layouts',
  hangar: '/admin/game-data/hangar',
  module: '/admin/game-data/fabrication/modules',
  item: '/admin/game-data/fabrication/items',
  stats: '/admin/game-data/fabrication/stats',
};

const topFields: Record<GameDataKind, readonly string[]> = {
  rump: [
    'shipClassKey',
    'resourceOnly',
    'moduleLevel',
    'epsCost',
    'positions',
    'moduleRules',
    'fullyLoadedStart',
  ],
  class: [
    'key',
    'name',
    'category',
    'role',
    'buildMode',
    'sizeClass',
    'hiddenInYard',
    'factionKey',
    'allowedBuildingFunctionIds',
    'fighterYardDesign',
    'massProduced',
    'unlockTechId',
    'buildTimeTicks',
    'cargoCapacity',
    'crewMin',
    'crewMax',
    'hullBase',
    'shieldBase',
    'epsBase',
    'batteryBase',
    'reactorBase',
    'warpdriveBase',
    'evadeBase',
    'hitChanceBase',
    'sensorRangeBase',
    'torpedoStorageBase',
    'flightEnergyCost',
    'shuttleSlots',
    'starterAllowed',
    'canTransportPopulation',
    'isNpc',
    'isColonizer',
    'colonizerTier',
    'colonizationBuildingId',
    'prestige',
    'buildCosts',
    'station',
  ],
  layout: ['shipClassKey', 'layoutKey', 'imageKey', 'slots'],
  hangar: [
    'shipClassKey',
    'crewRequired',
    'hangarCommodityId',
    'salvageOnly',
    'displayName',
    'airfieldFunctionId',
    'startEnergyCost',
    'startCosts',
    'buildEnergyCost',
    'buildCosts',
    'defaultModuleCommodityIds',
    'defaultTorpedoCommodityId',
    'defaultTorpedoAmount',
  ],
  module: [
    'name',
    'description',
    'category',
    'maxLevel',
    'specialAbility',
    'public',
    'secret',
    'costs',
    'research',
  ],
  item: [
    'itemKey',
    'queueType',
    'displayName',
    'outputCommodityId',
    'outputAmount',
    'moduleType',
    'moduleCategory',
    'fabricationCategory',
    'shipyardGroup',
    'shipyardType',
    'allowedShipClassKeys',
    'moduleLevel',
    'moduleClass',
    'moduleTier',
    'researchId',
    'researchRequired',
    'researchRequirements',
    'faction',
    'buildingFunctionIds',
    'energyCost',
    'populationCost',
    'durationSeconds',
    'costs',
  ],
  stats: [
    'outputCommodityId',
    'level',
    'shipyardType',
    'shipyardGroup',
    'upgradeFactor',
    'downgradeFactor',
    'crew',
    'energyCost',
    'defaultFactor',
    'factionId',
    'systemType',
    'npcCommodity',
    'bound',
  ],
};

const shipyardTypes = [
  'HULL',
  'SHIELDS',
  'COMPUTER',
  'SUBLIGHT_DRIVE',
  'SENSORS',
  'HYPERDRIVE',
  'REACTOR',
  'EPS',
  'ENERGY_WEAPON',
  'TORPEDO_BANK',
  'SPECIAL',
];
const crewPositionKeys = [
  'CAPTAIN',
  'COMMAND',
  'SECURITY',
  'SCIENCE',
  'TECHNICAL',
  'NAVIGATION',
];
const modulePublicKeys = [
  'baseHullPoints',
  'baseSensorRange',
  'baseCargoCapacity',
  'baseCrewCapacity',
  'baseSpeed',
  'canSurfaceScan',
  'hyperdriveRating',
  'baseEvadeChance',
  'baseWarpdriveCapacity',
  'baseEpsCapacity',
  'baseBatteryCapacity',
  'baseReactorOutput',
  'reactorLoad',
];
const moduleSecretKeys = [
  'baseDamage',
  'baseShieldStrength',
  'tibannaConsumption',
  'projectileResistances',
  'shieldFamily',
  'torpedoStorageBonus',
  'shuttleLaunchCapacity',
  'weaponFamily',
  'projectileDamageMultiplier',
  'fighterHitFactor',
  'shieldDamageFactor',
  'hullDamageFactor',
];
const moduleCostKeys = [
  'credits',
  'durastahl',
  'kyberKristalle',
  'tibannaGas',
  'beskar',
  'kristallinesSilizium',
  'energiemodule',
  'buildTime',
];

function filterRecord(value: unknown, keys: readonly string[]): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return value;
  const input = value as Entry;
  return Object.fromEntries(
    keys
      .filter((key) => Object.hasOwn(input, key))
      .map((key) => [key, input[key]]),
  );
}

function filterRows(value: unknown, keys: readonly string[]): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((row) => filterRecord(row, keys));
}

function safeEntry(kind: GameDataKind, entry: Entry): Entry {
  const result: Entry = {};
  for (const field of topFields[kind]) {
    if (!Object.hasOwn(entry, field)) continue;
    const value = entry[field];
    switch (`${kind}.${field}`) {
      case 'rump.positions':
        result[field] = filterRecord(value, crewPositionKeys);
        break;
      case 'rump.moduleRules': {
        if (
          value === null ||
          typeof value !== 'object' ||
          Array.isArray(value)
        ) {
          result[field] = value;
          break;
        }
        const rules = value as Entry;
        result[field] = Object.fromEntries(
          shipyardTypes
            .filter((key) => Object.hasOwn(rules, key))
            .map((key) => [
              key,
              filterRecord(rules[key], ['level', 'mandatory', 'min', 'max']),
            ]),
        );
        break;
      }
      case 'class.buildCosts':
      case 'hangar.startCosts':
      case 'hangar.buildCosts':
      case 'item.costs':
        result[field] = filterRows(value, ['commodityId', 'amount']);
        break;
      case 'item.researchRequirements':
        result[field] = filterRows(value, ['faction', 'techId']);
        break;
      case 'class.station':
        result[field] = filterRecord(value, [
          'location',
          'buildLimit',
          'requiredWorkbees',
          'dockCapacity',
          'specialModuleCommodityIds',
        ]);
        break;
      case 'layout.slots':
        result[field] = filterRows(value, [
          'slotId',
          'moduleCategory',
          'label',
          'anchorX',
          'anchorY',
          'calloutSide',
          'order',
          'required',
        ]);
        break;
      case 'module.public':
        result[field] = filterRecord(value, modulePublicKeys);
        break;
      case 'module.secret': {
        const secret = filterRecord(value, moduleSecretKeys);
        if (
          secret !== null &&
          typeof secret === 'object' &&
          !Array.isArray(secret)
        ) {
          (secret as Entry).projectileResistances = Object.hasOwn(
            secret,
            'projectileResistances',
          )
            ? filterRecord((secret as Entry).projectileResistances, [
                'PROTON',
                'QUANTUM',
                'HEAVY_QUANTUM',
                'PLASMA',
                'HEAVY_PLASMA',
              ])
            : undefined;
          if (!Object.hasOwn(value as Entry, 'projectileResistances'))
            delete (secret as Entry).projectileResistances;
        }
        result[field] = secret;
        break;
      }
      case 'module.costs':
        result[field] = filterRecord(value, moduleCostKeys);
        break;
      case 'module.research':
        result[field] = filterRecord(value, ['name', 'level']);
        break;
      default:
        result[field] = value;
    }
  }
  return result;
}

export function cleanEntry(kind: GameDataKind, entry: Entry): Entry {
  return safeEntry(kind, entry);
}

export function newEntry(kind: GameDataKind): Entry {
  switch (kind) {
    case 'rump':
      return {
        shipClassKey: '',
        resourceOnly: false,
        moduleLevel: 1,
        epsCost: null,
        positions: {},
        moduleRules: {},
        fullyLoadedStart: false,
      };
    case 'class':
      return {
        key: '',
        name: '',
        category: 'CORVETTE',
        role: '',
        buildMode: 'MODULE',
        sizeClass: 1,
        factionKey: null,
        unlockTechId: null,
        buildTimeTicks: 0,
        cargoCapacity: 0,
        crewMin: 0,
        crewMax: 0,
        hullBase: 0,
        shieldBase: 0,
        epsBase: 0,
        batteryBase: 0,
        reactorBase: 0,
        warpdriveBase: 0,
        evadeBase: 0,
        hitChanceBase: 0,
        sensorRangeBase: 0,
        torpedoStorageBase: 0,
        flightEnergyCost: 0,
        starterAllowed: false,
        isNpc: false,
        hiddenInYard: false,
        fighterYardDesign: false,
        massProduced: false,
        canTransportPopulation: false,
        buildCosts: [],
        isColonizer: false,
        colonizerTier: null,
        colonizationBuildingId: null,
        prestige: null,
        shuttleSlots: 0,
      };
    case 'layout':
      return { shipClassKey: '', layoutKey: '', imageKey: '', slots: [] };
    case 'hangar':
      return {
        shipClassKey: '',
        crewRequired: 0,
        hangarCommodityId: 0,
        displayName: '',
        airfieldFunctionId: 0,
        startEnergyCost: 0,
        startCosts: [],
        buildEnergyCost: 0,
        buildCosts: [],
        defaultModuleCommodityIds: [],
        defaultTorpedoCommodityId: null,
        defaultTorpedoAmount: 0,
        salvageOnly: false,
      };
    case 'module':
      return {
        name: '',
        description: '',
        category: 'HULL',
        maxLevel: 1,
        public: {},
        secret: { tibannaConsumption: 0 },
        costs: {
          credits: 0,
          durastahl: 0,
          kyberKristalle: 0,
          tibannaGas: 0,
          beskar: 0,
          kristallinesSilizium: 0,
          energiemodule: 0,
          buildTime: 1,
        },
        research: null,
        specialAbility: null,
      };
    case 'item':
      return {
        itemKey: '',
        queueType: 'MODULE',
        displayName: '',
        outputCommodityId: 0,
        outputAmount: 1,
        shipyardType: null,
        shipyardGroup: null,
        moduleLevel: null,
        buildingFunctionIds: [],
        durationSeconds: 0,
        energyCost: 0,
        costs: [],
      };
    case 'stats':
      return {
        outputCommodityId: 0,
        level: 1,
        shipyardType: null,
        shipyardGroup: null,
        upgradeFactor: 0,
        downgradeFactor: 0,
        crew: 0,
        energyCost: 0,
        defaultFactor: 0,
        factionId: null,
        systemType: null,
        npcCommodity: false,
        bound: false,
      };
  }
}

export function payloadFor(kind: GameDataKind, form: Entry): Entry {
  return safeEntry(kind, form);
}

export function displayedKey(
  kind: GameDataKind,
  row: Entry,
  refs?: AdminGameDataReferences,
): string {
  if (kind === 'stats') {
    const commodity = refs?.commodities.find(
      (entry) => entry.id === row.outputCommodityId,
    );
    return `${commodity?.name ?? 'Ware'} (${String(row.outputCommodityId)})`;
  }
  if (kind === 'layout') return String(row.layoutKey ?? row.shipClassKey ?? '');
  return String(
    row.name ??
      row.displayName ??
      row.itemKey ??
      row.key ??
      row.shipClassKey ??
      '',
  );
}

export function recordSearchText(
  kind: GameDataKind,
  row: Entry,
  refs?: AdminGameDataReferences,
): string {
  const key = String(row[keyFields[kind]] ?? '');
  return `${displayedKey(kind, row, refs)} ${key} ${String(row.name ?? '')}`.toLocaleLowerCase();
}

export function referenceChoices(refs?: AdminGameDataReferences) {
  const commodities = refs?.commodities ?? [];
  return {
    commodities: commodities.map((choice) => ({
      value: choice.id,
      label: `${choice.name} (${choice.id})`,
    })),
    classes: (refs?.shipClasses ?? []).map((choice) => ({
      value: choice.key,
      label: `${choice.name} (${choice.key})`,
    })),
    modules: (refs?.modules ?? []).map((choice) => ({
      value: choice.name,
      label: choice.name,
    })),
    moduleOutputs: (refs?.moduleOutputs ?? []).map((choice) => ({
      value: choice.commodityId,
      label: `${choice.name} (${choice.commodityId})`,
    })),
    functions: (refs?.buildingFunctions ?? []).map((choice) => ({
      value: choice.id,
      label: `${choice.name} (${choice.id})`,
    })),
    buildings: (refs?.buildings ?? []).map((choice) => ({
      value: choice.id,
      label: `${choice.name} (${choice.id})`,
    })),
    factions: (refs?.factions ?? []).map((choice) => ({
      value: choice.key,
      label: choice.name,
    })),
    factionIds: (refs?.factions ?? []).map((choice) => ({
      value: choice.id,
      label: choice.name,
    })),
    torpedoes: (refs?.torpedoCommodities ?? []).map((choice) => ({
      value: choice.commodityId,
      label: `${choice.name} (${choice.commodityId})`,
    })),
  };
}

export function technologyChoices(
  refs: AdminGameDataReferences | undefined,
  faction?: unknown,
): Array<{ id: number; label: string }> {
  const technologies = refs?.technologies ?? [];
  const filtered =
    typeof faction === 'string' && faction
      ? technologies.filter(
          (technology) =>
            technology.faction === faction || technology.faction === 'SHARED',
        )
      : technologies;
  const grouped = new Map<number, Set<string>>();
  for (const technology of filtered) {
    const names = grouped.get(technology.id) ?? new Set<string>();
    names.add(`${technology.name} (${technology.faction})`);
    grouped.set(technology.id, names);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => left - right)
    .map(([id, names]) => ({
      id,
      label: `${[...names].sort().join(' / ')} [${id}]`,
    }));
}

export function technologyNameChoices(refs?: AdminGameDataReferences) {
  const grouped = new Map<string, Set<string>>();
  for (const technology of refs?.technologies ?? []) {
    const factions = grouped.get(technology.name) ?? new Set<string>();
    factions.add(technology.faction);
    grouped.set(technology.name, factions);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, factions]) => ({
      value: name,
      label: `${name} (${[...factions].sort().join(', ')})`,
    }));
}
