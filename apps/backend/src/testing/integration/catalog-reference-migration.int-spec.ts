import { DataSource } from 'typeorm';
import { migrateCatalogReferences } from '../../database/migrations/support/catalog-references-v1';
describe('Catalog reference migration preserves game state', () => {
  let db: DataSource;
  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url: process.env.INTEGRATION_DATABASE_URL,
    }).initialize();
    await db.query('CREATE SCHEMA catalog_reference_test');
    await db.query('SET search_path TO catalog_reference_test');
    await db.query(
      `CREATE TABLE users(id integer PRIMARY KEY,faction text,"isNpc" boolean);CREATE TABLE trade_posts("ownerId" integer,"networkId" integer);CREATE TABLE trade_shoutbox_entries("networkId" integer);CREATE TABLE basic_trade_rates("networkId" integer,"commodityId" integer,"dateMs" bigint,value integer);CREATE TABLE orders(id integer PRIMARY KEY,"userId" integer,"commodityId" integer,amount integer,progress integer,snapshot jsonb);CREATE TABLE research("userId" integer,"techId" integer,"targetTechId" integer,progress integer);`,
    );
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE users,trade_posts,trade_shoutbox_entries,basic_trade_rates,orders,research',
    );
  });
  afterAll(async () => {
    await db.query('DROP SCHEMA catalog_reference_test CASCADE');
    await db.destroy();
  });
  it('uses faction context for repeated tech IDs and changes only typed catalog references', async () => {
    await db.query(
      `INSERT INTO users VALUES(1,'REBEL_ALLIANCE',false),(2,'GALACTIC_EMPIRE',false);INSERT INTO orders VALUES(42,1,2,11010100,1001,'{"buildingId":11010100,"fieldType":101,"commodityId":2,"colonyId":11010100,"amount":2,"quantity":1001}');INSERT INTO research VALUES(1,60500,60500,70),(2,60500,60500,65);INSERT INTO basic_trade_rates VALUES(1,2,1111,9999);`,
    );
    await db.transaction((m) => migrateCatalogReferences(m.queryRunner!));
    expect(await db.query('SELECT * FROM orders')).toEqual([
      {
        id: 42,
        userId: 1,
        commodityId: 800000276,
        amount: 11010100,
        progress: 1001,
        snapshot: {
          buildingId: 800300013,
          fieldType: 801000001,
          commodityId: 800000276,
          colonyId: 11010100,
          amount: 2,
          quantity: 1001,
        },
      },
    ]);
    expect(await db.query('SELECT * FROM research ORDER BY "userId"')).toEqual([
      { userId: 1, techId: 800900459, targetTechId: 800900459, progress: 70 },
      { userId: 2, techId: 800900216, targetTechId: 800900216, progress: 65 },
    ]);
    expect(await db.query('SELECT * FROM basic_trade_rates')).toEqual([
      {
        networkId: 800100001,
        commodityId: 800000276,
        dateMs: '1111',
        value: 9999,
      },
    ]);
  });
  it('refuses ambiguous NPC/player network history and rolls the transaction back', async () => {
    await db.query(
      `INSERT INTO users VALUES(1,'REBEL_ALLIANCE',false);INSERT INTO trade_posts VALUES(1,1);INSERT INTO trade_shoutbox_entries VALUES(1);INSERT INTO basic_trade_rates VALUES(1,2,1111,9999);`,
    );
    await expect(
      db.transaction((m) => migrateCatalogReferences(m.queryRunner!)),
    ).rejects.toThrow('mehrdeutige NPC-/Spielerhandelsnetzreferenzen');
    expect(
      (await db.query('SELECT "networkId" FROM basic_trade_rates'))[0]
        .networkId,
    ).toBe(1);
  });
  it('refuses target collisions without changing quantities or reference IDs', async () => {
    await db.query(
      `INSERT INTO users VALUES(1,'REBEL_ALLIANCE',false);INSERT INTO orders VALUES(42,1,800000276,30,0,'{}');`,
    );
    await expect(
      db.transaction((m) => migrateCatalogReferences(m.queryRunner!)),
    ).rejects.toThrow('SWU-Ziel-ID bereits im Altbestand');
    expect((await db.query('SELECT amount FROM orders'))[0].amount).toBe(30);
  });
});
