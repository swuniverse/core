import { MigrationInterface, QueryRunner } from 'typeorm';

const JSON_COLUMNS: Array<[table: string, column: string]> = [
  ['colony_ship_buildplans', 'moduleTypes'],
  ['colony_ship_build_queue', 'moduleTypes'],
  ['colony_ship_build_queue', 'buildSnapshot'],
  ['colony_ship_build_queue', 'retrofitSnapshot'],
  ['fabrication_items', 'options'],
];

const ITEM_KEY = 'module.special.hyperraumfeldscanner';

/** The Hyperraumfeldscanner module (fabricated as Hyperraumscanner) now carries its STU name Subraumfeldsensoren. */
export class RenameSubspaceScannerModule20261224090000 implements MigrationInterface {
  name = 'RenameSubspaceScannerModule1798102800000';

  async up(runner: QueryRunner): Promise<void> {
    await this.rename(runner, 'Hyperraumfeldscanner', 'Subraumfeldsensoren');
    await this.renameItem(runner, 'Subraumfeldsensoren');
  }

  async down(runner: QueryRunner): Promise<void> {
    await this.rename(runner, 'Subraumfeldsensoren', 'Hyperraumfeldscanner');
    await this.renameItem(runner, 'Hyperraumscanner');
  }

  private async renameItem(runner: QueryRunner, displayName: string): Promise<void> {
    await runner.query(`UPDATE "fabrication_items" SET "displayName" = $2 WHERE "itemKey" = $1`, [ITEM_KEY, displayName]);
  }

  private async rename(runner: QueryRunner, from: string, to: string): Promise<void> {
    // fabrication_items."moduleType" references module_defs.name without ON UPDATE CASCADE:
    // copy the definition, repoint the items, then drop the old row.
    await runner.query(
      `INSERT INTO "module_defs" ("name", "description", "category", "maxLevel", "public", "secret", "costs", "research", "fileKey", "sortOrder")
       SELECT $2, "description", "category", "maxLevel", "public", "secret", "costs", "research", "fileKey", "sortOrder"
       FROM "module_defs" WHERE "name" = $1
       ON CONFLICT ("name") DO NOTHING`,
      [from, to],
    );
    await runner.query(`UPDATE "fabrication_items" SET "moduleType" = $2 WHERE "moduleType" = $1`, [from, to]);
    await runner.query(`DELETE FROM "module_defs" WHERE "name" = $1`, [from]);
    await runner.query(`UPDATE "spacecraft_modules" SET "moduleType" = $2 WHERE "moduleType" = $1`, [from, to]);
    for (const [table, column] of JSON_COLUMNS) {
      await runner.query(
        `UPDATE "${table}" SET "${column}" = replace("${column}"::text, $1, $2)::jsonb WHERE "${column}"::text LIKE '%' || $1 || '%'`,
        [JSON.stringify(from), JSON.stringify(to)],
      );
    }
  }
}
