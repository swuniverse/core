import { DataSource } from 'typeorm';
import { User } from '../../modules/auth/user.entity';
import { GameDataChange } from '../../modules/game-data/entities/game-data-change.entity';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

describe('Game data change log (PostgreSQL)', () => {
  let source: DataSource;
  let log: GameDataChangeLogService;
  beforeAll(async () => {
    source = await connectIntegrationDatabase();
    log = new GameDataChangeLogService(source);
  });
  beforeEach(async () => resetDatabase(source));
  afterAll(async () => source?.destroy());

  const change = (entityKey: string) => ({
    domain: 'rump',
    entityKey,
    action: 'UPDATE' as const,
    before: { baseHull: 50 },
    after: { baseHull: 60 },
  });

  it('commits with the change and rolls back with it', async () => {
    const admin = await createUser(source, { isAdmin: true });

    await source.transaction((manager) => log.record(manager, admin.id, change('161')));
    await expect(
      source.transaction(async (manager) => {
        await log.record(manager, admin.id, change('163'));
        throw new Error('Änderung ungültig');
      }),
    ).rejects.toThrow('Änderung ungültig');

    const rows = await log.list({});
    expect(rows.map((row) => row.entityKey)).toEqual(['161']);
    expect(rows[0]).toMatchObject({ adminUserId: admin.id, before: { baseHull: 50 }, after: { baseHull: 60 } });
  });

  it('filters by domain and key, newest first', async () => {
    const admin = await createUser(source, { isAdmin: true });
    for (const key of ['161', '163', '161']) await log.record(source.manager, admin.id, change(key));
    await log.record(source.manager, admin.id, { ...change('161'), domain: 'module' });

    const rows = await log.list({ domain: 'rump', entityKey: '161' });

    expect(rows).toHaveLength(2);
    expect(rows[0].id).toBeGreaterThan(rows[1].id);
  });

  it('keeps the entry when the admin account is deleted', async () => {
    const admin = await createUser(source, { isAdmin: true });
    await log.record(source.manager, admin.id, change('161'));

    await source.getRepository(User).delete(admin.id);

    const [row] = await source.getRepository(GameDataChange).find();
    expect(row.adminUserId).toBeNull();
  });
});
