import { DataSource } from 'typeorm';
import { Faction } from '@swuniverse/shared';
import { User } from '../../modules/auth/user.entity';
import { FactionEntity } from '../../modules/faction/entities/faction.entity';
import { createIntegrationDataSource } from './data-source';
import { seedCrewSpeciesCatalog } from '../../database/crew-species-catalog';
import { requireGameDataRoot } from '../../database/migrations/support/game-data-root';
import {
  GAME_DATA_SYNCS,
  seedGameData,
} from '../../modules/game-data/game-data-sync';

// Tables filled by migrations with reference data; truncating them would
// break later tests.
const PRESERVED_TABLES = new Set([
  'migrations',
  'factions',
  'faction_modifiers',
  'galaxy_field_types',
  'border_types',
  'map_regions',
]);

/**
 * Opens a connection to the integration database and applies pending
 * migrations and seeds the default factions. Call {@link resetDatabase} in
 * `beforeEach` for a clean state per test.
 */
export async function connectIntegrationDatabase(): Promise<DataSource> {
  const url = process.env.INTEGRATION_DATABASE_URL;
  if (!url) {
    throw new Error(
      'INTEGRATION_DATABASE_URL missing – run via `nx run backend:test-integration`',
    );
  }
  const dataSource = await createIntegrationDataSource(url).initialize();
  try {
    // Files run sequentially (maxWorkers: 1), so this cannot race.
    if (await dataSource.showMigrations()) {
      await dataSource.runMigrations({ transaction: 'each' });
    }
    await ensureFactions(dataSource);
    // Game-data seed (sh-AUD-02b); global-setup.ts runs before migrations, so it happens here.
    await dataSource.transaction((manager) =>
      seedGameData(manager, requireGameDataRoot()),
    );
    return dataSource;
  } catch (error) {
    await dataSource.destroy();
    throw error;
  }
}

/** Truncates every table except migration-seeded reference data. */
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  const rows: Array<{ tablename: string }> = await dataSource.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const gameData = new Set(
    GAME_DATA_SYNCS.flatMap((sync) => sync.entities).map(
      (entity) => dataSource.getMetadata(entity).tableName,
    ),
  );
  const tables = rows
    .map((row) => row.tablename)
    .filter((table) => !PRESERVED_TABLES.has(table) && !gameData.has(table))
    .map((table) => `"${table}"`);
  if (tables.length) {
    await dataSource.query(
      `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`,
    );
  }
  await ensureFactions(dataSource);
  // Catalog rows are migration data, but user FKs make TRUNCATE CASCADE wipe them.
  await seedCrewSpeciesCatalog(dataSource);
}

// Factions are normally seeded on app start (FactionService.seedDefaults).
async function ensureFactions(dataSource: DataSource): Promise<void> {
  const repo = dataSource.getRepository(FactionEntity);
  for (const [key, name] of [
    [Faction.REBEL_ALLIANCE, 'Rebellenallianz'],
    [Faction.GALACTIC_EMPIRE, 'Galaktisches Imperium'],
  ] as const) {
    if (await repo.existsBy({ key })) continue;
    await repo.insert({
      key,
      name,
      colorPrimary: '#ffffff',
      colorSecondary: '#000000',
    });
  }
}

export async function factionId(
  dataSource: DataSource,
  key: Faction,
): Promise<number> {
  const faction = await dataSource
    .getRepository(FactionEntity)
    .findOneByOrFail({ key });
  return faction.id;
}

let userCounter = 0;

export async function createUser(
  dataSource: DataSource,
  overrides: Partial<User> = {},
): Promise<User> {
  userCounter += 1;
  const repo = dataSource.getRepository(User);
  return repo.save(
    repo.create({
      username: `pilot${userCounter}`,
      email: `pilot${userCounter}@example.test`,
      passwordHash: 'x',
      // Email verification is always enforced (sh-AUD-01); tests opt out with null.
      emailVerifiedAt: new Date(0),
      ...overrides,
    }),
  );
}
