import { Faction } from '@swuniverse/shared';
import { DataSource, type QueryRunner } from 'typeorm';
import { CompleteFrigateYardForPlayer141796389200000 } from '../../database/migrations/20261204130000-complete-frigate-yard-for-player-14';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

describe('Fregattenwerft grant for player 14 (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  const migration = new CompleteFrigateYardForPlayer141796389200000();

  beforeAll(async () => { source = await connectIntegrationDatabase(); });
  beforeEach(async () => {
    await resetDatabase(source);
    runner = source.createQueryRunner();
  });
  afterEach(async () => runner.release());
  afterAll(async () => source?.destroy());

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
