import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import type { QueryRunner } from 'typeorm';
import { CatalogMigrationDataSource } from '../../database/catalog-migration-data-source';

const aliases = [
  ['ShipBuildingGameData20261221090000', 'ShipBuildingGameData1797843600000'],
  [
    'ExplicitConsumerValues20261228090000',
    'ExplicitConsumerValues1798448400000',
  ],
] as const;
const probe = 'PendingCatalogProbe1798534800000';
const migrations = [...aliases.map(([, name]) => name), probe].map(
  (name) =>
    class {
      name = name;
      async up(runner: QueryRunner) {
        await runner.query('INSERT INTO migration_steps(name) VALUES($1)', [
          name,
        ]);
      }
      async down() {
        /* disposable test database */
      }
    },
);

describe('Catalog migration history compatibility', () => {
  let container: StartedPostgreSqlContainer;
  let db: CatalogMigrationDataSource;
  const history = () =>
    db.query(
      'SELECT id,name,timestamp::text AS timestamp FROM migrations ORDER BY id',
    );
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
      .start();
    db = await new CatalogMigrationDataSource({
      type: 'postgres',
      url: container.getConnectionUri(),
      migrations,
      synchronize: false,
    }).initialize();
  }, 180000);
  beforeEach(async () => {
    await db.query(
      'DROP TABLE IF EXISTS migrations,migration_steps,game_state',
    );
    await db.query(
      'CREATE TABLE migrations(id serial PRIMARY KEY,timestamp bigint NOT NULL,name varchar NOT NULL); CREATE TABLE migration_steps(name text NOT NULL); CREATE TABLE game_state(progress integer NOT NULL); INSERT INTO game_state VALUES(37)',
    );
    for (const [name] of aliases)
      await db.query('INSERT INTO migrations(name,timestamp) VALUES($1,$2)', [
        name,
        Number(name.slice(-13)),
      ]);
    await db.query(
      "INSERT INTO migrations(name,timestamp) VALUES('UnrelatedHistoricalMigration20261220090000',261220090000)",
    );
  });
  afterAll(async () => {
    await db?.destroy();
    await container?.stop();
  });

  it('retains executed steps and their row IDs, runs only pending migrations, and repeats without changes', async () => {
    const before = await history();
    expect((await db.runMigrations()).map((row) => row.name)).toEqual([probe]);
    const after = await history();
    expect(after.slice(0, 2)).toEqual(
      aliases.map(([, name], index) => ({
        id: before[index].id,
        name,
        timestamp: name.slice(-13),
      })),
    );
    expect(after[2]).toEqual(before[2]);
    expect(await db.query('SELECT name FROM migration_steps')).toEqual([
      { name: probe },
    ]);
    expect(await db.query('SELECT progress FROM game_state')).toEqual([
      { progress: 37 },
    ]);
    expect(await db.runMigrations()).toEqual([]);
    expect(await history()).toEqual(after);
    expect(await db.query('SELECT name FROM migration_steps')).toEqual([
      { name: probe },
    ]);
  });

  it('executes every genuinely new migration in a fresh database', async () => {
    await db.query('DROP TABLE migrations');
    expect((await db.runMigrations()).map((row) => row.name)).toEqual([
      ...aliases.map(([, name]) => name),
      probe,
    ]);
    expect(await db.query('SELECT name FROM migration_steps')).toHaveLength(3);
  });

  it('rejects a duplicate canonical identity before changing any history or executing steps', async () => {
    const name = aliases[1][1];
    await db.query('INSERT INTO migrations(name,timestamp) VALUES($1,$2)', [
      name,
      Number(name.slice(-13)),
    ]);
    const before = await history();
    await expect(db.runMigrations()).rejects.toThrow(
      'Mehrdeutige Katalog-Migrationshistorie',
    );
    expect(await history()).toEqual(before);
    expect(await db.query('SELECT name FROM migration_steps')).toEqual([]);
  });

  it('rejects an unexpected legacy timestamp atomically and leaves unrelated history untouched', async () => {
    await db.query(
      'UPDATE migrations SET timestamp=timestamp+1 WHERE name=$1',
      [aliases[1][0]],
    );
    const before = await history();
    await expect(db.runMigrations()).rejects.toThrow(
      'Unerwarteter Katalog-Migrationszeitstempel',
    );
    expect(await history()).toEqual(before);
    expect(await db.query('SELECT name FROM migration_steps')).toEqual([]);
  });
});
