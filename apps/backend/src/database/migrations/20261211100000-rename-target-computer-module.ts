import { MigrationInterface, QueryRunner } from 'typeorm';

const JSON_COLUMNS: Array<[table: string, column: string]> = [
  ['colony_ship_buildplans', 'moduleTypes'],
  ['colony_ship_build_queue', 'moduleTypes'],
  ['colony_ship_build_queue', 'buildSnapshot'],
  ['colony_ship_build_queue', 'retrofitSnapshot'],
];

/** The Zielcomputer module is now the Astromechdroide: rename it on built ships, plans and queued builds. */
export class RenameTargetComputerModule20261211100000 implements MigrationInterface {
  name = 'RenameTargetComputerModule20261211100000';

  async up(runner: QueryRunner): Promise<void> {
    await this.rename(runner, 'Zielcomputer', 'Astromechdroide');
  }

  async down(runner: QueryRunner): Promise<void> {
    await this.rename(runner, 'Astromechdroide', 'Zielcomputer');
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
