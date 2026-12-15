import catalogSchema from './catalog-schema-v1.json';
import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';

export interface CatalogNode {
  type:
    | 'object'
    | 'list'
    | 'map'
    | 'text'
    | 'integer'
    | 'number'
    | 'boolean'
    | 'variant';
  fields?: Record<string, CatalogNode>;
  item?: CatalogNode;
  optional?: boolean;
  nullable?: boolean;
}
export type CatalogDocument = Record<string, unknown>;
export const CATALOG_SCHEMAS = catalogSchema as Record<string, CatalogNode>;
export const catalogQuote = (name: string) => `"${name.replaceAll('"', '""')}"`;
export interface CatalogColumn {
  key: string;
  path: string[];
  node: CatalogNode;
  presence?: 'present' | 'nonnull';
}
export interface CatalogTable {
  name: string;
  path: string[];
  node: CatalogNode;
  parent?: CatalogTable;
  fieldPath: string[];
  columns: CatalogColumn[];
  collection?: 'list' | 'map';
  keyFields: string[];
}
const names: Record<string, string> = {
  'surfaces/tiles': 'terrain_tile_defs', 'surfaces/profiles': 'surface_generation_profiles',
  'surfaces/bonuses': 'surface_generation_bonuses', 'surfaces/archetypeMappings': 'surface_archetype_mappings',
  'commodities/commodities': 'commodity_defs',
  'trade_torpedoes/trade/networks': 'basic_trade_networks',
  'trade_torpedoes/trade/commodities': 'basic_trade_defs',
  'trade_torpedoes/torpedoes': 'torpedo_defs',
  'buildings/buildings': 'building_defs',
  'buildings/functions': 'building_function_defs',
  'buildings/buildingFunctions': 'building_functions',
  'field_rules/rules': 'field_build_rules',
  'field_rules/categories': 'field_category_rules',
  'field_rules/tiles': 'field_tile_categories',
  'field_rules/categoryDefs': 'field_categories',
  'upgrades/upgrades': 'building_upgrades',
  'upgrades/terraforming': 'terraforming_defs',
  'colonies/classes': 'colony_class_defs',
  'colonies/resources': 'colony_letter_resources',
  'research/technologies': 'tech_defs',
  'combat/modifiers': 'weapon_shield_modifiers',
};
const identity: Record<string, string[]> = {
  terrain_tile_defs: ['key'], surface_generation_profiles: ['classId'], surface_generation_bonuses: ['type'], surface_archetype_mappings: ['classId'],
  commodity_defs: ['id'],
  basic_trade_defs: ['commodityId'],
  torpedo_defs: ['id'],
  building_defs: ['id'],
  building_function_defs: ['id'],
  field_build_rules: ['id'],
  field_categories: ['key'],
  building_upgrades: ['id'],
  terraforming_defs: ['id'],
  colony_class_defs: ['classId'],
  tech_defs: ['id'],
  weapon_shield_modifiers: ['weaponFamily', 'shieldFamily'],
};
const sqlType = (node: CatalogNode) =>
  node.type === 'integer'
    ? 'integer'
    : node.type === 'number'
      ? 'double precision'
      : node.type === 'boolean'
        ? 'boolean'
        : 'text';
const flatten = (
  node: CatalogNode,
  path: string[],
  columns: CatalogColumn[],
) => {
  if (node.optional)
    columns.push({
      key: `${path.join('_') || '_value'}_present`,
      path,
      node,
      presence: 'present',
    });
  if (node.nullable)
    columns.push({
      key: `${path.join('_') || '_value'}_nonnull`,
      path,
      node,
      presence: 'nonnull',
    });
  if (node.type === 'object')
    for (const [key, child] of Object.entries(node.fields ?? {}))
      flatten(child, [...path, key], columns);
  else if (node.type !== 'list' && node.type !== 'map') {
    columns.push({ key: path.join('_') || '_value', path, node });
    if (node.type === 'variant')
      columns.push({
        key: `${path.join('_') || '_value'}_numeric`,
        path,
        node: { type: 'integer' },
      });
  }
};
export function catalogTables(domain: string): CatalogTable[] {
  const result: CatalogTable[] = [];
  const add = (
    node: CatalogNode,
    path: string[],
    parent?: CatalogTable,
    fieldPath: string[] = [],
    collection?: 'list' | 'map',
  ) => {
    const full = [domain, ...path].join('/');
    const name = names[full] ?? `catalog_${domain}_${path.join('_') || 'root'}`;
    const table: CatalogTable = {
      name:
        name.length > 55
          ? name.slice(0, 43) +
            '_' +
            createHash('sha256').update(name).digest('hex').slice(0, 10)
          : name,
      path,
      node,
      parent,
      fieldPath,
      columns: [],
      collection,
      keyFields: identity[names[full]] ?? [],
    };
    flatten(node, [], table.columns);
    result.push(table);
    const children = (n: CatalogNode, field: string[], absolute: string[]) => {
      if (n.type === 'object')
        for (const [key, child] of Object.entries(n.fields ?? {}))
          children(child, [...field, key], [...absolute, key]);
      else if (n.type === 'list' || n.type === 'map')
        add(
          n.item!,
          field.length ? absolute : [...absolute, '_items'],
          table,
          field,
          n.type,
        );
    };
    children(node, [], path);
  };
  add(CATALOG_SCHEMAS[domain], []);
  return result;
}
export function catalogCreateSql(domain: string): string {
  return catalogTables(domain)
    .map((t) => {
      const fields = [
        `"_key" text PRIMARY KEY`,
        `"_position" integer NOT NULL CHECK ("_position">=0)`,
      ];
      if (t.parent)
        fields.push(
          `"_parent" text NOT NULL REFERENCES ${catalogQuote(t.parent.name)}("_key") ON DELETE CASCADE`,
        );
      if (t.collection === 'map')
        fields.push(
          `"_mapKey" ${t.name === 'building_functions' || t.path.at(-1) === 'extraPoints' ? 'integer' : 'text'} NOT NULL`,
        );
      for (const c of t.columns)
        fields.push(
          `${catalogQuote(c.key)} ${c.presence ? 'boolean NOT NULL' : sqlType(c.node)}`,
        );
      if (t.keyFields.length)
        fields.push(`UNIQUE (${t.keyFields.map(catalogQuote).join(',')})`);
      if (t.name === 'torpedo_defs') fields.push('UNIQUE ("commodityId")');
      return `CREATE TABLE ${catalogQuote(t.name)} (${fields.join(',')});`;
    })
    .join('\n');
}
const at = (value: unknown, path: string[]): unknown =>
  path.reduce(
    (v, key) => (v && typeof v === 'object' ? Reflect.get(v, key) : undefined),
    value,
  );
function set(
  value: Record<string, unknown>,
  path: string[],
  entry: unknown,
): void {
  let current = value;
  for (const key of path.slice(0, -1)) {
    if (!current[key]) current[key] = {};
    current = current[key] as Record<string, unknown>;
  }
  current[path.at(-1)!] = entry;
}
function isValid(node: CatalogNode, value: unknown): boolean {
  if (value === undefined) return !!node.optional;
  if (value === null) return !!node.nullable;
  if (node.type === 'object')
    return (
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => Object.hasOwn(node.fields!, k)) &&
      Object.entries(node.fields!).every(([k, n]) =>
        isValid(n, Reflect.get(value, k)),
      )
    );
  if (node.type === 'list')
    return Array.isArray(value) && value.every((v) => isValid(node.item!, v));
  if (node.type === 'map')
    return (
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((v) => isValid(node.item!, v))
    );
  if (node.type === 'variant')
    return typeof value === 'string' || Number.isSafeInteger(value) && Number(value)>=-2147483648 && Number(value)<=2147483647;
  if (node.type === 'integer') return Number.isSafeInteger(value) && Number(value)>=-2147483648 && Number(value)<=2147483647;
  if (node.type === 'number')
    return typeof value === 'number' && Number.isFinite(value);
  return typeof value === (node.type === 'text' ? 'string' : 'boolean');
}
export function validateCatalog(
  domain: string,
  doc: unknown,
): asserts doc is CatalogDocument {
  const inspect = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(inspect);
      return;
    }
    if (value && typeof value === 'object') {
      const row = value as Record<string, unknown>;
      const refs = row.researchRequirements as
        { faction: string }[] | undefined;
      if (
        refs &&
        (refs.length < 2 ||
          row.researchId != null ||
          new Set(refs.map((r) => r.faction)).size !== refs.length)
      )
        throw new Error(
          'Forschung muss je Fraktion genau eine eindeutige Voraussetzung speichern',
        );
      Object.values(row).forEach(inspect);
    }
  };
  inspect(doc);
  const schema = CATALOG_SCHEMAS[domain];
  if (!schema || !isValid(schema, doc))
    throw new Error(`Ungültige explizite Spieldaten: ${domain}`);
  for (const t of catalogTables(domain).filter(
    (t) =>
      t.collection === 'map' &&
      (t.name === 'building_functions' || t.path.at(-1) === 'extraPoints'),
  ))
    if (
      Object.keys((at(doc, t.path) as object) ?? {}).some(
        (key) => !/^\d+$/.test(key) || Number(key) <= 0,
      )
    )
      throw new Error(`Ungültiger Beziehungsschlüssel: ${t.name}`);
  for (const t of catalogTables(domain).filter((t) => t.keyFields.length)) {
    const rows = at(doc, t.path) as Record<string, unknown>[];
    const keys = rows.map((row) =>
      JSON.stringify(t.keyFields.map((k) => row[k])),
    );
    if (new Set(keys).size !== keys.length)
      throw new Error(`Doppelter Schlüssel: ${t.name}`);
    for (const row of rows)
      for (const field of t.keyFields)
        if (
          t.columns.find((c) => c.key === field)?.node.type === 'integer' &&
          Number(row[field]) <= 0
        )
          throw new Error(`Ungültige ID: ${t.name}.${field}`);
  }
}
export async function saveCatalog(
  manager: Pick<EntityManager, 'query'>,
  domain: string,
  doc: CatalogDocument,
): Promise<void> {
  validateCatalog(domain, doc);
  const tables = catalogTables(domain),
    stored = new Map<string, Record<string, unknown>[]>();
  for (const t of tables) {
    const values: {
      key: string;
      parent?: string;
      position: number;
      mapKey?: string;
      value: unknown;
    }[] = [];
    if (!t.parent) values.push({ key: 'root', position: 0, value: doc });
    else
      for (const parent of stored.get(t.parent.name)!) {
        const content = at(parent._source, t.fieldPath);
        const entries =
          t.collection === 'map'
            ? Object.entries((content ?? {}) as object)
            : ((content ?? []) as unknown[]);
        for (const [position, entry] of entries.entries()) {
          const [mapKey, value] =
            t.collection === 'map'
              ? (entry as [string, unknown])
              : [undefined, entry];
          const identity = t.keyFields.length
            ? t.keyFields.map((k) => Reflect.get(value as object, k))
            : (mapKey ?? position);
          values.push({
            key: JSON.stringify([parent._key, identity]),
            parent: String(parent._key),
            position,
            mapKey,
            value,
          });
        }
      }
    const rows = values.map((v) => {
      const row: Record<string, unknown> = {
        _key: v.key,
        _position: v.position,
        _source: v.value,
      };
      if (t.parent) row._parent = v.parent;
      if (t.collection === 'map')
        row._mapKey =
          t.name === 'building_functions' || t.path.at(-1) === 'extraPoints'
            ? Number(v.mapKey)
            : v.mapKey;
      for (const c of t.columns) {
        const value = at(v.value, c.path);
        row[c.key] = c.presence
          ? c.presence === 'present'
            ? value !== undefined
            : value !== null && value !== undefined
          : c.key.endsWith('_numeric') && c.node.type === 'integer'
            ? typeof value === 'number'
              ? value
              : null
            : c.node.type === 'variant' && value !== undefined
              ? typeof value === 'number'
                ? null
                : String(value)
              : (value ?? null);
      }
      return row;
    });
    stored.set(t.name, rows);
    if (rows.length) {
      const cols = Object.keys(rows[0]).filter((k) => k !== '_source'),
        all = cols.map(catalogQuote).join(',');
      await manager.query(
        `INSERT INTO ${catalogQuote(t.name)} AS current (${all}) SELECT ${all} FROM jsonb_populate_recordset(NULL::${catalogQuote(t.name)},$1::jsonb) ON CONFLICT ("_key") DO UPDATE SET ${cols
          .filter((k) => k !== '_key')
          .map((k) => `${catalogQuote(k)}=EXCLUDED.${catalogQuote(k)}`)
          .join(
            ',',
          )} WHERE to_jsonb(current) IS DISTINCT FROM to_jsonb(EXCLUDED)`,
        [JSON.stringify(rows.map(({ _source, ...row }) => row))],
      );
    }
  }
  // Child lists replace their own membership; referenced definitions are protected by RESTRICT.
  for (const t of [...tables].reverse())
    await manager.query(
      `DELETE FROM ${catalogQuote(t.name)} WHERE NOT ("_key"=ANY($1::text[]))`,
      [stored.get(t.name)!.map((r) => r._key)],
    );
}
export async function readCatalog(
  manager: Pick<EntityManager, 'query'>,
  domain: string,
): Promise<CatalogDocument> {
  const tables = catalogTables(domain),
    decoded = new Map<string, Map<string, unknown>>();
  const all = new Map<string, Record<string, unknown>[]>();
  for (const table of tables)
    all.set(
      table.name,
      await manager.query(
        `SELECT * FROM ${catalogQuote(table.name)} ORDER BY "_position"`,
      ),
    );
  const childrenByParent = new Map<string, Map<string, Record<string, unknown>[]>>();
  for (const table of tables) {
    const grouped = new Map<string, Record<string, unknown>[]>();
    for (const row of all.get(table.name)!) {
      const parent = String(row._parent);
      const siblings = grouped.get(parent);
      if (siblings) siblings.push(row); else grouped.set(parent, [row]);
    }
    childrenByParent.set(table.name, grouped);
  }
  for (const t of [...tables].reverse()) {
    const objects = new Map<string, unknown>();
    for (const row of all.get(t.name)!) {
      let value: unknown =
        t.node.type === 'object'
          ? {}
          : t.node.type === 'list'
            ? []
            : t.node.type === 'map'
              ? {}
              : row._value;
      if (t.node.type === 'variant' && row._value_numeric !== null)
        value = Number(row._value_numeric);
      if (t.node.type === 'object')
        for (const c of t.columns.filter(
          (c) => !c.presence && !c.key.endsWith('_numeric'),
        )) {
          const parentPresence = t.columns.filter(
            (p) =>
              p.presence &&
              p.path.length <= c.path.length &&
              p.path.every((k, i) => k === c.path[i]),
          );
          if (
            parentPresence.some((p) => !row[p.key] && p.presence === 'present')
          )
            continue;
          if (parentPresence.some((p) => !row[p.key])) {
            const p = parentPresence.find((p) => !row[p.key])!;
            set(
              value as Record<string, unknown>,
              p.path,
              p.presence === 'nonnull' ? null : undefined,
            );
            continue;
          }
          set(
            value as Record<string, unknown>,
            c.path,
            c.node.type === 'variant' && row[c.key + '_numeric'] !== null
              ? Number(row[c.key + '_numeric'])
              : row[c.key],
          );
        }
      for (const child of tables.filter((child) => child.parent === t)) {
        const flags = t.columns.filter(
          (c) =>
            c.presence &&
            c.path.length <= child.fieldPath.length &&
            c.path.every((k, i) => k === child.fieldPath[i]),
        );
        if (flags.some((c) => !row[c.key])) {
          if (!flags.some((c) => c.presence === 'present' && !row[c.key]))
            set(
              value as Record<string, unknown>,
              flags.find((c) => !row[c.key])!.path,
              null,
            );
          continue;
        }
        const children = childrenByParent.get(child.name)!.get(String(row._key)) ?? [];
        const content =
          child.collection === 'map'
            ? Object.fromEntries(
                children.map((r) => [
                  String(r._mapKey),
                  decoded.get(child.name)!.get(String(r._key)),
                ]),
              )
            : children.map((r) => decoded.get(child.name)!.get(String(r._key)));
        if (child.fieldPath.length)
          set(value as Record<string, unknown>, child.fieldPath, content);
        else value = content;
      }
      objects.set(String(row._key), value);
    }
    decoded.set(t.name, objects);
  }
  const doc = decoded.get(tables[0].name)!.get('root');
  if (!doc)
    throw new Error(
      `Spieldaten ${domain} fehlen. Datenbankmigration und Seed prüfen.`,
    );
  validateCatalog(domain, doc);
  return doc;
}
