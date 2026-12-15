import { check, fields, integer, name, numbers, object } from './editor-fields';
import {
  GameDataService,
  ShipClassYamlDef,
  ShipyardRumpStatsDef,
  RumpCrewPositions,
  ShipyardRumpModuleRulesDef,
} from './game-data.service';
import { MODULE_TYPE_ORDER } from './ship-building-sync';

export type EditorRump = (ShipyardRumpStatsDef | { shipClassKey: string }) & {
  positions: RumpCrewPositions;
  moduleRules: ShipyardRumpModuleRulesDef['moduleRules'];
  fullyLoadedStart: boolean;
};

export function validateRump(r: EditorRump) {
  const stats = 'moduleLevel';
  const common = 'shipClassKey positions moduleRules fullyLoadedStart';
  check(object(r) && name(r.shipClassKey, 64), 'SWU-Klassenschlüssel');
  if ('moduleLevel' in r) {
    fields(r, stats + ' resourceOnly epsCost ' + common);
    numbers(r, stats);
    check(
      r.resourceOnly === undefined || typeof r.resourceOnly === 'boolean',
      'resourceOnly',
    );
    check(r.epsCost == null || integer(r.epsCost), 'epsCost');
  } else fields(r, common);
  check(typeof r.fullyLoadedStart === 'boolean', 'fullyLoadedStart');
  fields(r.positions, 'CAPTAIN COMMAND SECURITY SCIENCE TECHNICAL NAVIGATION');
  for (const n of Object.values(r.positions)) check(integer(n), 'Crewposten');
  fields(r.moduleRules, MODULE_TYPE_ORDER.join(' '));
  for (const rule of Object.values(r.moduleRules)) {
    fields(rule, 'level mandatory min max');
    numbers(rule, 'level mandatory min max');
    check(rule.min <= rule.max && rule.mandatory <= rule.max, 'Modulregel');
  }
}

export function validateClass(c: ShipClassYamlDef, data: GameDataService) {
  const stats =
    'buildTimeTicks cargoCapacity crewMin crewMax hullBase shieldBase epsBase batteryBase reactorBase warpdriveBase evadeBase hitChanceBase sensorRangeBase torpedoStorageBase flightEnergyCost';
  const flags =
    'starterAllowed isNpc isColonizer hiddenInYard fighterYardDesign canTransportPopulation';
  fields(
    c,
    stats +
      ' ' +
      flags +
      ' key name category role buildMode sizeClass factionKey allowedBuildingFunctionIds unlockTechId baseModuleCrew shuttleSlots colonizerTier colonizationBuildingId prestige buildCosts station',
  );
  numbers(c, stats);
  check(name(c.key, 64) && /^[A-Z0-9_]+$/.test(c.key), 'key');
  check(name(c.name, 255) && name(c.role, 64), 'Name oder Rolle');
  check(
    [
      'FIGHTER',
      'FREIGHTER',
      'CORVETTE',
      'FRIGATE',
      'DESTROYER',
      'CRUISER',
      'STATION',
      'ESCAPE_POD',
    ].includes(c.category),
    'category',
  );
  check(c.crewMax >= c.crewMin, 'crewMax');
  for (const key of flags.split(' ')) {
    if (key in c || key === 'starterAllowed' || key === 'isNpc')
      check(typeof Reflect.get(c, key) === 'boolean', key);
  }
  check(c.prestige == null || integer(c.prestige, -2147483648), 'prestige');
  check(c.factionKey == null || name(c.factionKey, 64), 'factionKey');
  for (const n of [c.shuttleSlots, c.baseModuleCrew, c.colonizerTier])
    check(n == null || integer(n), 'Klassenwerte');
  check(
    c.unlockTechId == null ||
      (integer(c.unlockTechId, 1) && data.getTech(c.unlockTechId)),
    'Forschung',
  );
  check(
    c.colonizationBuildingId == null ||
      (integer(c.colonizationBuildingId, 1) &&
        data.getBuilding(c.colonizationBuildingId)),
    'Koloniegebäude',
  );
  check(
    c.allowedBuildingFunctionIds === undefined ||
      Array.isArray(c.allowedBuildingFunctionIds),
    'Werften',
  );
  for (const id of c.allowedBuildingFunctionIds ?? [])
    check(integer(id, 1) && data.getBuildingFunction(id), 'Werft ' + id);
  check(c.buildCosts === undefined || Array.isArray(c.buildCosts), 'Baukosten');
  for (const cost of c.buildCosts ?? []) {
    fields(cost, 'commodityId amount');
    check(
      integer(cost.amount, 1) &&
        integer(cost.commodityId, 1) &&
        data.getCommodity(cost.commodityId),
      'Baukosten',
    );
  }
  if (c.category === 'STATION') {
    const s = c.station;
    check(c.buildMode == null && c.sizeClass == null, 'Station');
    check(s, 'Station');
    fields(s, 'location buildLimit requiredWorkbees dockCapacity specialModuleCommodityIds');
    numbers(s, 'requiredWorkbees dockCapacity');
    check(s.buildLimit == null || integer(s.buildLimit), 'buildLimit');
    check(Array.isArray(s.specialModuleCommodityIds), 'Stationsmodule');
    const moduleIds = new Set<number>();
    for (const id of s.specialModuleCommodityIds) {
      const item = data.getFabricationItemByOutputCommodity(id);
      check(integer(id, 1) && !moduleIds.has(id) && item?.moduleType && item.shipyardType === 'SPECIAL', 'Stationsmodul ' + id);
      moduleIds.add(id);
    }
    check(
      ['EVERYWHERE', 'OVER_SYSTEM', 'INSIDE_SYSTEM', 'OUTSIDE_SYSTEM'].includes(
        s.location,
      ),
      'location',
    );
  } else {
    check(
      !c.station &&
        ['MODULE', 'HULL', 'DROID', 'WRECK'].includes(c.buildMode ?? ''),
      'buildMode',
    );
    check(integer(c.sizeClass) && c.sizeClass <= 6, 'sizeClass');
  }
}

export function validateLayout(
  layout: import('./game-data.service').ShipClassSlotRuleDef,
) {
  fields(layout, 'shipClassKey layoutKey imageKey slots');
  check(name(layout.shipClassKey, 64), 'SWU-Klassenschlüssel');
  check(
    name(layout.layoutKey, 64) && /^[a-z0-9_-]+$/i.test(layout.layoutKey),
    'layoutKey',
  );
  check(
    name(layout.imageKey, 64) && /^[a-z0-9_-]+$/i.test(layout.imageKey),
    'imageKey',
  );
  check(Array.isArray(layout.slots), 'slots');
  const ids = new Set<string>();
  const orders = new Set<number>();
  for (const slot of layout.slots) {
    fields(
      slot,
      'slotId moduleCategory label anchorX anchorY calloutSide order required',
    );
    check(name(slot.slotId, 64) && !ids.has(slot.slotId), 'slotId');
    check(integer(slot.order) && !orders.has(slot.order), 'order');
    check(MODULE_TYPE_ORDER.includes(slot.moduleCategory), 'moduleCategory');
    check(name(slot.label, 128), 'label');
    check(
      ['left', 'right', 'top', 'bottom'].includes(slot.calloutSide),
      'calloutSide',
    );
    check(
      slot.required === undefined || typeof slot.required === 'boolean',
      'required',
    );
    for (const anchor of [slot.anchorX, slot.anchorY])
      check(
        Number.isFinite(anchor) && anchor >= 0 && anchor <= 100,
        'Slot-Position',
      );
    ids.add(slot.slotId);
    orders.add(slot.order);
  }
}

export function validateHangar(
  h: import('./game-data.service').HangarShipDef,
  data: GameDataService,
) {
  fields(
    h,
    'shipClassKey crewRequired hangarCommodityId salvageOnly displayName airfieldFunctionId startEnergyCost startCosts buildEnergyCost buildCosts defaultModuleCommodityIds defaultTorpedoCommodityId defaultTorpedoAmount',
  );
  check(name(h.shipClassKey, 64) && name(h.displayName, 255), 'Hangar');
  numbers(
    h,
    'crewRequired startEnergyCost buildEnergyCost defaultTorpedoAmount',
  );
  check(
    h.salvageOnly === undefined || typeof h.salvageOnly === 'boolean',
    'salvageOnly',
  );
  check(
    integer(h.hangarCommodityId, 1) && data.getCommodity(h.hangarCommodityId),
    'hangarCommodityId',
  );
  check(
    integer(h.airfieldFunctionId, 1) &&
      data.getBuildingFunction(h.airfieldFunctionId),
    'airfieldFunctionId',
  );
  check(
    (h.defaultTorpedoCommodityId === null && h.defaultTorpedoAmount === 0) ||
      (integer(h.defaultTorpedoCommodityId, 1) &&
        data.getTorpedoTypeByCommodity(h.defaultTorpedoCommodityId)),
    'Torpedo',
  );
  for (const list of [h.buildCosts, h.startCosts]) {
    check(Array.isArray(list), 'Hangarkosten');
    for (const cost of list) {
      fields(cost, 'commodityId amount');
      check(
        integer(cost.commodityId, 1) &&
          data.getCommodity(cost.commodityId) &&
          integer(cost.amount, 1),
        'Hangarkosten',
      );
    }
    check(
      new Set(list.map((cost) => cost.commodityId)).size === list.length,
      'Doppelte Hangarkosten',
    );
  }
  check(Array.isArray(h.defaultModuleCommodityIds), 'Standardmodule');
  for (const id of h.defaultModuleCommodityIds)
    check(
      integer(id, 1) &&
        data.getFabricationItemByOutputCommodity(id)?.queueType === 'MODULE',
      'Standardmodul',
    );
}
