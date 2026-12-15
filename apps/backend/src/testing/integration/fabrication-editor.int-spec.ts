import { DataSource } from 'typeorm';
import { FabricationEditorService } from '../../modules/game-data/fabrication-editor.service';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import {
  validateItem,
  validateModule,
  validateStats,
} from '../../modules/game-data/fabrication-validation';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from './database';

describe('Fabrication editor', () => {
  let db: DataSource;
  let editor: FabricationEditorService;
  let data: GameDataService;
  let log: GameDataChangeLogService;
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    await resetDatabase(db);
    data = new GameDataService(db);
    await data.onModuleInit();
    log = new GameDataChangeLogService(db);
    editor = new FabricationEditorService(db, data, log);
  });
  afterAll(async () => db?.destroy());

  it('accepts existing data but rejects invalid schema values and references', async () => {
    const { modules, items, stats } = await editor.list();
    for (const m of modules) validateModule(m, m);
    for (const i of items) validateItem(i, data);
    for (const { commodityName, ...s } of stats) {
      expect(commodityName).toEqual(expect.any(String));
      validateStats(s, data);
    }
    const m = modules[0];
    expect(() => validateModule({ ...m, maxLevel: 11 })).toThrow('maxLevel');
    expect(() => validateModule({ ...m, secret: {} })).toThrow(
      'tibannaConsumption',
    );
    expect(() => validateModule({ ...m, public: { baseDamage: 4 } })).toThrow(
      'baseDamage',
    );
    expect(() =>
      validateModule({ ...m, costs: { ...m.costs, buildTime: 0 } }),
    ).toThrow('buildTime');
    expect(() =>
      validateItem(
        { ...items[0], costs: [{ commodityId: 99999999, amount: 1 }] },
        data,
      ),
    ).toThrow('Kosten');
    const { commodityName: _name, ...firstStats } = stats[0];
    expect(_name).toEqual(expect.any(String));
    expect(() => validateStats({ ...firstStats, level: -1 }, data)).toThrow(
      'level',
    );
  });

  it('keeps noninstallable goods explicitly empty after an edit and restart', async () => {
    const user = await createUser(db, { isAdmin: true });
    const original = (await editor.list()).items.find(i => i.itemKey === 'component.repair.spare-part')!;
    try {
      await editor.change(user.id, 'items', original.itemKey, { ...original, displayName: 'Sensor Torpedo-Werfer' });
      const restarted = new GameDataService(db);
      await restarted.onModuleInit();
      expect(restarted.getFabricationItem(original.itemKey)).toMatchObject({ moduleLevel: null, shipyardType: null, shipyardGroup: null });
      expect(restarted.isShipyardModuleAllowedForShipClass(restarted.getFabricationItem(original.itemKey)!, { key: 'REBEL_FIGHTER_X_WING', category: 'FIGHTER' })).toBe(false);
      await expect(editor.change(user.id, 'items', original.itemKey, { ...original, shipyardType: 'EPS' })).rejects.toThrow();
    } finally {
      await editor.change(user.id, 'items', original.itemKey, original);
    }
  });

  it('saves all three kinds, reloads after commit, counts references and rolls back on audit failure', async () => {
    const { id } = await createUser(db, { isAdmin: true });
    const { modules, items, stats } = await editor.list();
    const m = { ...modules[0], name: 'Testmodul Ä' };
    const output = data
      .getAllCommodities()
      .find(
        (c) =>
          !data.getFabricationItemByOutputCommodity(c.id) &&
          !data.getShipyardModuleStats(c.id) &&
          c.id > 0,
      );
    if (!output) throw new Error('Keine freie Ausgabeware');
    const outputCommodityId = output.id;
    const i = {
      ...items[0],
      itemKey: 'test.editor',
      outputCommodityId,
      moduleType: m.name,
      moduleLevel: 1,
      shipyardType: 'HULL' as const,
      shipyardGroup: 'DEFENSE_SYSTEMS' as const,
    };
    const { commodityName: _name, ...originalStats } = stats[0];
    expect(_name).toEqual(expect.any(String));
    const s = { ...originalStats, outputCommodityId, level: 1,
      shipyardType: 'HULL' as const, shipyardGroup: 'DEFENSE_SYSTEMS' as const };
    const key = String(outputCommodityId);
    await editor.change(id, 'modules', undefined, m);
    await editor.change(id, 'modules', m.name, { ...m, category: 'HULL' });
    expect(
      data.getModulesByCategory('hull').some((x) => x.name === m.name),
    ).toBe(true);
    await editor.change(id, 'items', undefined, i);
    await editor.change(id, 'stats', undefined, s);
    await editor.change(id, 'stats', key, { ...s, crew: 9 });
    expect(data.getFabricationItem(i.itemKey)?.shipyardModuleStats?.crew).toBe(
      9,
    );
    await editor.change(id, 'items', i.itemKey, {
      ...i,
      costs: [],
      shipyardType: 'EPS',
    });
    expect(data.getFabricationItem(i.itemKey)).toMatchObject({
      costs: [],
      shipyardType: 'EPS',
    });
    expect(data.getShipyardModuleStats(outputCommodityId)).toMatchObject({ shipyardType: 'EPS' });
    const { shipyardModuleStats: _stats, ...renamedItem } = data.getFabricationItem(i.itemKey)!;
    expect(_stats).toBeDefined();
    await editor.change(id, 'items', i.itemKey, {
      ...renamedItem,
      displayName: 'Sensor Torpedo-Werfer',
    });
    expect(data.getFabricationItem(i.itemKey)).toMatchObject({ shipyardType: 'EPS', shipyardGroup: 'DEFENSE_SYSTEMS' });
    await editor.change(id, 'stats', key, { ...s, level: 3, crew: 9 });
    expect(data.getFabricationItem(i.itemKey)).toMatchObject({ moduleLevel: 3, shipyardType: 'HULL' });
    expect(await db.query('SELECT "moduleLevel" FROM fabrication_outputs WHERE "outputCommodityId"=$1', [outputCommodityId]))
      .toEqual([{ moduleLevel: 3 }]);
    await expect(
      editor.change(id, 'modules', m.name, undefined),
    ).rejects.toThrow('Verweise');
    await expect(editor.change(id, 'stats', key, undefined)).rejects.toThrow(
      'Verweise',
    );
    jest.spyOn(log, 'record').mockRejectedValueOnce(new Error('audit'));
    await expect(editor.change(id, 'items', i.itemKey, i)).rejects.toThrow(
      'audit',
    );
    expect(
      (await editor.list()).items.find((x) => x.itemKey === i.itemKey)?.costs,
    ).toEqual([]);
    await db.query(
      `INSERT INTO colony_fabrication_queue ("colonyId","userId","queueType","itemKey","buildingFunctionId","finishesAt") VALUES (1,$1,'MODULE',$2,800400001,now())`,
      [id, i.itemKey],
    );
    await expect(
      editor.change(id, 'items', i.itemKey, undefined),
    ).rejects.toThrow('Verweise');
    await db.query('DELETE FROM colony_fabrication_queue WHERE "itemKey"=$1', [
      i.itemKey,
    ]);
    await db.query(
      `INSERT INTO admin_ship_buildplans (name, "shipClassId", "moduleSelections")
      SELECT 'Testplan',id,$1 FROM ship_class_defs LIMIT 1`,
      [JSON.stringify([{ slotId: 'test', commodityId: outputCommodityId }])],
    );
    await expect(
      editor.change(id, 'items', i.itemKey, undefined),
    ).rejects.toThrow('1 Verweise');
    await db.query("DELETE FROM admin_ship_buildplans WHERE name='Testplan'");
    const [hangar] = await db.query(
      `SELECT h."shipClassKey", h."defaultTorpedoCommodityId",
        COALESCE((SELECT max(position) + 1 FROM ship_class_hangar_modules hm
          WHERE hm."shipClassKey"=h."shipClassKey"), 0) AS position
        FROM ship_class_hangar h ORDER BY h."shipClassKey" LIMIT 1`,
    );
    expect(hangar).toBeDefined();
    await db.query(
      `INSERT INTO ship_class_hangar_modules ("shipClassKey", position, "commodityId")
        VALUES ($1, $2, $3), ($1, $2 + 1, $3)`,
      [hangar.shipClassKey, hangar.position, outputCommodityId],
    );
    await expect(
      editor.change(id, 'items', i.itemKey, undefined),
    ).rejects.toThrow('1 Verweise verhindern das Löschen');
    await db.query(
      'UPDATE ship_class_hangar SET "defaultTorpedoCommodityId"=$2 WHERE "shipClassKey"=$1',
      [hangar.shipClassKey, outputCommodityId],
    );
    await expect(
      editor.change(id, 'items', i.itemKey, undefined),
    ).rejects.toThrow('1 Verweise verhindern das Löschen');
    await db.query(
      'DELETE FROM ship_class_hangar_modules WHERE "shipClassKey"=$1 AND position >= $2',
      [hangar.shipClassKey, hangar.position],
    );
    await expect(
      editor.change(id, 'items', i.itemKey, undefined),
    ).rejects.toThrow('1 Verweise verhindern das Löschen');
    await db.query(
      'UPDATE ship_class_hangar SET "defaultTorpedoCommodityId"=$2 WHERE "shipClassKey"=$1',
      [hangar.shipClassKey, hangar.defaultTorpedoCommodityId],
    );
    await editor.change(id, 'items', i.itemKey, undefined);
    await editor.change(id, 'stats', key, undefined);
    await editor.change(id, 'modules', m.name, undefined);
    expect(data.getFabricationItem(i.itemKey)).toBeUndefined();
    expect(
      (await log.list({ domain: 'module', entityKey: m.name })).map(
        (x) => x.action,
      ),
    ).toEqual(['DELETE', 'UPDATE', 'CREATE']);
  });
});
