import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { archiveRetiredResearch } from '../../database/migrations/support/retired-research-v1';
import { captureDeploymentState, compareDeploymentState } from '../../database/deployment-verification';

describe('Completed removed research history', () => {
  let container: StartedPostgreSqlContainer;
  let db: DataSource;
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withTmpFs({ '/var/lib/postgresql/data': 'rw' })
      .start();
    db = await new DataSource({
      type: 'postgres',
      url: container.getConnectionUri(),
      synchronize: false,
    }).initialize();
  }, 180000);
  beforeEach(async () => {
    await db.query(
      'DROP TABLE IF EXISTS retired_research_records,retired_ship_class_research,ship_class_defs,research,research_reward_grant,users CASCADE',
    );
    await db.query(`CREATE TABLE users(id integer PRIMARY KEY); INSERT INTO users VALUES(1);
      CREATE TABLE research(id serial PRIMARY KEY,"userId" integer NOT NULL REFERENCES users(id),"techId" integer NOT NULL,status text NOT NULL,progress integer,"spentPoints" integer,"targetTechId" integer,details jsonb);
      CREATE TABLE research_reward_grant("techId" integer);
      CREATE TABLE ship_class_defs(id integer PRIMARY KEY,name text,"unlockTechId" integer,"sortOrder" integer,"hullBase" integer);
      INSERT INTO ship_class_defs VALUES(10,'Retired class',434901,NULL,150),(11,'Valid class',10003001,NULL,170);
      INSERT INTO research("userId","techId",status,progress,"spentPoints",details) VALUES(1,434901,'COMPLETED',30,30,'{"preserved":true}'),(1,10003001,'IN_PROGRESS',11,11,'{"active":true}')`);
  });
  afterAll(async () => {
    await db?.destroy();
    await container?.stop();
  });
  const run = (currentTechIds: readonly number[] = [10003001]) =>
    db.transaction((manager) =>
      archiveRetiredResearch(manager.queryRunner!, currentTechIds),
    );

  it('archives the entire completed record without refunding points or changing active progress', async () => {
    const before = await db.query(
      'SELECT to_jsonb(r) AS record FROM research r ORDER BY id',
    );
    await run();
    expect(
      await db.query('SELECT record FROM retired_research_records'),
    ).toEqual([before[0]]);
    expect(
      await db.query('SELECT to_jsonb(r) AS record FROM research r'),
    ).toEqual([before[1]]);
    expect(
      await db.query('SELECT record FROM retired_ship_class_research'),
    ).toEqual([
      {
        record: {
          id: 10,
          name: 'Retired class',
          unlockTechId: 434901,
          sortOrder: null,
          hullBase: 150,
        },
      },
    ]);
    expect(await db.query('SELECT * FROM ship_class_defs ORDER BY id')).toEqual(
      [
        {
          id: 10,
          name: 'Retired class',
          unlockTechId: null,
          sortOrder: null,
          hullBase: 150,
        },
        {
          id: 11,
          name: 'Valid class',
          unlockTechId: 10003001,
          sortOrder: null,
          hullBase: 170,
        },
      ],
    );
    await db.query('DELETE FROM research; DELETE FROM users');
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM retired_research_records',
      ),
    ).toEqual([{ count: 0 }]);
  });

  it('removes completed and running obsolete Raider research without archiving it or changing other state', async () => {
    await db.query(`INSERT INTO research("userId","techId",status,progress,"spentPoints",details)
      VALUES(1,434003,'COMPLETED',30,30,'{"old":1}'),
      (1,434003,'COMPLETED',30,30,'{"old":2}'),
      (1,434003,'IN_PROGRESS',0,0,'{"old":3}')`);
    const remaining = await db.query('SELECT to_jsonb(r) AS record FROM research r WHERE "techId"<>434003 ORDER BY id');
    const before = await captureDeploymentState(db);
    expect(before.research).toHaveLength(2);
    await run();
    expect(await db.query('SELECT record FROM retired_research_records')).toEqual([remaining[0]]);
    expect(await db.query('SELECT to_jsonb(r) AS record FROM research r ORDER BY id')).toEqual([remaining[1]]);
    expect(await db.query('SELECT * FROM research WHERE "techId"=434003')).toEqual([]);
    const after = await captureDeploymentState(db);
    expect(() => compareDeploymentState(before, after)).not.toThrow();
    await db.query('UPDATE research SET progress=12 WHERE "techId"=10003001');
    const changed = await captureDeploymentState(db);
    expect(() => compareDeploymentState(before, changed)).toThrow('Spielzustand');
    await db.query('DELETE FROM research WHERE "techId"=10003001');
    const deleted = await captureDeploymentState(db);
    expect(() => compareDeploymentState(before, deleted)).toThrow('Spielstandsanzahl');
  });

  it.each(['target', 'reward'])('rejects other references to obsolete Raider research from %s atomically', async (kind) => {
    await db.query(`INSERT INTO research("userId","techId",status,progress,"spentPoints") VALUES(1,434003,'IN_PROGRESS',0,0)`);
    if (kind === 'target') await db.query('UPDATE research SET "targetTechId"=434003 WHERE "techId"=10003001');
    else await db.query('INSERT INTO research_reward_grant VALUES(434003)');
    const before = await db.query('SELECT * FROM research ORDER BY id');
    await expect(run()).rejects.toThrow('Bestandskorrektur erforderlich');
    expect(await db.query('SELECT * FROM research ORDER BY id')).toEqual(before);
  });

  it('refuses to remove Raider research if its definition is active', async () => {
    await expect(run([10003001,434003]))
      .rejects.toThrow('aktiven Katalogs');
    expect(await db.query('SELECT count(*)::int AS count FROM research')).toEqual([{ count: 2 }]);
  });

  it.each(['active', 'target', 'reward', 'active class'])(
    'rejects a removed definition still used by %s atomically',
    async (kind) => {
      if (kind === 'active')
        await db.query(
          'UPDATE research SET status=\'IN_PROGRESS\' WHERE "techId"=434901',
        );
      if (kind === 'target')
        await db.query(
          'UPDATE research SET "targetTechId"=434901 WHERE "techId"=10003001',
        );
      if (kind === 'reward')
        await db.query('INSERT INTO research_reward_grant VALUES(434901)');
      if (kind === 'active class')
        await db.query('UPDATE ship_class_defs SET "sortOrder"=0');
      const before = await db.query('SELECT * FROM research ORDER BY id');
      await expect(run()).rejects.toThrow('Bestandskorrektur erforderlich');
      expect(await db.query('SELECT * FROM research ORDER BY id')).toEqual(
        before,
      );
      expect(
        await db.query(
          "SELECT to_regclass('retired_research_records') AS table",
        ),
      ).toEqual([{ table: null }]);
    },
  );
});
