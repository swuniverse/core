/** Frozen rules used only to materialize the pre-02g5 gameplay values. */
export function legacyFabricationType(item: Record<string, any>): string | null { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (item.shipyardType != null) return item.shipyardType;
  const category = item.fabricationCategory ?? item.moduleCategory;
  const name = `${item.displayName ?? ''} ${item.moduleType ?? ''}`;
  if (category === 'WEAPONS') return /Torpedorampe|Torpedo-Werfer|Protonenraketen-System/.test(name) ? 'TORPEDO_BANK' : 'ENERGY_WEAPON';
  if (category === 'SHIELDS') return 'SHIELDS';
  if (category === 'DRIVE') {
    if (item.moduleCategory === 'HYPERDRIVE') return 'HYPERDRIVE';
    if (item.moduleCategory === 'SUBLIGHT_ENGINE') return 'SUBLIGHT_DRIVE';
    if (name.includes('Hypermaterie-Reaktor')) return 'REACTOR';
    if (name.includes('Hyperantrieb')) return 'HYPERDRIVE';
    if (name.includes('Ionenantrieb')) return 'SUBLIGHT_DRIVE';
    return null;
  }
  if (item.moduleCategory === 'HULL' || name.includes('Panzerung')) return 'HULL';
  if (item.moduleCategory === 'SENSORS' || name.includes('Sensor')) return 'SENSORS';
  if (item.moduleCategory === 'COMPUTER' || name.includes('Astromechdroide')) return 'COMPUTER';
  if (name.includes('Energieverteiler')) return 'EPS';
  return item.moduleCategory === 'SPECIAL' ? 'SPECIAL' : null;
}

export const LEGACY_FABRICATION_GROUPS: Record<string, string> = {
  HULL: 'DEFENSE_SYSTEMS', SHIELDS: 'DEFENSE_SYSTEMS',
  ENERGY_WEAPON: 'OFFENSE_SYSTEMS', TORPEDO_BANK: 'OFFENSE_SYSTEMS',
  COMPUTER: 'CORE_SYSTEMS', SUBLIGHT_DRIVE: 'CORE_SYSTEMS', SENSORS: 'CORE_SYSTEMS',
  HYPERDRIVE: 'CORE_SYSTEMS', REACTOR: 'CORE_SYSTEMS', EPS: 'CORE_SYSTEMS', SPECIAL: 'CORE_SYSTEMS',
};

export const FABRICATION_SOURCE_FIELDS = [
  'stuModuleId', 'stuName', 'stuSourceCommodityId', 'stuSourceTechId', 'stuRawName',
  'source', 'costSource', 'durationSource',
];

export const COMMODITY_ID_FIELDS = new Set([
  'commodityId', 'outputCommodityId', 'mappedCommodityId', 'sourceCommodityId',
  'hangarCommodityId', 'defaultTorpedoCommodityId', 'shuttleCommodityId',
  'wantedCommodityId', 'offeredCommodityId', 'wantCommodityId', 'giveCommodityId',
  'takeCommodityId', 'resourceCommodityId',
]);
export const COMMODITY_ID_ARRAY_FIELDS = new Set([
  'commodityIds', 'moduleCommodityIds', 'defaultModuleCommodityIds',
  'constructionModuleCommodityIds', 'returnedModuleCommodityIds', 'consumedModuleCommodityIds',
  'allowedCommodityIds',
]);
const COMMODITY_DICTIONARIES = new Set(['storageAmounts', 'commodityAmounts', 'costsByCommodity']);

/** Only typed commodity references change; text, amounts and other object IDs stay intact. */
export function remapCommodityJson(value: unknown, map: Record<string, number>, field = ''): unknown {
  const id = (entry: unknown) => {
    const target = (typeof entry === 'number' || typeof entry === 'string') ? map[String(entry)] : undefined;
    return target === undefined ? entry : typeof entry === 'string' ? String(target) : target;
  };
  if (COMMODITY_ID_FIELDS.has(field)) return id(value);
  if (Array.isArray(value)) {
    return value.map(entry => COMMODITY_ID_ARRAY_FIELDS.has(field) ? id(entry) : remapCommodityJson(entry, map));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
      COMMODITY_DICTIONARIES.has(field) && map[key] !== undefined ? String(map[key]) : key,
      remapCommodityJson(entry, map, key),
    ]));
  }
  return value;
}
