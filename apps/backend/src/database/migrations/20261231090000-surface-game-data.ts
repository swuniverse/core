import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import { catalogCreateSql, catalogTables, catalogQuote, saveCatalog, type CatalogDocument } from './support/catalog-relations-v1';

/** Explicit terrain metadata replaces tile-ID arithmetic and file-backed generation profiles. */
export class SurfaceGameData20261231090000 implements MigrationInterface {
  name = 'SurfaceGameData1798707600000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(catalogCreateSql('surfaces'));
    const data = JSON.parse(readFileSync(join(__dirname, 'support/surface-values-v1.json'), 'utf8')) as CatalogDocument;
    await saveCatalog(runner.manager, 'surfaces', data);
    await runner.query('ALTER TABLE terrain_tile_defs ADD UNIQUE("numericId")');
    const fk = async (table: string, column: string, target: string, targetColumn: string) => {
      await runner.query(`ALTER TABLE ${catalogQuote(table)} ADD FOREIGN KEY (${catalogQuote(column)}) REFERENCES ${catalogQuote(target)}(${catalogQuote(targetColumn)}) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED`);
    };
    await fk('terrain_tile_defs','surfaceTypeId','surface_type_defs','id');
    for (const table of catalogTables('surfaces')) {
      for (const column of table.columns.filter(c => !c.presence)) {
        if (column.key === 'classId' || column.key === 'settings_defaultClassId')
          await fk(table.name, column.key, 'colony_class_defs', 'classId');
        if (['surfaceBaseField','orbitBaseField','undergroundBaseField'].includes(column.key) || ['from','to','adjacent','noadjacent'].includes(table.path.at(-1)!) && column.key === '_value') {
          const ref = `${column.key}_terrainRef`;
          await runner.query(`ALTER TABLE ${catalogQuote(table.name)} ADD ${catalogQuote(ref)} integer GENERATED ALWAYS AS (NULLIF(${catalogQuote(column.key)},0)) STORED`);
          await fk(table.name,ref,'terrain_tile_defs','numericId');
        }
      }
    }
    await runner.query('ALTER TABLE planet_fields ADD "terrainTileKey" text GENERATED ALWAYS AS (NULLIF("terrainTileId",0)::text) STORED');
    await fk('planet_fields','terrainTileKey','terrain_tile_defs','key');
  }
  async down(): Promise<void> {
    throw new Error('DB-Katalog und Spielstände zusammen aus dem gesicherten Stand wiederherstellen');
  }
}
