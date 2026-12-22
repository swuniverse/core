import { DataSource } from 'typeorm';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from '../../testing/integration/database';
import { Monitor } from './monitor';
import { MultiController } from './controller';

describe('Multi-Account-Auswertung (Postgres)', () => {
  let db: DataSource;
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
  });
  afterAll(async () => db?.destroy());
  it('groups directed flows, ignores NPCs and applies the household exception only to IPs', async () => {
    await resetDatabase(db);
    const monitor = new Monitor(db);
    const api = new MultiController(monitor);
    const target = await createUser(db);
    const sources = [
      await createUser(db),
      await createUser(db),
      await createUser(db),
      await createUser(db, { isNpc: true }),
    ];
    expect((await monitor.rules()).enabled).toBe(false);
    for (const sender of sources) {
      await db.query(
        `INSERT INTO ma_flow(sender,recipient,kind,commodity,amount,at) SELECT $1,$2,'Fracht',1,5,now()-n*interval '1 day' FROM generate_series(1,3) n`,
        [sender.id, target.id],
      );
    }
    const a = target.id,
      b = sources[0].id;
    await db.query(
      `INSERT INTO ma_access(player,kind,network,browser,at) SELECT CASE WHEN n%2=0 THEN $1::int ELSE $2::int END,'Login','net','dev',date_trunc('day',now())+n*interval '10 seconds' FROM generate_series(1,8)n`,
      [a, b],
    );
    const initial = await monitor.report();
    expect(initial.cases).toHaveLength(3);
    expect(initial.cases[0]).toMatchObject({
      a,
      b,
      score: 100,
      suppliers: 3,
      changes: 7,
    });
    const actor = { user: { sub: b } };
    await api.apply(actor, { player: a, note: 'Test' });
    await api.review(
      { user: { sub: sources[1].id } },
      { a, b, action: 'Bestätigt', note: 'Geprüft' },
    );
    expect((await monitor.report()).cases[0].score).toBe(95);
    expect((await api.details(a, b)).log).toHaveLength(2);
    await db.query(
      "INSERT INTO ma_flow(sender,recipient,kind,commodity,amount) VALUES($1,$2,'Fracht',1,5)",
      [a, b],
    );
    expect((await monitor.report()).cases[0]).toMatchObject({
      a,
      b,
      score: 55,
    });
  });
});
