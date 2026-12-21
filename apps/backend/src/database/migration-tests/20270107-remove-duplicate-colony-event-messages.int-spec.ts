import 'reflect-metadata';
import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { RemoveDuplicateColonyEventMessages1799312400000 } from '../migrations/20270107090000-remove-duplicate-colony-event-messages';

describe('remove duplicate colony event messages migration (PostgreSQL)', () => {
  let source: DataSource;
  const migration = new RemoveDuplicateColonyEventMessages1799312400000();

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  beforeEach(async () => {
    await resetDatabase(source);
  });
  afterAll(async () => {
    await source?.destroy();
  });

  it('keeps one message per doubly finished field and leaves distinct or later events alone', async () => {
    const user = await createUser(source, { username: 'siedler' });
    const insert = (body: string, fieldIndex: number, tickId: number, createdAt: string, type = 'BUILDING_FINISHED') =>
      source.query(
        `INSERT INTO messages ("senderId", "recipientId", body, "isSystem", folder, "originKind", "originEventType",
           "originColonyId", "originPayload", "originTickId", "createdAt")
         VALUES ($1, $1, $2, true, 'COLONY', 'COLONY_EVENT', $3, 75, $4, $5, $6) RETURNING id`,
        [user.id, body, type, JSON.stringify({ type, fieldIndex }), tickId, createdAt],
      ) as Promise<Array<{ id: number }>>;
    // The same field finished by two ticks before the fix: one event.
    const [first] = await insert('dup', 14, 1, '2026-12-06 19:22:00.10');
    await insert('dup', 14, 2, '2026-12-06 19:22:00.20');
    await insert('terra', 36, 1, '2026-12-06 19:22:00.10', 'TERRAFORMING_FINISHED');
    await insert('terra', 36, 2, '2026-12-06 19:22:00.20', 'TERRAFORMING_FINISHED');
    // Several buildings of one kind on different fields in one tick: distinct events.
    await insert('farm', 21, 3, '2026-12-06 20:00:00');
    await insert('farm', 22, 3, '2026-12-06 20:00:00');
    // After the fix nothing is touched.
    await insert('late', 5, 4, '2026-12-10 10:00:00.10');
    await insert('late', 5, 5, '2026-12-10 10:00:00.20');

    const runner = source.createQueryRunner();
    try {
      await migration.up(runner);
    } finally {
      await runner.release();
    }

    const rows: Array<{ id: number; body: string }> = await source.query(
      `SELECT id, body FROM messages ORDER BY id`,
    );
    expect(rows.map((row) => row.body)).toEqual(['dup', 'terra', 'farm', 'farm', 'late', 'late']);
    expect(rows[0].id).toBe(first.id);
  });
});
