import { DataSource } from 'typeorm';

/** These migration bodies were already applied before their epoch suffixes were corrected. */
const CATALOG_MIGRATION_ALIASES = [
  ['ShipBuildingGameData20261221090000', 'ShipBuildingGameData1797843600000'],
  ['FabricationGameData20261222090000', 'FabricationGameData1797930000000'],
  ['DropLastCombatReport20261223090000', 'DropLastCombatReport1798016400000'],
  [
    'RenameSubspaceScannerModule20261224090000',
    'RenameSubspaceScannerModule1798102800000',
  ],
  ['ClassOwnedShipRumps20261225090000', 'ClassOwnedShipRumps1798189200000'],
  ['ExplicitShipValues20261226090000', 'ExplicitShipValues1798275600000'],
  [
    'ExplicitFabricationValues20261227090000',
    'ExplicitFabricationValues1798362000000',
  ],
  [
    'ExplicitConsumerValues20261228090000',
    'ExplicitConsumerValues1798448400000',
  ],
] as const;

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

/** Keeps the standard TypeORM CLI while retaining already-executed catalog migrations. */
export class CatalogMigrationDataSource extends DataSource {
  override async runMigrations(
    options?: Parameters<DataSource['runMigrations']>[0],
  ) {
    await this.reconcileCatalogHistory();
    return super.runMigrations(options);
  }

  private async reconcileCatalogHistory(): Promise<void> {
    if (this.options.type !== 'postgres')
      throw new Error('Catalog migration history requires PostgreSQL');
    const schema = this.options.schema ?? 'public';
    const table = this.options.migrationsTableName ?? 'migrations';
    const path = `${quote(schema)}.${quote(table)}`;
    const registered = new Set(
      this.migrations.map(
        (migration) => migration.name ?? migration.constructor.name,
      ),
    );
    await this.transaction(async (manager) => {
      if (!(await manager.queryRunner!.hasTable(`${schema}.${table}`))) return;
      await manager.query(`LOCK TABLE ${path} IN SHARE ROW EXCLUSIVE MODE`);
      const rows: { id: number; name: string; timestamp: string }[] =
        await manager.query(
          `SELECT id,name,timestamp::text AS timestamp FROM ${path}`,
        );
      const updates: {
        id: number;
        previous: string;
        name: string;
        timestamp: number;
      }[] = [];
      for (const [previous, name] of CATALOG_MIGRATION_ALIASES) {
        const legacy = rows.filter((row) => row.name === previous);
        if (!legacy.length) continue;
        if (
          !registered.has(name) ||
          legacy.length !== 1 ||
          rows.some((row) => row.name === name)
        )
          throw new Error(
            `Mehrdeutige Katalog-Migrationshistorie: ${previous}`,
          );
        if (Number(legacy[0].timestamp) !== Number(previous.slice(-13)))
          throw new Error(
            `Unerwarteter Katalog-Migrationszeitstempel: ${previous}`,
          );
        updates.push({
          id: legacy[0].id,
          previous,
          name,
          timestamp: Number(name.slice(-13)),
        });
      }
      for (const update of updates)
        await manager.query(
          `UPDATE ${path} SET name=$1,timestamp=$2 WHERE id=$3 AND name=$4`,
          [update.name, update.timestamp, update.id, update.previous],
        );
      if (updates.length)
        this.logger.logSchemaBuild(
          `${updates.length} bereits ausgeführte Katalogmigrationen auf ihre korrigierten Namen übernommen; keine erneute Ausführung.`,
        );
    });
  }
}
