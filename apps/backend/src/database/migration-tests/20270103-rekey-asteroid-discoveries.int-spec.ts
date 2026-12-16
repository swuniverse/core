import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { RekeyAsteroidDiscoveries20270103090000 } from '../migrations/20270103090000-rekey-asteroid-discoveries';

describe('asteroid discovery rekey migration (PostgreSQL)', () => {
  let source: DataSource;

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => {
    await resetDatabase(source);
  });
  afterAll(async () => {
    await source?.destroy();
  });

  const insert = (userId: number, classId: number, swuTypeKey: string) =>
    source.query(
      `INSERT INTO "celestial_class_discoveries" ("userId","classId","swuTypeKey","celestialObjectId","source") VALUES ($1,$2,$3,1,'SECTOR_SCAN')`,
      [userId, classId, swuTypeKey],
    );

  it('rekeys asteroid rows, drops stale duplicates and leaves planets alone', async () => {
    const a = await createUser(source);
    const b = await createUser(source);
    await insert(a.id, 800800029, '401:AS');
    await insert(a.id, 90010, '90010:RB');
    await insert(b.id, 800800029, '401:AS');
    await insert(b.id, 800800029, '800800029:AS');

    const runner = source.createQueryRunner();
    try {
      await new RekeyAsteroidDiscoveries20270103090000().up(runner);
    } finally {
      await runner.release();
    }

    const rows: { userId: number; swuTypeKey: string }[] = await source.query(
      'SELECT "userId","swuTypeKey" FROM "celestial_class_discoveries" ORDER BY "userId","swuTypeKey"',
    );
    expect(rows).toEqual([
      { userId: a.id, swuTypeKey: '800800029:AS' },
      { userId: a.id, swuTypeKey: '90010:RB' },
      { userId: b.id, swuTypeKey: '800800029:AS' },
    ]);
  });
});
