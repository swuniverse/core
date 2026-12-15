import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createIntegrationDataSource } from './data-source';
import { createUser } from './database';
import { JwtStrategy } from '../../modules/auth/jwt.strategy';
import { User } from '../../modules/auth/user.entity';
import { CatalogEditorController } from '../../modules/game-data/catalog-editor.controller';
import { CatalogEditorService } from '../../modules/game-data/catalog-editor.service';
import { GameDataService } from '../../modules/game-data/game-data.service';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import {
  CATALOG_SYNCS,
  commoditiesSync,
  researchSync,
  upgradesSync,
  type CatalogDocument,
} from '../../modules/game-data/catalog-sync';
const jwt = new JwtService({ secret: 'catalog-editor-test' });
describe('Every catalog editor (PostgreSQL and JWT)', () => {
  let baseline: CatalogDocument, researchBaseline: CatalogDocument;
  let researchChanged = false;
  let db: DataSource,
    app: INestApplication,
    data: GameDataService,
    editor: CatalogEditorService,
    log: GameDataChangeLogService,
    admin: number,
    token: string,
    player: string;
  beforeAll(async () => {
    db = await createIntegrationDataSource(
      process.env.INTEGRATION_DATABASE_URL!,
    ).initialize();
    await db.runMigrations({ transaction: 'each' });
    data = new GameDataService(db);
    await data.onModuleInit();
    baseline = await commoditiesSync.read(db.manager);
    researchBaseline = await researchSync.read(db.manager);
    log = new GameDataChangeLogService(db);
    editor = new CatalogEditorService(db, data, log);
    const adminUser = await createUser(db, { isAdmin: true });
    admin = adminUser.id;
    token = jwt.sign({ sub: admin, isAdmin: true });
    player = jwt.sign({ sub: (await createUser(db)).id, isAdmin: false });
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' })],
      controllers: [CatalogEditorController],
      providers: [
        { provide: CatalogEditorService, useValue: editor },
        {
          provide: JwtStrategy,
          useFactory: () =>
            new JwtStrategy(
              {
                get: (key: string) =>
                  key === 'JWT_SECRET' ? 'catalog-editor-test' : undefined,
              } as ConfigService,
              db.getRepository(User),
            ),
        },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
  }, 180000);
  beforeEach(() => {
    researchChanged = false;
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!baseline) return;
    await db.transaction((m) => commoditiesSync.import(m, baseline));
    await data.reload('commodities');
    if (researchChanged) {
      await db.transaction((m) => researchSync.import(m, researchBaseline));
      await data.reload('research');
    }
  });
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
  });
  async function request(
    method: string,
    path: string,
    body?: unknown,
    bearer = token,
  ) {
    return fetch(`${await app.getUrl()}/admin/game-data/catalog/${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  it('orders complete stable-key collections with audit and cache reload', async () => {
    const rows = await editor.list('commodities', 'commodities');
    const keys = rows.map((row) => JSON.stringify([row.id]));
    const reversed = [...keys].reverse();
    const foreignRows = await editor.list('surfaces', 'tiles');
    expect(foreignRows.length).toBeGreaterThan(0);
    const foreignKey = JSON.stringify([foreignRows[0].key]);

    expect(
      (await request('PUT', 'commodities/commodities/order', { keys }, player))
        .status,
    ).toBe(403);
    expect(
      (
        await request('PUT', 'commodities/commodities/order', {
          keys: keys.slice(1),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request('PUT', 'commodities/commodities/order', {
          keys: [...keys.slice(0, -1), keys[0]],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request('PUT', 'commodities/commodities/order', {
          keys: [...keys.slice(0, -1), foreignKey],
        })
      ).status,
    ).toBe(400);

    for (const path of [
      'research/roots',
      'field_rules/surfaceTypes',
      'buildings/buildingFunctions',
      'surfaces/settings',
    ]) {
      expect(
        (await request('PUT', `${path}/order`, { keys: [] })).status,
      ).toBe(400);
    }

    expect(
      (await request('PUT', 'commodities/commodities/order', {
        keys: reversed,
      })).status,
    ).toBe(200);
    expect((await editor.list('commodities', 'commodities'))[0].id).toBe(
      rows.at(-1)!.id,
    );
    expect(data.getAllCommodities()[0].id).toBe(rows.at(-1)!.id);
    expect(
      await db.query(
        'SELECT "adminUserId" FROM game_data_changes WHERE "entityKey"=$1 ORDER BY id DESC LIMIT 1',
        ['commodities/order'],
      ),
    ).toEqual([{ adminUserId: admin }]);
  });
  it('guards schema and every domain, and returns structured collections', async () => {
    expect((await request('GET', 'schema', undefined, player)).status).toBe(
      403,
    );
    const response = await request('GET', 'schema');
    expect(response.status).toBe(200);
    const schema = (await response.json()) as {
      domains: { key: string; collections: { key: string }[] }[];
    };
    expect(schema.domains).toHaveLength(CATALOG_SYNCS.length);
    for (const domain of schema.domains) {
      const path = `${domain.key}/${domain.collections[0].key}`;
      expect((await request('GET', path, undefined, player)).status).toBe(403);
      const r = await request('GET', path);
      expect(r.status).toBe(200);
      expect(Array.isArray(await r.json())).toBe(true);
    }
  });
  it('rejects invalid values and a referenced deletion with its reference count', async () => {
    const commodity = data.getCommodity(
      data.getAllBuildings()[0].resourceCosts![0].commodityId,
    )!;
    const key = encodeURIComponent(JSON.stringify([commodity.id]));
    expect(
      (
        await request('PUT', `commodities/commodities/${key}`, {
          ...commodity,
          density: -1,
        })
      ).status,
    ).toBe(400);
    await expect(
      editor.change(
        admin,
        'commodities',
        'commodities',
        JSON.stringify([commodity.id]),
        undefined,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const response = await request('DELETE', `commodities/commodities/${key}`);
    expect(response.status).toBe(409);
    expect(await response.text()).toContain('Referenzen');
  });
  it('persists exact values, audits them and reloads after commit', async () => {
    const original = data.getAllCommodities()[0];
    const updated = { ...original, name: 'Katalog-Änderung', density: 3 };
    const key = encodeURIComponent(JSON.stringify([original.id]));
    expect(
      (await request('PUT', `commodities/commodities/${key}`, updated)).status,
    ).toBe(200);
    expect(data.getCommodity(original.id)).toEqual(updated);
    const [audit] = await log.list({ domain: 'commodities' });
    expect(audit.before).toEqual(original);
    expect(audit.after).toEqual(updated);
    await editor.change(
      admin,
      'commodities',
      'commodities',
      JSON.stringify([original.id]),
      original,
    );
  });
  it('rolls an HTTP reorder back if the audit fails and retains the active cache', async () => {
    const originalRows = await editor.list('commodities', 'commodities');
    const originalKeys = originalRows.map((row) => JSON.stringify([row.id]));
    const originalCache = data.getAllCommodities();
    const beforeAudit = await log.list({
      domain: 'commodities',
      entityKey: 'commodities/order',
    });
    jest
      .spyOn(log, 'record')
      .mockRejectedValueOnce(new Error('audit unavailable'));
    const response = await request('PUT', 'commodities/commodities/order', {
      keys: [...originalKeys].reverse(),
    });
    expect(response.status).toBe(500);
    expect(await editor.list('commodities', 'commodities')).toEqual(
      originalRows,
    );
    expect(data.getAllCommodities()).toEqual(originalCache);
    expect(
      await log.list({ domain: 'commodities', entityKey: 'commodities/order' }),
    ).toEqual(beforeAudit);
  });
  it('rejects values outside catalog identity and surface-reference rules', async () => {
    const commodity = data.getAllCommodities()[0];
    expect(
      (
        await request('POST', 'commodities/commodities', {
          ...commodity,
          id: 2147483648,
        })
      ).status,
    ).toBe(400);

    const building = (await editor.list('buildings', 'buildings'))[0];
    const withoutRetirementStatus = { ...building };
    delete withoutRetirementStatus.isRetired;
    const buildingKey = encodeURIComponent(JSON.stringify([building.id]));
    expect((await request('PUT', `buildings/buildings/${buildingKey}`, building)).status).toBe(200);
    expect(
      (
        await request(
          'PUT',
          `buildings/buildings/${buildingKey}`,
          withoutRetirementStatus,
        )
      ).status,
    ).toBe(400);

    const tile = (await editor.list('surfaces', 'tiles'))[0];
    const tileKey = encodeURIComponent(JSON.stringify([tile.key]));
    expect(
      (
        await request('PUT', `surfaces/tiles/${tileKey}`, {
          ...tile,
          layer: 'UNKNOWN',
        })
      ).status,
    ).toBe(400);

    const profile = (await editor.list('surfaces', 'profiles'))[0];
    const profileKey = encodeURIComponent(JSON.stringify([profile.classId]));
    const updatedProfile = structuredClone(profile) as Record<string, unknown> & {
      surfacePhases: { adjacent: number[] }[];
    };
    const numericTileIds = new Set(
      (await editor.list('surfaces', 'tiles'))
        .map((row) => row.numericId)
        .filter((id): id is number => typeof id === 'number'),
    );
    let unknownTileId = 2147483646;
    while (numericTileIds.has(unknownTileId)) unknownTileId -= 1;
    const phase = updatedProfile.surfacePhases[0];
    if (!phase) throw new Error('Expected a seeded surface phase');
    phase.adjacent = [...phase.adjacent, unknownTileId];
    expect(
      (
        await request('PUT', `surfaces/profiles/${profileKey}`, updatedProfile)
      ).status,
    ).toBe(400);
  });
  it('keeps research roots exact through admin edit, reload and service restart', async () => {
    researchChanged = true;
    const research = await researchSync.read(db.manager);
    const roots = research.roots as { faction: string; techIds: number[] }[];
    const root = roots.find((entry) => entry.techIds.length === 1);
    if (!root) throw new Error('Expected a single research root');
    const technologies = await editor.list('research', 'technologies');
    const replacement = technologies.find(
      (technology) =>
        technology.faction === root.faction &&
        typeof technology.id === 'number' &&
        !root.techIds.includes(technology.id),
    );
    if (!replacement || typeof replacement.id !== 'number')
      throw new Error(`No replacement research technology for ${root.faction}`);
    const expectedRoots = roots.map((entry) =>
      entry.faction === root.faction
        ? { ...entry, techIds: [replacement.id as number] }
        : entry,
    );
    const pathKey = encodeURIComponent(JSON.stringify([root.faction]));
    const response = await request('PUT', `research/roots/${pathKey}`, {
      faction: root.faction,
      techIds: [replacement.id],
    });
    expect({ status: response.status, body: await response.text() }).toMatchObject({ status: 200 });
    expect(await editor.list('research', 'roots')).toEqual(expectedRoots);
    expect((await researchSync.read(db.manager)).roots).toEqual(expectedRoots);
    expect((await researchSync.read(db.manager)).technologies).toEqual(research.technologies);
    const expectCachedRoots = (service: GameDataService) => {
      for (const expected of expectedRoots)
        expect(service.getResearchRoots(expected.faction)).toEqual(
          expected.techIds,
        );
    };
    expectCachedRoots(data);

    await data.reload('research');
    expectCachedRoots(data);
    const restarted = new GameDataService(db);
    await restarted.onModuleInit();
    expectCachedRoots(restarted);
    expect((await researchSync.read(db.manager)).roots).toEqual(expectedRoots);
  });
  it('roundtrips normalized module definitions, recipes, functions and research requirements', async () => {
    const sync = (await import('../../modules/game-data/fabrication-sync.js'))
      .fabricationSync;
    const docs = await sync.read(db.manager);
    await db.transaction((m) => sync.import(m, docs));
    expect(await sync.read(db.manager)).toEqual(docs);
    for (const domain of CATALOG_SYNCS) {
      const doc = await domain.read(db.manager);
      await db.transaction((m) => domain.import(m, doc));
      expect(await domain.read(db.manager)).toEqual(doc);
    }
  }, 60000);
  it('preserves signed costs when editing a stored terraforming dismantlement', async () => {
    const baseline = await upgradesSync.read(db.manager);
    const original = (await editor.list('upgrades', 'terraforming')).find(row =>
      (row.costs as { amount: number }[]).some(cost => cost.amount < 0),
    )!;
    const updated = { ...original, description: `${original.description} geprüft` };
    try {
      const response = await request('PUT', `upgrades/terraforming/${encodeURIComponent(JSON.stringify([original.id]))}`, updated);
      expect({ status: response.status, body: await response.text() }).toMatchObject({ status: 200 });
      expect(data.getTerraforming(String(original.id))).toEqual(updated);
      expect((await upgradesSync.read(db.manager)).terraforming).toEqual(
        (baseline.terraforming as Record<string, unknown>[]).map(row => row.id === original.id ? updated : row),
      );
    } finally {
      await db.transaction(manager => upgradesSync.import(manager, baseline));
      await data.reload('upgrades');
    }
  });
});
