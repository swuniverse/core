import { MODULE_SPECIAL_ABILITY_SYSTEMS } from '@swuniverse/shared';
import { SHIPYARD_TYPE_TO_GROUP } from './shipyard-types';
import { isDeepStrictEqual } from 'node:util';
import { check, fields, integer, name, numbers, object } from './editor-fields';
import type {
  FabricationItemDef,
  GameDataService,
  ModuleDef,
  ShipyardModuleStatsDef,
} from './game-data.service';

const categories: Record<string, string> = {
  WEAPONS: 'weapons',
  SHIELDS: 'shields',
  SUBLIGHT_ENGINE: 'engines',
  HULL: 'hull',
  SENSORS: 'sensors',
  COMPUTER: 'computer',
  CARGO: 'cargo',
  LIFE_SUPPORT: 'life-support',
  TRACTOR_BEAM: 'tractor-beam',
  HYPERDRIVE: 'hyperdrive',
  SPECIAL: 'special',
};

export function moduleFile(category: string) {
  check(
    typeof category === 'string' && Object.hasOwn(categories, category),
    'Kategorie',
  );
  return categories[category];
}

export function validateModule(m: ModuleDef, old?: ModuleDef) {
  fields(m, 'name description category maxLevel public secret costs research specialAbility');
  check(
    m.specialAbility == null || Object.hasOwn(MODULE_SPECIAL_ABILITY_SYSTEMS, m.specialAbility),
    'Spezialfähigkeit',
  );
  check(
    name(m.name, 100) && !m.name.includes('/') && name(m.description, 10000),
    'Name oder Beschreibung',
  );
  moduleFile(m.category);
  check(integer(m.maxLevel, 1) && m.maxLevel <= 10, 'maxLevel');
  const costs =
    'credits durastahl kyberKristalle tibannaGas beskar kristallinesSilizium energiemodule buildTime';
  fields(m.costs, costs);
  // The legacy reactor and colonization sphere have zero build time and incomplete costs.
  if (
    !old ||
    old.costs.buildTime !== 0 ||
    !isDeepStrictEqual(m.costs, old.costs)
  ) {
    numbers(m.costs, costs);
    check(integer(m.costs.buildTime, 1), 'buildTime');
  }
  if (m.research !== null) {
    fields(m.research, 'name level');
    check(
      name(m.research.name, 255) && integer(m.research.level, 1),
      'Forschung',
    );
  }
  fields(
    m.public,
    'baseHullPoints baseSensorRange baseCargoCapacity baseCrewCapacity baseSpeed canSurfaceScan hyperdriveRating baseEvadeChance baseWarpdriveCapacity baseEpsCapacity baseBatteryCapacity baseReactorOutput reactorLoad',
  );
  for (const [k, v] of Object.entries(m.public)) {
    if (k === 'canSurfaceScan') check(typeof v === 'boolean', k);
    else if (k === 'hyperdriveRating')
      check(typeof v === 'number' && v >= 0.5 && v <= 10, k);
    else check(integer(v, k === 'baseSensorRange' ? -2147483648 : 0), k);
  }
  fields(
    m.secret,
    'baseDamage baseShieldStrength tibannaConsumption projectileResistances shieldFamily torpedoStorageBonus shuttleLaunchCapacity weaponFamily projectileDamageMultiplier fighterHitFactor shieldDamageFactor hullDamageFactor',
  );
  check(integer(m.secret.tibannaConsumption), 'tibannaConsumption');
  for (const [k, v] of Object.entries(m.secret)) {
    if (k === 'projectileResistances') {
      fields(v, 'PROTON QUANTUM HEAVY_QUANTUM PLASMA HEAVY_PLASMA');
      check(
        object(v) && Object.values(v).every((n) => integer(n) && n <= 100),
        k,
      );
    } else if (k === 'shieldFamily')
      check(['ELECTROMAGNETIC', 'PHASIC', 'POLAR'].includes(v as string), k);
    else if (k === 'weaponFamily')
      check(['PHASER', 'DISRUPTOR', 'TORPEDO'].includes(v as string), k);
    else if (k === 'projectileDamageMultiplier')
      check(typeof v === 'number' && Number.isFinite(v) && v >= 0, k);
    else check(integer(v), k);
  }
}

export function validateItem(i: FabricationItemDef, data: GameDataService) {
  fields(
    i,
    'itemKey queueType displayName outputCommodityId outputAmount moduleType moduleCategory fabricationCategory shipyardGroup shipyardType allowedShipClassKeys moduleLevel moduleClass moduleTier researchId researchRequired researchRequirements faction buildingFunctionIds energyCost populationCost durationSeconds costs',
  );
  check(name(i.itemKey, 100) && /^[\w.-]+$/.test(i.itemKey), 'itemKey');
  check(name(i.displayName, 255), 'displayName');
  check(i.queueType === 'MODULE' || i.queueType === 'TORPEDO', 'queueType');
  check(
    integer(i.outputCommodityId, 1) && data.getCommodity(i.outputCommodityId),
    'Ausgabeware',
  );
  check(
    integer(i.outputAmount, 1) && integer(i.durationSeconds),
    'Menge oder Dauer',
  );
  check(
    Array.isArray(i.buildingFunctionIds) &&
      i.buildingFunctionIds.every(
        (id) => integer(id, 1) && data.getBuildingFunction(id),
      ),
    'Gebäudefunktionen',
  );
  check(Array.isArray(i.costs), 'Kosten');
  for (const cost of i.costs) {
    fields(cost, 'commodityId amount');
    check(
      integer(cost.amount, 1) &&
        integer(cost.commodityId, 1) &&
        data.getCommodity(cost.commodityId),
      'Kosten',
    );
  }
  if (i.moduleType !== undefined) check(name(i.moduleType, 100), 'Modul');
  if (i.moduleCategory !== undefined) moduleFile(i.moduleCategory);
  if (i.fabricationCategory !== undefined)
    check(
      ['WEAPONS', 'SHIELDS', 'DRIVE', 'HULL', 'SPECIAL'].includes(
        i.fabricationCategory,
      ),
      'Fertigungskategorie',
    );
  if (i.shipyardType !== null)
    check(
      typeof i.shipyardType === 'string' &&
        Object.hasOwn(SHIPYARD_TYPE_TO_GROUP, i.shipyardType),
      'Slottyp',
    );
  if (i.shipyardGroup !== null)
    check(
      typeof i.shipyardGroup === 'string' &&
        Object.values(SHIPYARD_TYPE_TO_GROUP).includes(i.shipyardGroup),
      'Slotgruppe',
    );
  if (i.allowedShipClassKeys !== undefined)
    check(
      Array.isArray(i.allowedShipClassKeys) &&
        i.allowedShipClassKeys.every((key) => data.getShipClassDefByKey(key)),
      'Schiffsklassen',
    );
  if (i.faction !== undefined)
    check(
      ['GALACTIC_EMPIRE', 'REBEL_ALLIANCE'].includes(i.faction),
      'Fraktion',
    );
  if (i.researchRequirements) {
    check(
      Array.isArray(i.researchRequirements) &&
        i.researchRequirements.length > 1 &&
        i.researchId == null &&
        new Set(i.researchRequirements.map((r) => r.faction)).size ===
          i.researchRequirements.length,
      'Forschungsvoraussetzungen',
    );
    for (const req of i.researchRequirements)
      check(
        data.getTech(req.techId)?.faction === req.faction,
        'Fraktionsforschung',
      );
  }
  if (i.researchId != null)
    check(integer(i.researchId, 1) && data.getTech(i.researchId), 'Forschung');
  if (i.moduleLevel !== null)
    check(integer(i.moduleLevel, 1) && i.moduleLevel <= 10, 'Modulstufe');
  check(
    (i.shipyardType === null) === (i.shipyardGroup === null),
    'Slottyp und Gruppe',
  );
  if (i.moduleType)
    check(i.shipyardType != null && i.moduleLevel != null, 'Einbaubares Modul');
  else
    check(
      i.shipyardType === null &&
        i.shipyardGroup === null &&
        i.moduleLevel === null,
      'Nicht einbaubare Ware',
    );
  for (const n of [i.moduleClass, i.moduleTier, i.energyCost, i.populationCost])
    check(n === undefined || integer(n), 'Fertigungswerte');
  check(
    i.researchRequired == null || name(i.researchRequired, 512),
    'Forschung',
  );
}

export function validateStats(
  s: ShipyardModuleStatsDef,
  data: GameDataService,
) {
  const values =
    'outputCommodityId level upgradeFactor downgradeFactor crew energyCost defaultFactor';
  fields(
    s,
    values +
      ' shipyardType shipyardGroup factionId systemType npcCommodity bound',
  );
  numbers(s, values);
  check(data.getCommodity(s.outputCommodityId), 'Ausgabeware');
  check(s.level >= 1 && s.level <= 10, 'Stufe');
  check(
    s.shipyardType === null ||
      (typeof s.shipyardType === 'string' &&
        Object.hasOwn(SHIPYARD_TYPE_TO_GROUP, s.shipyardType)),
    'Slottyp',
  );
  check(
    s.shipyardGroup === null ||
      (typeof s.shipyardGroup === 'string' &&
        Object.values(SHIPYARD_TYPE_TO_GROUP).includes(s.shipyardGroup)),
    'Slotgruppe',
  );
  check(
    (s.shipyardType === null) === (s.shipyardGroup === null),
    'Slottyp und Gruppe',
  );
  check(s.factionId === null || integer(s.factionId, 1), 'Fraktions-ID');
  check(s.systemType === null || integer(s.systemType), 'Systemtyp');
  for (const flag of [s.npcCommodity, s.bound])
    check(flag === undefined || typeof flag === 'boolean', 'Kennzeichen');
}
