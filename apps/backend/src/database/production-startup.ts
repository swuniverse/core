import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

export function assertMigrationHistory(names: readonly string[], rows: { name: string; timestamp: string }[]): void {
  if (!names.length || new Set(names).size !== names.length) throw new Error('Migrationsmanifest fehlt oder ist ungültig');
  for (const name of names) {
    const matching = rows.filter(row => row.name === name);
    if (matching.length !== 1 || Number(matching[0].timestamp) !== Number(name.slice(-13)))
      throw new Error('Datenbankmigration vor Backend-Start erforderlich');
  }
  const latest = Math.max(...names.map(name => Number(name.slice(-13))));
  if (rows.some(row => Number(row.timestamp) > latest))
    throw new Error('Datenbankschema ist neuer als dieser Backend-Stand');
}

/** Unlike TypeORM showMigrations(), this never creates a missing history table. */
export async function verifyRegisteredMigrations(db: DataSource): Promise<void> {
  assertMigrationHistory(db.migrations.map(row => row.name ?? row.constructor.name),
    await db.query('SELECT name,timestamp::text AS timestamp FROM migrations'));
}

/** Runs before Nest initialization, including when the image entrypoint is overridden. */
export async function verifyProductionStartup(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') return;
  const names = JSON.parse(readFileSync(process.env.MIGRATION_MANIFEST_PATH ?? join(__dirname, 'required-migrations.json'), 'utf8')) as string[];
  const db = await new DataSource({ type: 'postgres', url: process.env.DATABASE_URL, synchronize: false }).initialize();
  try {
    assertMigrationHistory(names, await db.query('SELECT name,timestamp::text AS timestamp FROM migrations'));
  } finally { await db.destroy(); }
}
