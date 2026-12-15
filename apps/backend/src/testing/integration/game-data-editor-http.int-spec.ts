import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import type { AdminGameDataReferences } from '@swuniverse/shared';
import { JwtStrategy } from '../../modules/auth/jwt.strategy';
import { User } from '../../modules/auth/user.entity';
import { AdminGameDataController } from '../../modules/game-data/admin-game-data.controller';
import { ShipEditorController } from '../../modules/game-data/ship-editor.controller';
import { FabricationEditorController } from '../../modules/game-data/fabrication-editor.controller';
import { FabricationEditorService } from '../../modules/game-data/fabrication-editor.service';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { ShipEditorService } from '../../modules/game-data/ship-editor.service';
import { AdminShipBuildplan } from '../../modules/spacecraft/entities/admin-ship-buildplan.entity';
import { ShipClassDef } from '../../modules/spacecraft/entities/ship-class-def.entity';
import {
  connectIntegrationDatabase,
  createUser,
  resetDatabase,
} from './database';

const xWing = 'REBEL_FIGHTER_X_WING';
const jwt = new JwtService({ secret: 'game-data-editor-http-test' });

describe('Game data editor HTTP (PostgreSQL)', () => {
  let db: DataSource;
  let app: INestApplication;
  let data: GameDataService;
  let editor: ShipEditorService;
  let log: GameDataChangeLogService;
  let adminToken: string;
  let playerToken: string;
  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    data = new GameDataService(db);
    await data.onModuleInit();
    log = new GameDataChangeLogService(db);
    editor = new ShipEditorService(db, data, log);
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [
        AdminGameDataController,
        ShipEditorController,
        FabricationEditorController,
      ],
      providers: [
        { provide: GameDataChangeLogService, useValue: log },
        { provide: ShipEditorService, useValue: editor },
        {
          provide: FabricationEditorService,
          useValue: new FabricationEditorService(db, data, log),
        },
        {
          provide: JwtStrategy,
          useFactory: () =>
            new JwtStrategy(
              {
                get: (key: string) =>
                  key === 'JWT_SECRET'
                    ? 'game-data-editor-http-test'
                    : undefined,
              } as ConfigService,
              db.getRepository(User),
            ),
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
  });
  beforeEach(async () => {
    await resetDatabase(db);
    await data.onModuleInit();
    const admin = await createUser(db, { isAdmin: true });
    const player = await createUser(db);
    adminToken = jwt.sign({
      sub: admin.id,
      username: admin.username,
      isAdmin: true,
    });
    playerToken = jwt.sign({
      sub: player.id,
      username: player.username,
      isAdmin: false,
    });
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
  });

  async function request(
    method: string,
    path: string,
    body?: unknown,
    token: string | undefined = adminToken,
  ) {
    return fetch(`${await app.getUrl()}/admin/game-data/${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  it('serves only named references to admins with unique research identities and explicit factions', async () => {
    const before = await log.list({});
    const response = await request('GET', 'references');
    expect(response.status).toBe(200);
    const refs = (await response.json()) as AdminGameDataReferences;
    expect(Object.keys(refs).sort()).toEqual(
      [
        'commodities',
        'shipClasses',
        'modules',
        'moduleOutputs',
        'technologies',
        'buildingFunctions',
        'buildings',
        'factions',
        'torpedoCommodities',
      ].sort(),
    );
    expect(refs.commodities).toHaveLength(data.getAllCommodities().length);
    expect(refs.shipClasses).toContainEqual({
      key: xWing,
      name: data.getShipClassDefByKey(xWing)?.name,
    });
    expect(refs.modules).toHaveLength(data.getAllModules().length);
    expect(
      refs.modules.every((row) => Object.keys(row).join(',') === 'name'),
    ).toBe(true);
    expect(
      refs.moduleOutputs.every(
        (row) =>
          Object.keys(row).sort().join(',') ===
          'commodityId,moduleLevel,name,shipyardType',
      ),
    ).toBe(true);
    expect(refs.technologies).toHaveLength(data.getTechTree().length);
    expect(new Set(refs.technologies.map(row => row.id)).size).toBe(refs.technologies.length);
    expect(refs.technologies).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 800900459, faction: 'REBEL_ALLIANCE' }),
      expect.objectContaining({ id: 800900216, faction: 'GALACTIC_EMPIRE' }),
    ]));
    const reference = data.getTechTree()[0];
    expect(refs.technologies.filter((row) => row.id === reference.id)).toEqual(
      data
        .getTechTree()
        .filter((row) => row.id === reference.id)
        .map(({ id, name, faction }) => ({ id, name, faction }))
        .sort(
          (a, b) =>
            a.name.localeCompare(b.name) ||
            a.faction.localeCompare(b.faction) ||
            a.id - b.id,
        ),
    );
    expect(
      refs.factions.some((row) => row.key === 'REBEL_ALLIANCE' && row.id > 0),
    ).toBe(true);
    expect(refs.torpedoCommodities).toHaveLength(
      data.getAllTorpedoTypes().length,
    );
    expect(await log.list({})).toEqual(before);
  });

  it('requires JWT authentication and admin access for references and equipment writes', async () => {
    expect((await request('GET', 'references', undefined, '')).status).toBe(
      401,
    );
    expect(
      (await request('GET', 'references', undefined, playerToken)).status,
    ).toBe(403);
    for (const method of ['POST', 'PUT', 'DELETE']) {
      for (const kind of ['layouts', 'hangar']) {
        const path = method === 'POST' ? kind : `${kind}/${xWing}`;
        expect(
          (
            await request(
              method,
              path,
              method === 'DELETE' ? undefined : {},
              playerToken,
            )
          ).status,
        ).toBe(403);
      }
    }
  });

  it('saves an explicit X-Wing 1/5 class payload and rejects invalid limits without changing the B-Wing', async () => {
    const original = (await editor.list()).classes.find(
      (row) => row.key === xWing,
    )!;
    const payload = { ...original, crewMax: 5 };
    expect((await request('PUT', `classes/${xWing}`, payload)).status).toBe(
      200,
    );
    expect(
      (await request('PUT', `classes/${xWing}`, { ...payload, crewMax: 0 }))
        .status,
    ).toBe(400);
    expect(
      (
        await request('PUT', `classes/${xWing}`, {
          ...payload,
          classCrewMax: 8,
        })
      ).status,
    ).toBe(400);
    const after = await editor.list();
    expect(after.classes.find((row) => row.key === xWing)).toMatchObject({
      crewMin: 1,
      crewMax: 5,
    });
    expect(
      after.classes.find((row) => row.key === 'REBEL_FIGHTER_B_WING'),
    ).toMatchObject({ crewMin: 1, crewMax: 2 });
    const changes = await log.list({ domain: 'ship_class', entityKey: xWing });
    expect(changes).toHaveLength(1);
    expect(changes[0].after).toMatchObject({ crewMin: 1, crewMax: 5 });
    const restarted = new GameDataService(db);
    await restarted.onModuleInit();
    expect(restarted.getShipClassDefByKey(xWing)).toMatchObject({
      crewMin: 1,
      crewMax: 5,
    });
  });

  it('keeps empty equipment lists, slot order and explicit station fields through HTTP and reload', async () => {
    const before = await editor.list();
    const layout = before.layouts.find((row) => row.shipClassKey === xWing)!;
    const hangar = before.hangar.find((row) => row.shipClassKey === xWing)!;
    expect(
      (await request('PUT', `layouts/${xWing}`, { ...layout, slots: [] }))
        .status,
    ).toBe(200);
    expect(
      (
        await request('PUT', `hangar/${xWing}`, {
          ...hangar,
          buildCosts: [],
          startCosts: [],
          defaultModuleCommodityIds: [],
        })
      ).status,
    ).toBe(200);
    const bWingLayout = before.layouts.find(
      (row) => row.shipClassKey === 'REBEL_FIGHTER_B_WING',
    )!;
    const slots = bWingLayout.slots.slice();
    [slots[0], slots[1]] = [
      { ...slots[1], order: slots[0].order },
      { ...slots[0], order: slots[1].order },
    ];
    expect(
      (
        await request('PUT', `layouts/${bWingLayout.shipClassKey}`, {
          ...bWingLayout,
          slots,
        })
      ).status,
    ).toBe(200);
    const construct = before.classes.find(
      (row) => row.key === 'REBEL_CONSTRUCTION',
    )!;
    expect(
      (
        await request('PUT', `classes/${construct.key}`, {
          ...construct,
          buildCosts: [],
          station: {
            ...construct.station,
            requiredWorkbees: 0,
            dockCapacity: 0,
            specialModuleCommodityIds: [],
          },
        })
      ).status,
    ).toBe(200);
    await data.onModuleInit();
    expect(
      data.getShipClassSlotRuleForShipClass({ key: xWing })?.slots,
    ).toEqual([]);
    expect(data.getHangarShipDef(xWing)).toMatchObject({
      buildCosts: [],
      startCosts: [],
      defaultModuleCommodityIds: [],
    });
    expect(
      data.getShipClassSlotRuleForShipClass({ key: bWingLayout.shipClassKey })
        ?.slots,
    ).toEqual(slots);
    expect(data.getShipClassDefByKey(construct.key)).toMatchObject({
      buildCosts: [],
      station: {
        requiredWorkbees: 0,
        dockCapacity: 0,
        specialModuleCommodityIds: [],
      },
    });
  });

  it('rejects referenced or invalid slot changes and standalone equipment deletion', async () => {
    const original = (await editor.list()).layouts.find(
      (row) => row.shipClassKey === xWing,
    )!;
    const hull = await db
      .getRepository(ShipClassDef)
      .findOneByOrFail({ key: xWing });
    await db
      .getRepository(AdminShipBuildplan)
      .save({
        name: 'Referenzplan',
        shipClassId: hull.id,
        moduleSelections: [
          { slotId: original.slots[0].slotId, commodityId: 800000010 },
        ],
      });
    const conflict = await request('PUT', `layouts/${xWing}`, {
      ...original,
      slots: [],
    });
    expect(conflict.status).toBe(409);
    expect(((await conflict.json()) as { message: string }).message).toContain(
      'Verweise',
    );
    expect(
      (
        await request('PUT', `layouts/${xWing}`, {
          ...original,
          slots: [original.slots[0], original.slots[0]],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request('PUT', `layouts/${xWing}`, {
          ...original,
          slots: [{ ...original.slots[0], anchorX: 101 }],
        })
      ).status,
    ).toBe(400);
    for (const kind of ['layouts', 'hangar'])
      expect((await request('DELETE', `${kind}/${xWing}`)).status).toBe(409);
    for (const kind of ['layouts', 'hangar'])
      expect((await request('POST', kind)).status).toBe(400);
    expect(
      (await editor.list()).layouts.find((row) => row.shipClassKey === xWing),
    ).toEqual(original);
    expect(await log.list({})).toEqual([]);
  });

  it.each(['classes', 'rumps', 'layouts', 'hangar'] as const)(
    'rolls %s changes back if audit writing fails and does not reload',
    async (kind) => {
      const before = await editor.list();
      const next =
        kind === 'classes'
          ? { ...before.classes.find((row) => row.key === xWing)!, crewMax: 5 }
          : kind === 'rumps'
            ? {
                ...before.rumps.find((row) => row.shipClassKey === xWing)!,
                positions: {},
                moduleRules: {},
              }
            : kind === 'layouts'
              ? {
                  ...before.layouts.find((row) => row.shipClassKey === xWing)!,
                  slots: [],
                }
              : {
                  ...before.hangar.find((row) => row.shipClassKey === xWing)!,
                  buildCosts: [],
                  startCosts: [],
                  defaultModuleCommodityIds: [],
                };
      jest.spyOn(log, 'record').mockRejectedValueOnce(new Error('audit'));
      const reload = jest.spyOn(data, 'reload');
      expect((await request('PUT', `${kind}/${xWing}`, next)).status).toBe(500);
      expect(await editor.list()).toEqual(before);
      expect(await log.list({})).toEqual([]);
      expect(reload).not.toHaveBeenCalled();
    },
  );
});
