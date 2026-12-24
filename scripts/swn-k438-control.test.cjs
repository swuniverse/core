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
    const migration = new CivilWarControl20270111090000();
    await migration.up(db);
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
    await migration.down(db);
  },
);
