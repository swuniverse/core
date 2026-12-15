import { SurfaceCatalog, type SurfaceCatalogDocument } from './surface-catalog';
import { upsert } from './game-data-upsert';
import type { EntityManager } from 'typeorm';
import type { GameDataDomainSync } from './game-data-sync';
import {
  CATALOG_SCHEMAS,
  catalogTables,
  readCatalog,
  saveCatalog,
  type CatalogDocument,
} from '../../database/migrations/support/catalog-relations-v1';
import { writeGameDataYaml } from './game-data-yaml';
export { CATALOG_SCHEMAS, catalogTables, readCatalog, saveCatalog };
export type { CatalogDocument };
function codec(domain: string): GameDataDomainSync<CatalogDocument> {
  return {
    domain,
    tables: catalogTables(domain).map((t) => t.name),
    import: (m, data) => saveCatalog(m, domain, data),
    read: (m) => readCatalog(m, domain),
    async export(root, data) {
      writeGameDataYaml(root, `catalog/${domain}.yaml`, data);
    },
  };
}
export const commoditiesSync = codec('commodities');
export const tradeTorpedoesSync = codec('trade_torpedoes');
export const buildingsSync = codec('buildings');
const fieldRulesCatalogSync = codec('field_rules');
export const fieldRulesSync: GameDataDomainSync<CatalogDocument> = {
  ...fieldRulesCatalogSync,
  tables: [...fieldRulesCatalogSync.tables, 'surface_type_defs'],
  async read(m) {
    return {
      ...(await fieldRulesCatalogSync.read(m)),
      surfaceTypes: await m.query(
        'SELECT id FROM surface_type_defs ORDER BY id',
      ),
    };
  },
  async import(m, data) {
    const { surfaceTypes, ...doc } = data;
    if (!Array.isArray(surfaceTypes)) throw new Error('Feldtypen fehlen');
    await m.query(
      'INSERT INTO surface_type_defs SELECT * FROM jsonb_populate_recordset(NULL::surface_type_defs,$1::jsonb) ON CONFLICT(id) DO NOTHING',
      [JSON.stringify(surfaceTypes)],
    );
    await fieldRulesCatalogSync.import(m, doc);
    await m.query('DELETE FROM surface_type_defs WHERE id<>ALL($1::int[])', [
      (surfaceTypes as { id: number }[]).map((r) => r.id),
    ]);
  },
};
export const upgradesSync = codec('upgrades');
export const coloniesSync = codec('colonies');
const researchCatalogSync = codec('research');
export const researchSync: GameDataDomainSync<CatalogDocument> = {
  ...researchCatalogSync,
  tables: [...researchCatalogSync.tables, 'tech_roots', 'tech_root_profiles'],
  async read(m) {
    const doc = await researchCatalogSync.read(m);
    const rows: { faction: string; techId: number }[] = await m.query(
      'SELECT faction,"techId" FROM tech_roots ORDER BY faction,position',
    );
    const profiles: { faction: string }[] = await m.query(
      'SELECT faction FROM tech_root_profiles ORDER BY faction',
    );
    const roots = new Map<string, number[]>(
      profiles.map((row) => [row.faction, []]),
    );
    for (const row of rows)
      roots.set(row.faction, [...(roots.get(row.faction) ?? []), row.techId]);
    return {
      ...doc,
      roots: [...roots].map(([faction, techIds]) => ({ faction, techIds })),
    };
  },
  async import(m, data) {
    const { roots, ...doc } = data;
    await researchCatalogSync.import(m, doc);
    if (!Array.isArray(roots)) throw new Error('Forschungswurzeln fehlen');
    const profiles = roots as { faction: string; techIds: number[] }[];
    await m.query(
      'INSERT INTO tech_root_profiles SELECT faction FROM jsonb_to_recordset($1::jsonb) AS r(faction text) ON CONFLICT(faction) DO NOTHING',
      [JSON.stringify(profiles)],
    );
    const rows = profiles.flatMap((row) =>
      row.techIds.map((techId, position) => ({
        faction: row.faction,
        position,
        techId,
      })),
    );
    await upsert(m, 'tech_roots', ['faction', 'position'], ['techId'], rows);
    await m.query(
      'DELETE FROM tech_roots t WHERE NOT EXISTS (SELECT 1 FROM jsonb_to_recordset($1::jsonb) AS r(faction text,position int) WHERE t.faction=r.faction AND t.position=r.position)',
      [JSON.stringify(rows)],
    );
    await m.query(
      'DELETE FROM tech_root_profiles WHERE faction<>ALL($1::text[])',
      [profiles.map((row) => row.faction)],
    );
  },
};
const surfacesCatalogSync = codec('surfaces');
export const surfacesSync: GameDataDomainSync<CatalogDocument> = {...surfacesCatalogSync, async import(m, data) {
  new SurfaceCatalog(data as unknown as SurfaceCatalogDocument);
  await surfacesCatalogSync.import(m, data);
}};
export const combatSync = codec('combat');
export const CATALOG_SYNCS = [
  surfacesSync,
  commoditiesSync,
  tradeTorpedoesSync,
  buildingsSync,
  fieldRulesSync,
  upgradesSync,
  coloniesSync,
  researchSync,
  combatSync,
];
export async function loadCatalogDocs(manager: EntityManager, domain: string) {
  return readCatalog(manager, domain);
}
