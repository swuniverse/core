import { MigrationInterface, QueryRunner } from 'typeorm';

const RENAMES: Array<[from: string, to: string]> = [
  ['Ion-Triebwerk', 'Sublicht-Ionenantrieb'],
  ['Imperialer Ionenantrieb', 'Imperialer Zwillings-Ionenantrieb'],
];

const JSON_COLUMNS: Array<[table: string, column: string]> = [
  ['colony_ship_buildplans', 'moduleTypes'],
  ['colony_ship_build_queue', 'moduleTypes'],
  ['colony_ship_build_queue', 'buildSnapshot'],
  ['colony_ship_build_queue', 'retrofitSnapshot'],
];

/** The ion drives are now the Sublicht-Ionenantrieb and the Imperialer Zwillings-Ionenantrieb. */
export class RenameIonDriveModules20261212110000 implements MigrationInterface {
  name = 'RenameIonDriveModules20261212110000';

  async up(runner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) await this.rename(runner, from, to);
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) await this.rename(runner, to, from);
  }

  private async rename(runner: QueryRunner, from: string, to: string): Promise<void> {
    await runner.query(`UPDATE "spacecraft_modules" SET "moduleType" = $2 WHERE "moduleType" = $1`, [from, to]);
    for (const [table, column] of JSON_COLUMNS) {
      await runner.query(
        `UPDATE "${table}" SET "${column}" = replace("${column}"::text, $1, $2)::jsonb WHERE "${column}"::text LIKE '%' || $1 || '%'`,
        [JSON.stringify(from), JSON.stringify(to)],
      );
    }
  }
}
