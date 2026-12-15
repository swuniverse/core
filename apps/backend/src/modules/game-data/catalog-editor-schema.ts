import {
  CATALOG_SCHEMAS,
  catalogTables,
  type CatalogDocument,
} from './catalog-sync';
import type { CatalogNode } from '../../database/migrations/support/catalog-relations-v1';
export interface CatalogEditorField {
  key: string;
  label: string;
  type:
    | 'text'
    | 'number'
    | 'boolean'
    | 'select'
    | 'object'
    | 'list'
    | 'map'
    | 'json';
  required?: boolean;
  nullable?: boolean;
  reference?: string;
  options?: { value: string | number; label: string }[];
  fields?: CatalogEditorField[];
  item?: CatalogEditorField;
}
export interface CatalogEditorCollection {
  key: string;
  label: string;
  keyFields: string[];
  orderable: boolean;
  fields: CatalogEditorField[];
}
export interface CatalogEditorSchema {
  domains: {
    key: string;
    label: string;
    collections: CatalogEditorCollection[];
  }[];
  references: Record<string, { value: string | number; label: string }[]>;
}
export const CATALOG_LABELS: Record<string, string> = {
  surfaces: 'Oberflächen und Generatorprofile',
  commodities: 'Waren',
  trade_torpedoes: 'Handel und Torpedos',
  buildings: 'Gebäude',
  field_rules: 'Feldregeln',
  upgrades: 'Ausbau und Terraforming',
  colonies: 'Kolonien',
  research: 'Forschung',
  combat: 'Kampf',
};
const refs: Record<string, string> = {
  commodityId: 'commodities',
  classId: 'colonyClasses', defaultClassId: 'colonyClasses',
  surfaceTypeId: 'surfaceTypes', surfaceBaseField: 'numericTerrainTiles',
  orbitBaseField: 'numericTerrainTiles', undergroundBaseField: 'numericTerrainTiles',
  bonusTypes: 'bonusTypes', fallbackBonusTypes: 'bonusTypes',
  mappedCommodityId: 'commodities',
  lifeStandardCommodityId: 'commodities',
  primaryEffectCommodityId: 'commodities',
  secondaryEffectCommodityId: 'commodities',
  buildingsId: 'buildings',
  buildingId: 'buildings',
  fromBuildingId: 'buildings',
  toBuildingId: 'buildings',
  alternateBuildingId: 'buildings',
  researchId: 'research',
  techId: 'research',
  functions: 'functions',
  techIds: 'research',
  workerBuildingIds: 'buildings',
  housingBuildingIds: 'buildings',
  fieldCategory: 'categories',
  fieldtype: 'surfaceTypes',
  colonizeableFields: 'surfaceTypes',
  allowedFieldTypes: 'allowedFieldTypes',
  fromFieldType: 'fieldTypes',
  toFieldType: 'fieldTypes',
};
function field(
  key: string,
  node: CatalogNode,
  context = '',
): CatalogEditorField {
  const type =
    node.type === 'integer' || node.type === 'number'
      ? 'number'
      : node.type === 'variant'
        ? 'select'
        : node.type;
  const result: CatalogEditorField = {
    key,
    label: key,
    type,
    required: !node.optional,
    nullable: node.nullable,
  };
  if (key === 'isRetired') {result.required = true; result.label = 'Stillgelegt';}
  const reference =
    (context.startsWith('surfaces/') && ['from','to','adjacent','noadjacent'].includes(key) ? 'numericTerrainTiles' : undefined) ??
    (key === 'type' && context === 'field_rules/rules'
      ? 'surfaceTypes'
      : undefined) ??
    refs[key] ??
    (context.endsWith('/unlocks')
      ? {
          buildings: 'buildings',
          shipClasses: 'shipClasses',
          modules: 'modules',
          colonyTypes: 'colonyClasses',
        }[key]
      : undefined);
  if (reference && node.type !== 'list') result.reference = reference;
  if (node.fields)
    result.fields = Object.entries(node.fields).map(([k, n]) =>
      field(k, n, context + '/' + key),
    );
  if (node.item) {
    result.item = field(key, node.item, context);
    if (reference) result.item.reference = reference;
  }
  if (key === 'layer') result.options = ['ORBIT','SURFACE','UNDERGROUND'].map(value => ({value,label:value}));
  if (key === 'faction')
    result.options = ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE', 'SHARED'].map(
      (value) => ({ value, label: value }),
    );
  if (key === 'researchPolicy')
    result.options = [
      { value: 'perBuildingOwnResearch', label: 'Eigene Gebäudeforschung' },
    ];
  return result;
}
export function catalogCollections(domain: string): CatalogEditorCollection[] {
  const collections = Object.entries(CATALOG_SCHEMAS[domain].fields!).map(
    ([key, node]) => {
      const table = catalogTables(domain).find(
        (t) => t.path.length === 1 && t.path[0] === key,
      );
      const keyFields =
        node.type === 'list'
          ? table?.keyFields.length
            ? table.keyFields
            : ['_position']
          : ['key'];
      const fields =
        node.type === 'list'
          ? node.item!.type === 'object'
            ? Object.entries(node.item!.fields!).map(([k, n]) =>
                field(k, n, domain + '/' + key),
              )
            : [field('value', node.item!, domain + '/' + key)]
          : node.type === 'map'
            ? [
                field('key', {
                  type: key === 'buildingFunctions' ? 'integer' : 'text',
                }),
                field('value', node.item!, domain + '/' + key),
              ]
            : [
                field('key', { type: 'text' }),
                ...Object.entries(node.fields!).map(([k, n]) =>
                  field(k, n, domain + '/' + key),
                ),
              ];
      if (domain === 'buildings' && key === 'buildingFunctions') {
        fields[0].reference = 'buildings';
        fields[1].item!.reference = 'functions';
      }
      if (domain === 'field_rules' && key === 'tiles') {
        fields[0].reference = 'terrainTiles';
        fields[1].item!.reference = 'categories';
      }
      if (domain === 'field_rules' && key === 'categories')
        fields[0].reference = 'categories';
      return { key, label: key, keyFields, fields, orderable: node.type === 'list' };
    },
  );
  if (domain === 'field_rules')
    collections.push({
      key: 'surfaceTypes',
      label: 'Numerische Feldtypen',
      keyFields: ['id'], orderable: false,
      fields: [field('id', { type: 'integer' })],
    });
  if (domain === 'research')
    collections.push({
      key: 'roots',
      label: 'Forschungswurzeln',
      keyFields: ['faction'], orderable: false,
      fields: [
        field('faction', { type: 'text' }),
        field('techIds', { type: 'list', item: { type: 'integer' } }),
      ],
    });
  return collections;
}
export function catalogEntries(
  domain: string,
  collection: string,
  doc: CatalogDocument,
): Record<string, unknown>[] {
  if (domain === 'field_rules' && collection === 'surfaceTypes')
    return doc.surfaceTypes as Record<string, unknown>[];
  if (domain === 'research' && collection === 'roots')
    return doc.roots as Record<string, unknown>[];
  const node = CATALOG_SCHEMAS[domain]?.fields?.[collection];
  if (!node) throw new Error('Unbekannte Sammlung');
  const value = doc[collection];
  if (node.type === 'list')
    return (value as unknown[]).map((v, index) =>
      node.item!.type === 'object'
        ? {
            ...(v as object),
            ...(catalogCollections(domain).find((c) => c.key === collection)!
              .keyFields[0] === '_position'
              ? { _position: index }
              : {}),
          }
        : { _position: index, value: v },
    );
  if (node.type === 'map')
    return Object.entries(value as object).map(([key, value]) => ({
      key: collection === 'buildingFunctions' ? Number(key) : key,
      value,
    }));
  return [{ key: collection, ...(value as object) }];
}
export function replaceCatalogEntries(
  domain: string,
  collection: string,
  doc: CatalogDocument,
  entries: Record<string, unknown>[],
): void {
  if (domain === 'field_rules' && collection === 'surfaceTypes') {
    doc.surfaceTypes = entries;
    return;
  }
  if (domain === 'research' && collection === 'roots') {
    doc.roots = entries;
    return;
  }
  const node = CATALOG_SCHEMAS[domain].fields![collection];
  if (node.type === 'list')
    doc[collection] = entries.map(({ _position, ...row }) =>
      node.item!.type === 'object' ? row : row.value,
    );
  else if (node.type === 'map')
    doc[collection] = Object.fromEntries(
      entries.map((row) => [String(row.key), row.value]),
    );
  else {
    if (entries.length !== 1 || entries[0].key !== collection)
      throw new Error('Pflichtprofil darf nicht gelöscht werden');
    const { key, ...row } = entries[0];
    doc[collection] = row;
  }
}
export function catalogEditorSchema(
  docs: Record<string, CatalogDocument>,
): CatalogEditorSchema {
  const references: CatalogEditorSchema['references'] = {};
  for (const [name, domain, collection, id] of [
    ['commodities', 'commodities', 'commodities', 'id'],
    ['buildings', 'buildings', 'buildings', 'id'],
    ['functions', 'buildings', 'functions', 'id'],
    ['research', 'research', 'technologies', 'id'],
    ['colonyClasses', 'colonies', 'classes', 'classId'],
    ['categories', 'field_rules', 'categoryDefs', 'key'],
  ])
    references[name] = (
      (docs[domain]?.[collection] as Record<string, unknown>[]) ?? []
    ).map((row) => ({
      value: row[id] as number | string,
      label: String(row.name ?? row.key ?? row[id]),
    }));
  references.surfaceTypes = (
    (docs.field_rules?.surfaceTypes as { id: number }[]) ?? []
  ).map((row) => ({ value: row.id, label: String(row.id) }));
  references.allowedFieldTypes = [
    ...references.surfaceTypes,
    ...references.categories,
  ];
  references.numericTerrainTiles = (docs.surfaces?.tiles as {numericId:number|null;key:string}[] ?? []).filter(row => row.numericId !== null).map(row => ({value:row.numericId!,label:row.key}));
  references.bonusTypes = (docs.surfaces?.bonuses as {type:string}[] ?? []).map(row => ({value:row.type,label:row.type}));
  const fields = new Set<string>([
    ...(docs.surfaces?.tiles as {key:string}[] ?? []).map(row => row.key),
    ...references.surfaceTypes.map((row) => String(row.value)),
    ...Object.keys((docs.field_rules?.tiles as object) ?? {}),
  ]);
  references.fieldTypes = [...fields].map((value) => ({ value, label: value }));
  references.terrainTiles = Object.keys(
    (docs.field_rules?.tiles as object) ?? {},
  ).map((value) => ({ value, label: value }));
  return {
    domains: Object.keys(CATALOG_SCHEMAS).map((key) => ({
      key,
      label: CATALOG_LABELS[key],
      collections: catalogCollections(key),
    })),
    references,
  };
}
