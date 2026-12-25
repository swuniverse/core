// Run with Node 24 and ts-node against a disposable PostgreSQL database.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DataSource } = require('typeorm');
const {
  CivilWarControlService,
  controlStatus,
} = require('../apps/backend/src/modules/starmap/civil-war-control.service.ts');
const {
  CivilWarControl20270111090000,
} = require('../apps/backend/src/database/migrations/20270111090000-civil-war-control.ts');

const {
  CivilWarQueryService,
} = require('../apps/backend/src/modules/starmap/civil-war-query.service.ts');
const {
  FrontHistoryIndex20270112090000,
} = require('../apps/backend/src/database/migrations/20270112090000-front-history-index.ts');

async function checkVisibility(db) {
  const front = new CivilWarQueryService(db);
  await db.query(`
 ALTER TABLE layers ADD COLUMN "isHidden" boolean DEFAULT false;
 CREATE TABLE layer_knowledge ("userId" int,"layerId" int,status text);
 INSERT INTO layer_knowledge VALUES(1,2,'KNOWN'),(2,2,'EXPLORED'),(41,2,'KNOWN');
 CREATE TABLE exploration_states ("userId" int,"layerId" int,cx int,cy int,"explorationLevel" text);
 INSERT INTO exploration_states VALUES(2,2,26,27,'FULL'),(41,2,26,27,'TERRAIN');
 CREATE TABLE system_explorations ("userId" int,"starSystemId" int);
 INSERT INTO system_explorations VALUES(1,226),(41,226),(3,226),(1,197);
 `);
  const known = await front.detail(1, 2, 226);
  assert.deepEqual(known, {
    systemId: 226,
    name: 'Taris',
    cx: 26,
    cy: 27,
    status: 'CONTESTED',
    score: 7,
    lastChange: { at: known.lastChange.at, delta: 3 },
  });
  assert.ok(Number.isFinite(Date.parse(known.lastChange.at)));
  assert.deepEqual(await front.visible(41, 2), [known]);
  assert.equal((await front.detail(1, 2, 197)).lastChange, null);
  for (const user of [2, 3, 4]) {
    assert.deepEqual(await front.visible(user, 2), []);
    for (const id of [226, 99999])
      await assert.rejects(
        front.detail(user, 2, id),
        (e) => e.getStatus() === 404 && e.message === 'System not found',
      );
  }
  assert.deepEqual(await front.visible(1, 3), []);
  await db.query('UPDATE layers SET "isHidden"=true');
  assert.deepEqual(await front.visible(1, 2), []);
  await db.query('UPDATE layers SET "isHidden"=false');
  const times = [];
  for (let i = 0; i < 110; i++) {
    const start = performance.now();
    await front.visible(1, 2);
    if (i >= 10) times.push(performance.now() - start);
  }
  console.log('Front p95 ms', times.sort((a, b) => a - b)[94]);
}
test('M2 control boundaries', () => {
  for (const [score, status] of [
    [-100, 'EMPIRE'],
    [-61, 'EMPIRE'],
    [-60, 'EMPIRE_INFLUENCE'],
    [-21, 'EMPIRE_INFLUENCE'],
    [-20, 'CONTESTED'],
    [20, 'CONTESTED'],
    [21, 'REBEL_INFLUENCE'],
    [60, 'REBEL_INFLUENCE'],
    [61, 'REBEL'],
    [100, 'REBEL'],
  ])
    assert.equal(controlStatus(score), status);
});
test(
  'M2 settlement, concurrency, restart and budgets',
  { skip: !process.env.SWU_M2_TEST_URL },
  async (t) => {
    const schema = 'm2_' + randomUUID().replaceAll('-', '');
    const db = new DataSource({
      type: 'postgres',
      url: process.env.SWU_M2_TEST_URL,
      extra: { options: '-c search_path=' + schema },
    });
    await db.initialize();
    const sql = (q, args) => db.query(q, args);
    await sql('CREATE SCHEMA ' + schema);
    t.after(async () => {
      await sql('DROP SCHEMA ' + schema + ' CASCADE');
      await db.destroy();
    });
    await sql(`
 CREATE TABLE users AS SELECT id,CASE WHEN id<=40 THEN 1 ELSE 2 END "factionId" FROM generate_series(1,80) id;
 CREATE TABLE layers AS SELECT 2 id,true "isDefault",false "isNoobzone";
 CREATE TABLE star_systems(id int PRIMARY KEY,name text,cx int,cy int,"layerId" int);
 INSERT INTO star_systems VALUES(197,'Corellia',32,16,2),(242,'Mygeeto',29,21,2),(226,'Taris',26,27,2),(198,'Alderaan',20,29,2),(224,'Malastare',18,36,2);
 CREATE TABLE galaxy_fields AS SELECT id,id "starSystemId",2 "layerId",true "isPassable",'NEUTRAL' "factionZone" FROM star_systems;
 CREATE TABLE trade_posts ("locationId" int,"isNeutralPort" boolean);
 CREATE TABLE space_locations (id int,"galaxyFieldId" int,"systemFieldId" int);
 CREATE TABLE system_fields (id int,"starSystemId" int);
 `);
    // Existing colony and territory predate all front migrations.
    await sql(
      'CREATE TABLE colonies AS SELECT 7 id, 41 "userId", 226 "starSystemId"',
    );
    const legacy = () =>
      sql(
        'SELECT c.*, g."factionZone" FROM colonies c JOIN galaxy_fields g USING ("starSystemId")',
      );
    const original = await legacy();
    const migration = new CivilWarControl20270111090000();
    await migration.up(db);
    const index = new FrontHistoryIndex20270112090000();
    await index.up(db);
    const service = new CivilWarControlService();
    const credit = (
      accountId,
      kind = 'SCAN',
      systemId = 226,
      executionId = randomUUID(),
    ) =>
      db.transaction((m) =>
        service.credit(m, { accountId, kind, systemId, executionId }),
      );
    const score = async () =>
      (await sql('SELECT score FROM civil_war_front WHERE system_id=226'))[0]
        .score;
    assert.equal((await sql('SELECT * FROM civil_war_front')).length, 5);
    await Promise.all([credit(1), credit(2)]);
    assert.equal(await score(), 4);
    const key = randomUUID();
    const both = await Promise.allSettled([
      credit(3, 'SUPPLY', 226, key),
      credit(3, 'SUPPLY', 226, key),
    ]);
    assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
    await assert.rejects(credit(4, 'SCAN', 197, key), /bereits/);
    await db.destroy();
    await db.initialize();
    await service.initialize(db.manager);
    assert.equal(await score(), 7);
    await checkVisibility(db);
    assert.equal((await sql('SELECT * FROM civil_war_contribution')).length, 3);
    await assert.rejects(credit(3, 'SUPPLY', 197), /Tageslimit/);
    await credit(3, 'SCAN', 197);
    await assert.rejects(credit(3, 'SCAN', 198), /Tageslimit/);
    await Promise.all([credit(5, 'SUPPLY'), credit(6, 'SUPPLY'), credit(7)]);
    await assert.rejects(credit(8), /Tageslimit/);
    assert.equal((await credit(41)).after, 13);
    for (const [idx, bound] of [-61, -21, 20, 60].entries()) {
      await sql('TRUNCATE civil_war_contribution');
      await sql('UPDATE civil_war_front SET score=$1', [bound]);
      const up = await credit(10 + idx);
      const down = await credit(50 + idx);
      assert.notEqual(up.beforeStatus, up.afterStatus);
      assert.equal(up.beforeStatus, down.afterStatus);
      assert.equal(await score(), bound);
    }
    await sql('UPDATE civil_war_front SET score=99');
    await assert.rejects(credit(18), /Kontrollgrenze/);
    const parallel = await Promise.allSettled([
      credit(61, 'SUPPLY', 197),
      credit(61, 'SUPPLY', 242),
    ]);
    assert.equal(parallel.filter((r) => r.status === 'fulfilled').length, 1);
    await assert.rejects(
      db.transaction(async (m) => {
        await service.credit(m, {
          accountId: 62,
          kind: 'SCAN',
          systemId: 226,
          executionId: randomUUID(),
        });
        throw new Error('cancel');
      }),
      /cancel/,
    );
    assert.equal(await score(), 99);
    assert.equal(
      (await sql('SELECT * FROM civil_war_contribution WHERE account_id=62'))
        .length,
      0,
    );
    await sql(
      'INSERT INTO trade_posts VALUES(1,true); INSERT INTO space_locations VALUES(1,226,null)',
    );
    await assert.rejects(credit(60), /Frontziel/);
    await sql('DELETE FROM trade_posts');
    await sql('UPDATE layers SET "isNoobzone"=true');
    await assert.rejects(credit(60), /Frontziel/);
    await sql(`UPDATE layers SET "isNoobzone"=false;
      UPDATE galaxy_fields SET "factionZone"='EMPIRE' WHERE id=226`);
    await assert.rejects(credit(60), /Frontziel/);
    await sql(`UPDATE galaxy_fields SET "factionZone"='NEUTRAL' WHERE id=226`);
    await checkMissions(db);
    assert.deepEqual(await legacy(), original);
    await index.down(db);
    await migration.down(db);
    assert.deepEqual(await legacy(), original);
  },
);

async function checkMissions(db) {
  const {
    FrontMissions20270113090000,
  } = require('../apps/backend/src/database/migrations/20270113090000-front-missions.ts');
  const {
    FrontMissionsService,
  } = require('../apps/backend/src/modules/starmap/front-missions.service.ts');
  const migration = new FrontMissions20270113090000();
  await db.query(`
 ALTER TABLE users ADD PRIMARY KEY(id);
 UPDATE layers SET "isNoobzone"=false;
 TRUNCATE civil_war_contribution;
 UPDATE civil_war_front SET score=0;
 INSERT INTO space_locations VALUES(2,197,null),(3,null,9);
 INSERT INTO system_fields VALUES(9,226);
 CREATE TABLE spacecraft AS SELECT id,id "userId",'Ship' AS name,CASE WHEN id=41 THEN 3 ELSE 1 END "locationId",'IDLE' status,'SHIP' kind,false disabled,false "rpgHidden",null::int "privateToUserId",null::int "carriedById",null::int "dockedAtId",1 "crewRequired",'{"LONG_RANGE_SENSORS":{"active":true,"integrity":100}}'::jsonb "runtimeSystems" FROM users;
 CREATE TABLE spacecraft_modules AS SELECT id "spacecraftId",'SENSORS' category,100 integrity FROM users;
 CREATE TABLE crew_assignments AS SELECT id "spacecraftId" FROM users;
 CREATE TABLE messages ("deliveryKey" text UNIQUE);
 CREATE TABLE commodity_defs AS SELECT 800000276 id,'Doonium' AS name;
 CREATE TABLE cargo_items ("spacecraftId" int,"commodityId" int,amount int);
 INSERT INTO cargo_items VALUES (1,800000001,100),(41,800000276,10);
 `);
  await migration.up(db);
  const api = new FrontMissionsService(db, new CivilWarControlService());
  assert.deepEqual(await api.access(2), { unlocked: false, notify: null });
  assert.deepEqual(await api.access(41), {
    unlocked: true,
    notify: 'front-unlocked:41',
  });
  // The system inbox uses a unique delivery key and INSERT ... ON CONFLICT DO NOTHING.
  const visits = await Promise.all([api.access(41), api.access(41)]);
  await Promise.all(
    visits.map(({ notify }) =>
      db.query('INSERT INTO messages VALUES($1) ON CONFLICT DO NOTHING', [
        notify,
      ]),
    ),
  );
  assert.deepEqual(await db.query('SELECT * FROM messages'), [
    { deliveryKey: 'front-unlocked:41' },
  ]);
  await db.query('INSERT INTO system_explorations VALUES (2,226)');
  assert.equal((await api.access(2)).unlocked, true);
  await db.query('DELETE FROM system_explorations WHERE "userId"=2');
  assert.deepEqual(await api.access(41), { unlocked: true, notify: null });
  await db.query('UPDATE layers SET "isHidden"=true');
  assert.equal((await api.access(41)).unlocked, false);
  await db.query('UPDATE layers SET "isHidden"=false');
  const current = async () =>
    (await api.board(1)).find((t) => t.systemId === 226);
  assert.equal((await api.board(2)).length, 0);
  await assert.rejects(api.accept(2, 226, 'SCAN'), /Ziel/);
  await assert.rejects(api.accept(1, 242, 'SCAN'), /Ziel/);
  const { id } = await api.accept(1, 226, 'SUPPLY');
  await assert.rejects(api.accept(1, 226, 'SUPPLY'), /bereits/);
  await assert.rejects(api.settle(41, id, 41), /offener/);
  await assert.rejects(api.settle(1, id, 41), /Schiff/);
  await assert.rejects(api.settle(1, id, 1), /Doonium/);
  await db.query(
    'INSERT INTO cargo_items VALUES(1,800000276,23);UPDATE spacecraft SET "locationId"=2 WHERE id=1',
  );
  await assert.rejects(api.settle(1, id, 1), /Schiff/);
  await db.query(
    'UPDATE spacecraft SET "locationId"=1 WHERE id=1; UPDATE civil_war_front SET score=99',
  );
  await assert.rejects(api.settle(1, id, 1), /Kontrollgrenze/);
  assert.equal((await current()).ships[0].supplyStock, 23);
  await db.query('UPDATE civil_war_front SET score=58');
  assert.deepEqual(await api.overview(2), []);
  const overview = async (user) =>
    (await api.overview(user)).find((t) => t.systemId === 226);
  assert.deepEqual((await overview(41)).orders, []);
  assert.deepEqual((await overview(1)).orders, [
    { kind: 'SUPPLY', done: false },
  ]);
  const results = await Promise.allSettled([
    api.settle(1, id, 1),
    api.settle(1, id, 1),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  await db.destroy();
  await db.initialize();
  assert.equal((await overview(1)).score, 61);
  const map = new CivilWarQueryService(db);
  async function checkPilot(score, expectedReports) {
    for (const user of [1, 41]) {
      const field = await map.detail(user, 2, 226);
      const summary = await overview(user);
      const target = (await api.board(user)).find((t) => t.systemId === 226);
      assert.equal(field.score, score);
      assert.equal(summary.score, score);
      assert.equal(target.score, score);
      assert.equal(field.status, controlStatus(score));
      assert.equal(summary.status, field.status);
      assert.ok(target.ships.every((ship) => ship.id === user));
      assert.ok(
        target.orders.every(
          (o) =>
            o.after === null ||
            (user === 1 ? o.after > o.before : o.after < o.before),
        ),
      );
    }
    assert.deepEqual(await api.overview(2), []);
    assert.deepEqual(await api.board(2), []);
    assert.deepEqual(await map.visible(2, 2), []);
    await assert.rejects(map.detail(2, 2, 226), (e) => e.getStatus() === 404);
    const feed = await api.reports();
    assert.deepEqual(
      feed.map((r) => r.status),
      expectedReports,
    );
    for (const r of feed)
      assert.deepEqual(Object.keys(r).sort(), ['at', 'status']);
    assert.deepEqual(
      await db.query(
        'SELECT "userId","factionZone" FROM colonies JOIN galaxy_fields USING ("starSystemId")',
      ),
      [{ userId: 41, factionZone: 'NEUTRAL' }],
    );
  }
  await checkPilot(61, ['REBEL']);
  assert.equal((await overview(41)).status, 'REBEL');
  assert.equal((await overview(1)).orders[0].done, true);
  const reports = await api.reports();
  assert.deepEqual(reports, [{ status: 'REBEL', at: reports[0].at }]);
  assert.equal((await current()).ships[0].supplyStock, 13);
  assert.equal((await current()).supplyName, 'Doonium');
  assert.equal(
    (
      await db.query(
        'SELECT amount FROM cargo_items WHERE "commodityId"=800000001',
      )
    )[0].amount,
    100,
  );
  assert.equal((await current()).orders[0].after, 61);
  await assert.rejects(api.settle(1, id, 1), /offener/);
  const scan = await api.accept(1, 226, 'SCAN');
  await db.query(
    'UPDATE spacecraft_modules SET integrity=0 WHERE "spacecraftId"=1',
  );
  await assert.rejects(api.settle(1, scan.id, 1), /sensoren/);
  await db.query(
    'UPDATE spacecraft_modules SET integrity=100 WHERE "spacecraftId"=1',
  );
  await db.query('UPDATE spacecraft SET "runtimeSystems"=\'{}\' WHERE id=1');
  await assert.rejects(api.settle(1, scan.id, 1), /sensoren/);
  await api.settle(1, scan.id, null);
  await assert.rejects(api.settle(1, scan.id, 1), /offener/);
  const expired = await api.accept(1, 226, 'SCAN');
  await db.query(
    'UPDATE civil_war_mission SET game_day=game_day-1 WHERE id=$1',
    [expired.id],
  );
  await assert.rejects(api.settle(1, expired.id, 1), /offener/);
  const other = await api.accept(41, 226, 'SCAN');
  await db.query('DELETE FROM system_explorations WHERE "userId"=41');
  await assert.rejects(api.settle(41, other.id, 41), /Ziel/);
  await db.query('INSERT INTO system_explorations VALUES (41,226)');
  await db.query('DELETE FROM crew_assignments WHERE "spacecraftId"=41');
  await assert.rejects(api.settle(41, other.id, 41), /Schiff/);
  await db.query('INSERT INTO crew_assignments VALUES (41)');
  assert.equal((await api.settle(41, other.id, 41)).after, 59);
  await checkPilot(59, ['REBEL_INFLUENCE', 'REBEL']);
  const cargo = await api.accept(41, 226, 'SUPPLY');
  assert.equal((await api.settle(41, cargo.id, 41)).after, 56);
  await checkPilot(56, ['REBEL_INFLUENCE', 'REBEL']);
  assert.equal((await current()).ships[0].supplyStock, 13);
  assert.equal((await current()).used, 3);
  assert.equal((await overview(41)).orders.length, 2);
  assert.equal((await api.board(41))[0].used, 5);
  assert.equal(
    (await db.query('SELECT * FROM cargo_items WHERE "spacecraftId"=41'))
      .length,
    0,
  );
  const pending = await api.accept(1, 226, 'SCAN');
  await db.query('UPDATE users SET "factionId"=2 WHERE id=1');
  await assert.rejects(api.settle(1, pending.id, 1), /Ziel/);
  await checkUnevenTeams(db, api);
  // Identical preconditions for each timed delivery in this isolated schema.
  const timings = [];
  for (let i = 0; i < 55; i++) {
    await db.query(`
      DELETE FROM civil_war_contribution WHERE account_id=41;
      DELETE FROM civil_war_mission WHERE account_id=41;
      UPDATE civil_war_front SET score=0 WHERE system_id=226;
      INSERT INTO cargo_items VALUES (41,800000276,10);
    `);
    const job = await api.accept(41, 226, 'SUPPLY');
    const start = performance.now();
    const result = await api.settle(41, job.id, 41);
    if (i >= 5) timings.push(performance.now() - start);
    assert.equal(result.delta, -3);
  }
  console.log('M5 supply p95 ms', timings.sort((a, b) => a - b)[47]);
  await migration.down(db);
}

// Six deliveries race for five slots. Only successful transactions may spend cargo.
async function checkUnevenTeams(db, api) {
  await db.query(`TRUNCATE civil_war_mission,civil_war_contribution;
 UPDATE civil_war_front SET score=0;
 INSERT INTO system_explorations SELECT id,226 FROM generate_series(5,10) id;
 INSERT INTO layer_knowledge SELECT id,2,'KNOWN' FROM generate_series(5,10) id;
 INSERT INTO cargo_items SELECT id,800000276,10 FROM generate_series(5,10) id;`);
  const team = [5, 6, 7, 8, 9, 10];
  const jobs = await Promise.all(
    team.map((user) => api.accept(user, 226, 'SUPPLY')),
  );
  const results = await Promise.allSettled(
    jobs.map((job, i) => api.settle(team[i], job.id, team[i])),
  );
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.match(failed[0].reason.message, /Tageslimit/);
  assert.deepEqual(
    await db.query(
      'SELECT "spacecraftId",amount FROM cargo_items WHERE "spacecraftId" BETWEEN 5 AND 10',
    ),
    [{ spacecraftId: team[results.indexOf(failed[0])], amount: 10 }],
  );
  assert.equal((await api.board(5))[0].score, 15);
  const solo = await api.accept(41, 226, 'SCAN');
  assert.equal((await api.settle(41, solo.id, 41)).after, 13);
  assert.deepEqual(await api.reports(), []);
  await db.query('TRUNCATE civil_war_mission,civil_war_contribution');
}
