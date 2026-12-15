import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MigrationInterface, QueryRunner } from 'typeorm';
import { readCatalog, saveCatalog } from './support/catalog-relations-v1';

/** Materializes the established paused-building policy without deriving it from new IDs. */
export class ExplicitBuildingRetirement20270102090000 implements MigrationInterface {
  name = 'ExplicitBuildingRetirement1798880400000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE building_defs ADD COLUMN IF NOT EXISTS "isRetired" boolean, ADD COLUMN IF NOT EXISTS "isRetired_present" boolean NOT NULL DEFAULT false');
    const {retiredIds} = JSON.parse(readFileSync(join(__dirname,'support/building-retirement-v1.json'),'utf8')) as {retiredIds:number[]};
    const retired = new Set(retiredIds);
    const doc = await readCatalog(runner.manager,'buildings');
    doc.buildings = (doc.buildings as {id:number;isRetired?:boolean}[]).map(row => ({...row,isRetired:row.isRetired ?? retired.has(row.id)}));
    await saveCatalog(runner.manager,'buildings',doc);
  }
  async down(): Promise<void> {throw new Error('Katalog und Spielstände gemeinsam aus dem gesicherten Stand wiederherstellen');}
}
