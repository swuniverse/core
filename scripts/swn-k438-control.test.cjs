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
const {
  FrontMissions20270113090000,
} = require('../apps/backend/src/database/migrations/20270113090000-front-missions.ts');
const {
  FrontMissionTargets20270114090000,
} = require('../apps/backend/src/database/migrations/20270114090000-front-mission-targets.ts');
const {
  FrontSupplyGoods20270115090000,
} = require('../apps/backend/src/database/migrations/20270115090000-front-supply-goods.ts');
const {
  FrontPositions20270116090000,
} = require('../apps/backend/src/database/migrations/20270116090000-front-positions.ts');
const {
  FrontMissionsService,
} = require('../apps/backend/src/modules/starmap/front-missions.service.ts');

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
 CREATE TABLE space_locations (id int PRIMARY KEY,"galaxyFieldId" int,"systemFieldId" int);
 CREATE TABLE system_fields (id int,"starSystemId" int,sx int,sy int,"isPassable" boolean,"celestialObjectId" int,effects text,"fieldTypeId" int DEFAULT 1);
 CREATE TABLE galaxy_field_types AS SELECT * FROM (VALUES (1,NULL),(2,'["LSS_BLOCKADE"]')) t(id,effects);
 CREATE TABLE celestial_objects ("systemId" int,"posX" int,"posY" int,"classId" int);
 CREATE TABLE spacecraft (id serial PRIMARY KEY,"userId" int,"locationId" int,kind text DEFAULT 'SHIP',"privateToUserId" int);
 CREATE TABLE commodity_defs AS SELECT id,'Ware '||id AS name FROM generate_series(800000270,800000380) id;
 CREATE TABLE messages ("deliveryKey" text UNIQUE);
 ALTER TABLE users ADD PRIMARY KEY(id);
 `);
    // Existing colony and territory predate all front migrations.
    await sql(
      'CREATE TABLE colonies AS SELECT 7 id, 41 "userId", 226 "starSystemId", 5 "celestialObjectId"',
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
    const missions = new FrontMissions20270113090000();
    await missions.up(db);
    const missionTargets = new FrontMissionTargets20270114090000();
    await missionTargets.up(db);
    // A supply mission from before keeps asking for 10 Doonium.
    await sql("INSERT INTO civil_war_mission(account_id,system_id,faction,game_day,kind) VALUES(80,226,2,'2026-12-26','SUPPLY'),(80,226,2,'2026-12-26','SCAN')");
    const supplyGoods = new FrontSupplyGoods20270115090000();
    await supplyGoods.up(db);
    assert.deepEqual(
      await sql('SELECT supply_commodity_id id,supply_amount amount FROM civil_war_mission ORDER BY kind'),
      [{ id: null, amount: null }, { id: 800000276, amount: 10 }],
    );
    await sql('TRUNCATE civil_war_mission');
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
    // A season reset removes the systems and deals their names anew at the same positions.
    const positions = new FrontPositions20270116090000();
    const systems = await sql('SELECT * FROM star_systems');
    await positions.up(db);
    await sql("UPDATE civil_war_front SET score=9 WHERE system_id=226");
    await service.initialize(db.manager);
    assert.equal(await score(), 9);
    await sql('DELETE FROM star_systems');
    assert.equal((await sql('SELECT * FROM civil_war_front')).length, 0);
    for (const s of systems)
      await sql('INSERT INTO star_systems VALUES($1,$2,$3,$4,$5)', [s.id, 'Neu ' + s.id, s.cx, s.cy, s.layerId]);
    await service.initialize(db.manager);
    assert.equal((await sql('SELECT * FROM civil_war_front WHERE score=0')).length, 5);
    await positions.down(db);
    assert.equal((await sql('SELECT * FROM civil_war_eligible')).length, 0);
    await positions.up(db);
    for (const s of systems) await sql('UPDATE star_systems SET name=$2 WHERE id=$1', [s.id, s.name]);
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
      // Only full control by the own side earns the bonus, and a system pays it once a week.
      assert.deepEqual(
        [up.prestige, up.takeoverBonus, down.prestige, down.takeoverBonus],
        [bound === 60 ? 14 : 4, bound === 60 ? 10 : 0, bound === -61 ? 14 : 4, bound === -61 ? 10 : 0],
      );
      assert.equal(up.beforeStatus, down.afterStatus);
      assert.equal(await score(), bound);
    }
    assert.equal((await credit(14)).takeoverBonus, 0);
    await sql("UPDATE civil_war_contribution SET game_day=game_day-7 WHERE takeover_bonus>0");
    await credit(54);
    assert.equal((await credit(15)).takeoverBonus, 10);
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
    await supplyGoods.down(db);
    await missionTargets.down(db);
    await missions.down(db);
    await index.down(db);
    await migration.down(db);
    assert.deepEqual(await legacy(), original);
  },
);

async function checkMissions(db) {
  const sql = (q, args) => db.query(q, args);
  await sql(`
 UPDATE layers SET "isNoobzone"=false;
 TRUNCATE civil_war_contribution;
 UPDATE civil_war_front SET score=0;
 INSERT INTO system_fields VALUES (1,226,1,1,true,null),(2,226,2,1,true,null),(3,226,3,1,true,null),
  (4,226,4,1,false,null),(5,226,5,1,true,5),(6,226,6,1,true,null),(7,226,7,1,true,null),(8,226,8,1,true,null),
  (21,197,1,1,true,null),(22,197,2,1,true,null),(23,197,3,1,true,null);
  -- The long range sensors cannot see these or count ships there, so nothing is ever hidden there.
 INSERT INTO system_fields VALUES (9,226,9,1,true,null,'["LSS_MALFUNCTION"]',1),(10,226,10,1,true,null,null,2),
  (11,226,11,1,true,null,'["NO_SPACECRAFT_COUNT"]',1);
 INSERT INTO space_locations SELECT id+100,null,id FROM system_fields;
 INSERT INTO celestial_objects VALUES (226,6,1,9001);
 INSERT INTO trade_posts VALUES (107,false);
 INSERT INTO spacecraft("userId","locationId",kind) VALUES (1,108,'STATION');
 `);
  const removed = [];
  const booked = [];
  const ships = {
    async spawn(m, { user, kind, locationId }) {
      const [ship] = await m.query(
        'INSERT INTO spacecraft("userId","locationId","privateToUserId") VALUES(0,$1,$2) RETURNING id',
        [locationId, user],
      );
      return { id: ship.id, targetName: kind === 'SUPPLY' ? 'Vigilance' : 'Dawn Runner' };
    },
    async remove(id, user) {
      removed.push(id);
      await sql('DELETE FROM spacecraft WHERE id=$1 AND "privateToUserId"=$2', [id, user]);
    },
  };
  const prestige = {
    async change(user, amount, text, m) {
      assert.ok(m.queryRunner.isTransactionActive);
      booked.push([user, amount]);
    },
  };
  const api = new FrontMissionsService(db, new CivilWarControlService(), ships, prestige);
  assert.deepEqual(await api.access(2), { unlocked: false, notify: null });
  assert.deepEqual(await api.access(41), { unlocked: true, notify: 'front-unlocked:41' });
  // The system inbox uses a unique delivery key and INSERT ... ON CONFLICT DO NOTHING.
  const visits = await Promise.all([api.access(41), api.access(41)]);
  await Promise.all(
    visits.map(({ notify }) =>
      sql('INSERT INTO messages VALUES($1) ON CONFLICT DO NOTHING', [notify]),
    ),
  );
  assert.deepEqual(await sql('SELECT * FROM messages'), [{ deliveryKey: 'front-unlocked:41' }]);
  await sql('INSERT INTO system_explorations VALUES (2,226)');
  assert.equal((await api.access(2)).unlocked, true);
  await sql('DELETE FROM system_explorations WHERE "userId"=2');
  assert.deepEqual(await api.access(41), { unlocked: true, notify: null });
  await sql('UPDATE layers SET "isHidden"=true');
  assert.equal((await api.access(41)).unlocked, false);
  await sql('UPDATE layers SET "isHidden"=false');

  const board = async (user, system = 226) =>
    (await api.board(user)).find((t) => t.systemId === system);
  const orderOf = async (user, kind) => (await board(user)).orders.find((o) => o.kind === kind);
  const row = async (id) =>
    (await sql('SELECT target_ship_id ship,target_location_id loc FROM civil_war_mission WHERE id=$1', [id]))[0];
  // Goods and amounts change daily, so the test asks the board.
  const deliver = async (user, ship, amount, commodity) => {
    const [o] = await sql('SELECT supply_commodity_id id FROM civil_war_mission WHERE target_ship_id=$1', [ship]);
    return db.transaction((m) => api.deliver(m, user, ship, commodity ?? o?.id ?? 1, amount));
  };

  assert.equal((await api.board(2)).length, 0);
  await assert.rejects(api.accept(2, 226, 'SCAN'), /Ziel/);
  await assert.rejects(api.accept(1, 242, 'SCAN'), /Ziel/);
  for (const kind of ['toString', 'OTHER'])
    await assert.rejects(api.accept(1, 226, kind), /Unbekannter/);
  assert.deepEqual((await board(1)).missions, [
    { kind: 'SCAN', points: 2, prestige: 4 },
    { kind: 'IDENTIFY', points: 2, prestige: 4 },
    { kind: 'SUPPLY', points: 3, prestige: 6 },
  ]);

  // Supply: real goods on one certain ship, also in parts.
  await sql('UPDATE civil_war_front SET score=58 WHERE system_id=226');
  const { supply: need } = await board(1);
  assert.ok(need.amount >= 20 && need.name === 'Ware ' + need.commodityId);
  const supply = await api.accept(1, 226, 'SUPPLY');
  assert.deepEqual(Object.keys(supply), ['id']);
  // Ships are not pointed out: the sensors count them like any other contact.
  assert.deepEqual(await api.sightings(1, 226), []);
  await assert.rejects(api.accept(1, 226, 'SUPPLY'), /bereits/);
  const { ship, loc: used } = await row(supply.id);
  assert.ok([101, 102, 103].includes(used));
  assert.equal(await deliver(1, 999, 10), null);
  assert.equal(await deliver(41, ship, 10), null);
  await assert.rejects(deliver(1, ship, 1, 800000001), new RegExp('nur ' + need.name));
  await assert.rejects(deliver(1, ship, need.amount + 1), new RegExp('nur noch ' + need.amount));
  assert.deepEqual(await deliver(1, ship, 4), { result: null });
  await assert.rejects(deliver(1, ship, need.amount - 3), new RegExp('nur noch ' + (need.amount - 4)));
  const open = await orderOf(1, 'SUPPLY');
  assert.deepEqual(open.supply, need);
  assert.deepEqual(
    [open.progress, open.after, open.targetName, open.lost, 'x' in open, 'y' in open],
    [4, null, 'Vigilance', false, false, false],
  );
  await sql('UPDATE civil_war_front SET score=99 WHERE system_id=226');
  await assert.rejects(deliver(1, ship, 1), /Kontrollgrenze/);
  await sql('UPDATE civil_war_front SET score=58 WHERE system_id=226');
  const twice = await Promise.allSettled([1, 2].map(() => deliver(1, ship, need.amount - 4)));
  assert.equal(twice.filter((r) => r.status === 'fulfilled').length, 1);
  const { result } = twice.find((r) => r.status === 'fulfilled').value;
  assert.deepEqual(
    { ...result, at: 0 },
    { id: supply.id, at: 0, systemId: 226, systemName: 'Taris', kind: 'SUPPLY', targetName: 'Vigilance',
      faction: 1, before: 58, after: 61, prestige: 16, takeoverBonus: 10 },
  );
  assert.deepEqual(booked, [[1, 16]]);
  await assert.rejects(deliver(1, ship, 1), /keine Lieferung/);
  await api.removeShip(ship, 1);
  const finished = await orderOf(1, 'SUPPLY');
  assert.deepEqual([finished.after, finished.prestige, finished.lost], [61, 16, false]);
  const [log] = await api.history(1);
  assert.deepEqual({ ...log, at: 0 }, { ...result, at: 0 });
  assert.deepEqual(await api.history(41), []);

  // Every view of the front agrees.
  const map = new CivilWarQueryService(db);
  const overview = async (user) => (await api.overview(user)).find((t) => t.systemId === 226);
  async function checkPilot(score, expectedReports) {
    for (const user of [1, 41]) {
      const field = await map.detail(user, 2, 226);
      const summary = await overview(user);
      assert.deepEqual([field.score, summary.score, (await board(user)).score], [score, score, score]);
      assert.equal(field.status, controlStatus(score));
      assert.equal(summary.status, field.status);
    }
    assert.deepEqual(await api.overview(2), []);
    assert.deepEqual(await map.visible(2, 2), []);
    const feed = await api.reports();
    assert.deepEqual(feed.map((r) => r.status), expectedReports);
    for (const r of feed) assert.deepEqual(Object.keys(r).sort(), ['at', 'status']);
  }
  await checkPilot(61, ['REBEL']);
  assert.deepEqual((await overview(1)).orders, [{ kind: 'SUPPLY', done: true }]);

  // Fields of earlier days come last: 1 to 3 are free, two of them known.
  const known = await sql(`INSERT INTO civil_war_mission(account_id,system_id,faction,game_day,kind,target_location_id)
 SELECT 1,226,1,'2026-01-01',kind,loc FROM (VALUES ('SCAN',101),('IDENTIFY',103)) t(kind,loc)
 WHERE loc<>$1 RETURNING target_location_id loc`, [used]);
  const fresh = [101, 102, 103].filter((l) => l !== used && !known.some((k) => k.loc === l));

  // Scan: only the target field counts. The day's points are reserved on acceptance.
  const scan = await api.accept(1, 226, 'SCAN');
  await assert.rejects(api.accept(1, 226, 'IDENTIFY'), /über 5 Punkten/);
  const { loc } = await row(scan.id);
  if (fresh.length) assert.ok(fresh.includes(loc));
  // Only the sensors learn the position, and only of the player's own open mission in that system.
  assert.deepEqual(await api.sightings(1, 226), [{ x: loc - 100, y: 1 }]);
  assert.deepEqual([await api.sightings(41, 226), await api.sightings(1, 197)], [[], []]);
  assert.equal(await api.scanned(1, { locationId: loc + 50 }), null);
  assert.equal(await api.scanned(41, { locationId: loc }), null);
  assert.equal(await api.scanned(1, { shipId: loc }), null);
  await assert.rejects(api.cancel(41, scan.id), /offener/);
  await api.cancel(1, scan.id);
  assert.deepEqual(await api.sightings(1, 226), []);
  assert.equal(await api.scanned(1, { locationId: loc }), null);
  const again = await api.accept(1, 226, 'SCAN');
  const scans = await Promise.all(
    [0, 1].map(async () => api.scanned(1, { locationId: (await row(again.id)).loc })),
  );
  assert.equal(scans.filter(Boolean).length, 1);
  assert.equal((await board(1)).used, 5);
  await checkPilot(63, ['REBEL']);

  // Identification: the name stays hidden until the scan, the ship leaves afterwards.
  const find = await api.accept(41, 226, 'IDENTIFY');
  const contact = (await row(find.id)).ship;
  assert.equal((await orderOf(41, 'IDENTIFY')).targetName, null);
  assert.deepEqual(await api.sightings(41, 226), []);
  await assert.rejects(deliver(41, contact, 1), /keine Lieferung/);
  await sql('DELETE FROM system_explorations WHERE "userId"=41');
  await assert.rejects(api.scanned(41, { shipId: contact }), /Ziel/);
  await sql('INSERT INTO system_explorations VALUES (41,226)');
  const found = await api.scanned(41, { shipId: contact });
  assert.deepEqual([found.after, found.targetName, found.prestige], [61, 'Dawn Runner', 4]);
  assert.equal(removed.at(-1), contact);
  assert.equal((await orderOf(41, 'IDENTIFY')).targetName, 'Dawn Runner');

  // A destroyed target cannot be swapped for a new one on the same day.
  const doomed = await api.accept(41, 226, 'SUPPLY');
  await sql('DELETE FROM spacecraft WHERE id=$1', [(await row(doomed.id)).ship]);
  assert.equal((await orderOf(41, 'SUPPLY')).lost, true);
  await assert.rejects(api.cancel(41, doomed.id), /verloren/);
  await assert.rejects(api.accept(41, 226, 'SUPPLY'), /verloren/);
  await api.accept(41, 226, 'SCAN');

  // Expired missions no longer count, and maintenance removes their ships only.
  await sql('INSERT INTO system_explorations VALUES (2,197),(2,226)');
  const old = await api.accept(2, 226, 'IDENTIFY');
  const kept = await api.accept(2, 197, 'SUPPLY');
  const stale = (await row(old.id)).ship;
  await sql('UPDATE civil_war_mission SET game_day=game_day-1 WHERE id=$1', [old.id]);
  assert.equal(await api.scanned(2, { shipId: stale }), null);
  assert.equal(await api.removeLeftovers(), 1);
  assert.equal(removed.at(-1), stale);
  const keptShip = (await row(kept.id)).ship;
  assert.ok(keptShip);
  await sql('UPDATE users SET "factionId"=2 WHERE id=2');
  await assert.rejects(deliver(2, keptShip, 10), /Ziel/);
  await api.cancel(2, kept.id);
  assert.equal(removed.at(-1), keptShip);

  await checkUnevenTeams(db, api, deliver, row);
}

// Six deliveries race for five slots of the faction. The sixth is refused as a whole.
async function checkUnevenTeams(db, api, deliver, row) {
  await db.query(`TRUNCATE civil_war_mission,civil_war_contribution;
 UPDATE civil_war_front SET score=0;
 INSERT INTO system_fields SELECT id,226,id,2,true,null FROM generate_series(31,40) id;
 INSERT INTO space_locations SELECT id+100,null,id FROM generate_series(31,40) id;
 INSERT INTO system_explorations SELECT id,226 FROM generate_series(5,10) id;
 INSERT INTO layer_knowledge SELECT id,2,'KNOWN' FROM generate_series(5,10) id;`);
  const team = [5, 6, 7, 8, 9, 10];
  const jobs = await Promise.all(team.map((user) => api.accept(user, 226, 'SUPPLY')));
  const { supply: need } = (await api.board(5))[0];
  const start = performance.now();
  const results = await Promise.allSettled(
    jobs.map(async (job, i) => deliver(team[i], (await row(job.id)).ship, need.amount)),
  );
  console.log('Six deliveries ms', performance.now() - start);
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(failed.length, 1);
  assert.match(failed[0].reason.message, /Tageslimit/);
  const late = jobs[results.indexOf(failed[0])];
  const [{ progress }] = await db.query('SELECT progress FROM civil_war_mission WHERE id=$1', [late.id]);
  assert.equal(progress, 0);
  assert.equal((await api.board(5))[0].score, 15);
  await db.query('TRUNCATE civil_war_mission,civil_war_contribution');
}
