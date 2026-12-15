import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import { commissionShip } from '../../modules/spacecraft/ship-commissioning';
import { DataSource } from 'typeorm';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { ShipEditorService } from '../../modules/game-data/ship-editor.service';
import {
  validateClass,
  validateRump,
} from '../../modules/game-data/ship-editor-validation';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from './database';

describe('Ship editor', () => {
  let db: DataSource;
  let editor: ShipEditorService;
  let data: GameDataService;
  let log: GameDataChangeLogService;
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    await resetDatabase(db);
    data = new GameDataService(db);
    await data.onModuleInit();
    log = new GameDataChangeLogService(db);
    editor = new ShipEditorService(db, data, log);
  });
  afterAll(async () => db?.destroy());

  it('accepts existing definitions and rejects unknown references and injected cost keys', async () => {
    const { classes, rumps } = await editor.list();
    rumps.forEach(validateRump);
    for (const c of classes) {
      try {
        validateClass(c, data);
      } catch (e) {
        throw new Error(c.key + ' ' + String(e));
      }
    }
    expect(() =>
      validateClass({ ...classes[0], unlockTechId: 99999999 }, data),
    ).toThrow('Forschung');
    expect(() =>
      validateClass(
        {
          ...classes[0],
          buildCosts: [{ commodityId: 800000001, amount: 1, position: 2 } as never],
        },
        data,
      ),
    ).toThrow('position');
  });

  it('edits the X-Wing rump independently and rolls back if audit fails', async () => {
    const user = await createUser(db, { isAdmin: true });
    const { rumps } = await editor.list();
    const key = 'REBEL_FIGHTER_X_WING';
    const bWing = 'REBEL_FIGHTER_B_WING';
    const x = rumps.find((r) => r.shipClassKey === key)!;
    const before = data.getShipyardRumpStats(bWing);
    const station = rumps.find((r) => r.shipClassKey === 'REBEL_CONSTRUCTION')!;
    expect(station).not.toHaveProperty('moduleLevel');
    await editor.change(user.id, 'rumps', station.shipClassKey, station);
    await editor.change(user.id, 'rumps', key, { ...x, epsCost: 123 });
    expect(data.getShipyardRumpStats(key)?.epsCost).toBe(123);
    expect(data.getShipyardRumpStats(bWing)).toEqual(before);
    expect(await log.list({ domain: 'rump', entityKey: key })).toHaveLength(1);
    jest.spyOn(log, 'record').mockRejectedValueOnce(new Error('audit'));
    await expect(
      editor.change(user.id, 'rumps', key, { ...x, epsCost: 456 }),
    ).rejects.toThrow('audit');
    expect(
      (await editor.list()).rumps.find((r) => r.shipClassKey === key),
    ).toMatchObject({ epsCost: 123 });
    await editor.change(user.id, 'rumps', key, x);
  });
  it('keeps entered crew and empty hangar lists after reload and restart', async () => {
    const user = await createUser(db, { isAdmin: true });
    const key = 'REBEL_FIGHTER_X_WING';
    const old = await editor.list();
    const x = old.classes.find((row) => row.key === key)!;
    const h = old.hangar.find((row) => row.shipClassKey === key)!;
    try {
      await editor.change(user.id, 'classes', key, { ...x, crewMax: 5 });
      await editor.change(user.id, 'hangar', key, {
        ...h,
        buildCosts: [],
        defaultModuleCommodityIds: [],
      });
      expect(data.getShipClassDefByKey(key)).toMatchObject({
        crewMin: 1,
        crewMax: 5,
      });
      expect(data.getHangarShipDef(key)).toMatchObject({
        buildCosts: [],
        defaultModuleCommodityIds: [],
      });
      const restarted = new GameDataService(db);
      await restarted.onModuleInit();
      expect(restarted.getShipClassDefByKey(key)).toMatchObject({
        crewMin: 1,
        crewMax: 5,
      });
      expect(
        restarted.getShipClassDefByKey('REBEL_FIGHTER_B_WING'),
      ).toMatchObject({ crewMin: 1, crewMax: 2 });
      expect(restarted.getHangarShipDef(key)).toMatchObject({
        buildCosts: [],
        defaultModuleCommodityIds: [],
      });
      const hull = await db
        .getRepository(ShipClassDef)
        .findOneByOrFail({ key });
      const layer = await db
        .getRepository('Layer')
        .save({ name: 'Werft', width: 1, height: 1 });
      const fieldType = await db
        .getRepository('GalaxyFieldType')
        .findOneByOrFail({});
      const field = await db
        .getRepository('GalaxyField')
        .save({ layerId: layer.id, cx: 1, cy: 1, fieldTypeId: fieldType.id });
      const location = await db
        .getRepository('SpaceLocation')
        .findOneByOrFail({ galaxyFieldId: field.id });
      const ship = await db.transaction((manager) =>
        commissionShip(manager, restarted, {
          hull,
          userId: user.id,
          name: 'Neubau',
          locationId: location.id,
          fit: [],
          load: 'EMPTY',
          crew: 'NONE',
        }),
      );
      expect(ship).toMatchObject({ crewRequired: 1, crewMax: 5 });
      const [[stored], children] = await Promise.all([
        db.query(
          'SELECT "crewMin","crewMax" FROM ship_class_defs WHERE key=$1',
          [key],
        ),
        db.query(
          `SELECT position FROM ship_class_hangar_costs WHERE "shipClassKey"=$1 AND phase='build'`,
          [key],
        ),
      ]);
      expect(stored).toEqual({ crewMin: 1, crewMax: 5 });
      expect(children).toEqual([]);
    } finally {
      await editor.change(user.id, 'classes', key, x);
      await editor.change(user.id, 'hangar', key, h);
    }
  });
  it('stores the layout order and graphics without expanding slots at reload', async () => {
    const user = await createUser(db, { isAdmin: true });
    const key = 'REBEL_FIGHTER_X_WING';
    const layout = (await editor.list()).layouts.find(
      (row) => row.shipClassKey === key,
    )!;
    try {
      const slots = layout.slots
        .slice()
        .reverse()
        .map((slot, order) => ({ ...slot, order }));
      await editor.change(user.id, 'layouts', key, {
        ...layout,
        slots,
        imageKey: 'corvette-layout',
      });
      expect(data.getShipClassSlotRuleForShipClass({ key })).toEqual({
        ...layout,
        slots,
        imageKey: 'corvette-layout',
      });
      const restarted = new GameDataService(db);
      await restarted.onModuleInit();
      expect(
        restarted.getShipClassSlotRuleForShipClass({ key })?.slots,
      ).toEqual(slots);
    } finally {
      await editor.change(user.id, 'layouts', key, layout);
    }
  });
});
