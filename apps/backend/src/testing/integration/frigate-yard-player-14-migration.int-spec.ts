import { Faction } from '@swuniverse/shared';
import { DataSource, type QueryRunner } from 'typeorm';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { CompleteFrigateYardForPlayer141796389200000 } from '../../database/migrations/20261204130000-complete-frigate-yard-for-player-14';
import { createUser } from './database';
import { createIntegrationDataSource } from './data-source';

describe('Fregattenwerft grant for player 14 (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let container: StartedPostgreSqlContainer;
  const migration = new CompleteFrigateYardForPlayer141796389200000();

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').withTmpFs({ '/var/lib/postgresql/data': 'rw' }).start();
    source = await createIntegrationDataSource(container.getConnectionUri()).initialize();
    // This historical grant consumes the old research IDs. Exercise it before
    // M29 switches the catalog and installs the new research foreign keys.
    source.migrations.splice(0, source.migrations.length, ...source.migrations.filter(migration => Number((migration.name ?? migration.constructor.name).slice(-13)) <= Date.UTC(2026, 11, 28, 9)));
    await source.runMigrations({ transaction: 'each' });
  }, 180000);
  beforeEach(async () => {
    await source.query('TRUNCATE users, research RESTART IDENTITY CASCADE');
    runner = source.createQueryRunner();
  });
  afterEach(async () => runner.release());
  afterAll(async () => { await source?.destroy(); await container?.stop(); });

  const rows = (userId: number) =>
    source.query(
      `SELECT "techId", "status", "progress", "remainingPoints", "queuePosition" FROM "research" WHERE "userId" = $1 ORDER BY "techId"`,
      [userId],
    );
  // createUser ignores a given id; the grant targets the fixed live id 14.
  const player = async (id: number, faction: Faction) => {
    const user = await createUser(source, { faction });
    await source.query(`UPDATE "users" SET "id" = $1 WHERE "id" = $2`, [id, user.id]);
    return id;
  };
  const research = (userId: number, techId: number, status: string, queuePosition: number | null = null) =>
    source.query(
      `INSERT INTO "research" ("userId", "techId", "status", "progress", "spentPoints", "remainingPoints", "queuePosition") VALUES ($1, $2, $3, 4, 4, 6, $4)`,
      [userId, techId, status, queuePosition],
    );

  it('completes the rebel yard for player 14 only, idempotently', async () => {
    await player(14, Faction.REBEL_ALLIANCE);
    const other = await player(15, Faction.REBEL_ALLIANCE);

    await migration.up(runner);
    await migration.up(runner);

    expect(await rows(14)).toEqual([
      { techId: 275201, status: 'COMPLETED', progress: 10, remainingPoints: 0, queuePosition: null },
    ]);
    expect(await rows(other)).toEqual([]);
  });

  it('finishes an imperial yard in progress and starts the next queued research', async () => {
    await player(14, Faction.GALACTIC_EMPIRE);
    await research(14, 275203, 'IN_PROGRESS');
    await research(14, 411103, 'QUEUED', 2);
    await research(14, 451103, 'QUEUED', 3);

    await migration.up(runner);

    expect(await rows(14)).toEqual([
      { techId: 275203, status: 'COMPLETED', progress: 10, remainingPoints: 0, queuePosition: null },
      { techId: 411103, status: 'IN_PROGRESS', progress: 4, remainingPoints: 6, queuePosition: null },
      { techId: 451103, status: 'QUEUED', progress: 4, remainingPoints: 6, queuePosition: 1 },
    ]);
  });

  it('changes nothing without player 14', async () => {
    const other = await createUser(source, { faction: Faction.REBEL_ALLIANCE });
    await migration.up(runner);
    expect(await source.query(`SELECT COUNT(*)::int AS n FROM "research"`)).toEqual([{ n: 0 }]);
    expect(other.id).not.toBe(14);
  });
});
