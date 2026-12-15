const CATALOG_MIGRATION_DOMAINS = [
  'commodities',
  'trade_torpedoes',
  'buildings',
  'field_rules',
  'upgrades',
  'colonies',
  'research',
  'combat',
];
import { COMMODITY_ID_FIELDS } from './support/fabrication-values-v1';
import { normalizeFabricationRelations } from './support/fabrication-relations-v1';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import {
  catalogCreateSql,
  catalogTables,
  catalogQuote as q,
  saveCatalog,
  type CatalogDocument,
} from './support/catalog-relations-v1';
import { migrateCatalogReferences } from './support/catalog-references-v1';
import { archiveRetiredResearch } from './support/retired-research-v1';
export class CompleteGameDataCatalog20261229090000 implements MigrationInterface {
  name = 'CompleteGameDataCatalog1798534800000';
  async up(runner: QueryRunner): Promise<void> {
    await migrateCatalogReferences(runner);
    const domains = JSON.parse(
      readFileSync(join(__dirname, 'support/catalog-target-v1.json'), 'utf8'),
    ).domains as Record<string, CatalogDocument>;
    await archiveRetiredResearch(runner,(domains.research.technologies as {id:number}[]).map(row=>row.id));
    const surfaceManifest = JSON.parse(
      readFileSync(join(__dirname, 'support/swu-catalog-ids.json'), 'utf8'),
    ).surface.map as Record<string, number>;
    await runner.query(
      'CREATE TABLE surface_type_defs(id integer PRIMARY KEY CHECK(id>0))',
    );
    await runner.query(
      'INSERT INTO surface_type_defs SELECT value::integer FROM jsonb_each_text($1::jsonb)',
      [JSON.stringify(surfaceManifest)],
    );
    for (const domain of CATALOG_MIGRATION_DOMAINS)
      await runner.query(catalogCreateSql(domain));
    for (const domain of CATALOG_MIGRATION_DOMAINS)
      await saveCatalog(runner, domain, domains[domain]);
    // Colonies founded on converted SWU bodies retained the body's display
    // class. Their persisted original class is the explicit catalog reference.
    await runner.query(`UPDATE colonies c SET "colonyClassId"=o."originalClassId"
      FROM celestial_objects o WHERE c."celestialObjectId"=o.id AND c."colonyClassId"=o."classId"
      AND NOT EXISTS (SELECT 1 FROM colony_class_defs d WHERE d."classId"=c."colonyClassId")
      AND EXISTS (SELECT 1 FROM colony_class_defs d WHERE d."classId"=o."originalClassId")`);
    const fk = async (
      table: string,
      column: string,
      target: string,
      targetColumn = 'id',
    ) =>
      runner.query(
        `ALTER TABLE ${q(table)} ADD FOREIGN KEY (${q(column)}) REFERENCES ${q(target)}(${q(targetColumn)}) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED`,
      );
    const commodityFields = new Set([
      'commodityId',
      'mappedCommodityId',
      'lifeStandardCommodityId',
      'primaryEffectCommodityId',
      'secondaryEffectCommodityId',
    ]);
    const buildingFields = new Set([
      'buildingId',
      'buildingsId',
      'fromBuildingId',
      'toBuildingId',
      'alternateBuildingId',
    ]);
    for (const domain of CATALOG_MIGRATION_DOMAINS)
      for (const t of catalogTables(domain))
        for (const c of t.columns.filter((c) => !c.presence)) {
          const leaf = c.path.at(-1);
          if (
            t.path.at(-1) === 'allowedFieldTypes' &&
            c.key === '_value_numeric'
          )
            await fk(t.name, c.key, 'surface_type_defs');
          if (t.path.at(-1) === 'allowedFieldTypes' && c.key === '_value')
            await fk(t.name, c.key, 'field_categories', 'key');
          if (
            (t.name === 'field_build_rules' && leaf === 'type') ||
            leaf === 'fieldtype' ||
            (t.path.at(-1) === 'colonizeableFields' && c.key === '_value')
          )
            await fk(t.name, c.key, 'surface_type_defs');
          if (commodityFields.has(leaf ?? ''))
            await fk(t.name, c.key, 'commodity_defs');
          else if (buildingFields.has(leaf ?? ''))
            await fk(t.name, c.key, 'building_defs');
          else if (leaf === 'shipClassKey')
            await fk(t.name, c.key, 'ship_class_defs', 'key');
          else if (
            ['techId', 'researchId', 'mappedTechId'].includes(leaf ?? '') &&
            c.node.type === 'integer'
          )
            await fk(t.name, c.key, 'tech_defs');
          else if (
            c.key === '_value' &&
            ['techIds'].includes(t.path.at(-1) ?? '')
          )
            await fk(t.name, c.key, 'tech_defs');
          else if (
            c.key === '_value' &&
            ['functions'].includes(t.path.at(-1) ?? '') &&
            t.name !== 'building_function_defs'
          )
            await fk(t.name, c.key, 'building_function_defs');
          else if (c.key === '_value' && t.path.includes('unlocks')) {
            const kind = t.path.at(-1);
            if (kind === 'buildings') await fk(t.name, c.key, 'building_defs');
            if (kind === 'colonyTypes')
              await fk(t.name, c.key, 'colony_class_defs', 'classId');
            if (kind === 'shipClasses')
              await fk(t.name, c.key, 'ship_class_defs', 'key');
            if (kind === 'modules')
              await fk(t.name, c.key, 'module_defs', 'name');
          } else if (
            c.key === '_value' &&
            ['workerBuildingIds', 'housingBuildingIds'].includes(
              t.path.at(-1) ?? '',
            )
          )
            await fk(t.name, c.key, 'building_defs');
        }
    await fk('building_functions', '_mapKey', 'building_defs');
    for (const t of catalogTables('colonies'))
      if (t.path.at(-1) === 'extraPoints')
        await fk(t.name, '_mapKey', 'building_defs');
    await fk('field_category_rules', '_mapKey', 'field_categories', 'key');
    for (const t of catalogTables('field_rules'))
      if (t.path.at(-1) === 'fieldCategory' || t.path.at(-1) === '_items')
        await fk(t.name, '_value', 'field_categories', 'key');
    await runner.query('ALTER TABLE tech_defs ADD UNIQUE (id,faction)');
    for (const domain of CATALOG_MIGRATION_DOMAINS)
      for (const t of catalogTables(domain))
        if (t.path.at(-1) === 'researchRequirements')
          await runner.query(
            `ALTER TABLE ${q(t.name)} ADD FOREIGN KEY ("techId",faction) REFERENCES tech_defs(id,faction) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED`,
          );
    const oldCols: { table: string; column: string; type: string }[] =
      await runner.query(
        `SELECT table_name AS "table",column_name AS "column",udt_name AS "type" FROM information_schema.columns WHERE table_schema=current_schema()`,
      );
    const catalogNames = new Set(
      CATALOG_MIGRATION_DOMAINS.flatMap((domain) =>
        catalogTables(domain).map((t) => t.name),
      ),
    );
    for (const c of oldCols) {
      if (catalogNames.has(c.table)) continue;
      if (
        ['int4', 'int8'].includes(c.type) &&
        COMMODITY_ID_FIELDS.has(c.column)
      )
        await fk(c.table, c.column, 'commodity_defs');
      if (
        ['ship_class_defs', 'ship_class_hangar'].includes(c.table) &&
        c.column === 'airfieldFunctionId'
      )
        await fk(c.table, c.column, 'building_function_defs');
      if (c.column === 'buildingFunctionId' && c.type === 'int4')
        await fk(c.table, c.column, 'building_function_defs');
      if (c.table === 'ship_class_defs' && c.column === 'unlockTechId')
        await fk(c.table, c.column, 'tech_defs');
      if (c.table === 'factions' && c.column === 'startResearchTechId')
        await fk(c.table, c.column, 'tech_defs');
      if (c.table === 'factions' && c.column === 'startBuildingId')
        await fk(c.table, c.column, 'building_defs');
      if (
        c.table === 'ship_class_defs' &&
        c.column === 'colonizationBuildingId'
      )
        await fk(c.table, c.column, 'building_defs');
      if (
        ['colony_fields', 'planet_fields'].includes(c.table) &&
        c.column === 'fieldType'
      ) {
        // Zero denotes an empty field, not a catalog identity. Keep the stored
        // sentinel while enforcing every actual terrain reference.
        await runner.query(`ALTER TABLE ${q(c.table)} ADD "fieldTypeCatalogId" integer GENERATED ALWAYS AS (NULLIF("fieldType",0)) STORED`);
        await fk(c.table, 'fieldTypeCatalogId', 'surface_type_defs');
      }
      if (
        ['colony_fields', 'planet_fields'].includes(c.table) &&
        c.column === 'buildingId'
      )
        await fk(c.table, c.column, 'building_defs');
      if (c.table === 'colony_fields' && c.column === 'terraformingId')
        await fk(c.table, c.column, 'terraforming_defs');
      if (
        [
          'colony_stats',
          'colony_changeable',
          'spacecraft_torpedo_storage',
        ].includes(c.table) &&
        c.column === 'torpedoTypeId'
      )
        await fk(c.table, c.column, 'torpedo_defs');
      if (c.table === 'colonies' && c.column === 'colonyClassId')
        await fk(c.table, c.column, 'colony_class_defs', 'classId');
      if (
        ['research', 'research_reward_grant'].includes(c.table) &&
        ['techId', 'targetTechId'].includes(c.column)
      )
        await fk(c.table, c.column, 'tech_defs');
    }
    await normalizeFabricationRelations(runner);
    await fk('admin_ship_buildplans', 'shipClassId', 'ship_class_defs');
    await runner.query(
      'ALTER TABLE basic_trade_networks ADD UNIQUE ("_value")',
    );
    await fk(
      'basic_trade_rates',
      'networkId',
      'basic_trade_networks',
      '_value',
    );
    // State rows retain quantities, progress, timings and identity; only catalog references change.
  }
  async down(): Promise<void> {
    throw new Error('Restore the catalog and game-state backup as one cohort');
  }
}
