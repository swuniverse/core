import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import type { CatalogTranslationDto } from '@swuniverse/shared';
import type { DataSource } from 'typeorm';
import { JwtStrategy } from '../../modules/auth/jwt.strategy';
import { User } from '../../modules/auth/user.entity';
import {
  AdminCatalogTranslationController,
  CatalogTranslationController,
} from '../../modules/game-data/catalog-translation.controller';
import { CatalogTranslationService } from '../../modules/game-data/catalog-translation.service';
import { CatalogTranslation } from '../../modules/game-data/entities/catalog-translation.entity';
import { GameDataChange } from '../../modules/game-data/entities/game-data-change.entity';
import { GameDataChangeLogService } from '../../modules/game-data/game-data-change-log.service';
import { connectIntegrationDatabase, createUser, resetDatabase } from './database';

const jwt = new JwtService({ secret: 'catalog-translation-test' });

describe('Catalog translations (PostgreSQL and JWT)', () => {
  let db: DataSource, app: INestApplication, url: string, admin: string, player: string;

  beforeAll(async () => {
    db = await connectIntegrationDatabase();
    const module = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [CatalogTranslationController, AdminCatalogTranslationController],
      providers: [
        { provide: CatalogTranslationService, useValue: new CatalogTranslationService(db, new GameDataChangeLogService(db)) },
        {
          provide: JwtStrategy,
          useValue: new JwtStrategy({ get: () => 'catalog-translation-test' } as unknown as ConfigService, db.getRepository(User)),
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0);
    url = await app.getUrl();
    admin = await token(true);
    player = await token(false);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    if (db) await resetDatabase(db);
    await db?.destroy();
  });

  async function token(isAdmin: boolean) {
    const user = await createUser(db, { isAdmin });
    return jwt.sign({ sub: user.id, username: user.username, isAdmin });
  }

  const call = (path: string, bearer?: string, body?: unknown) =>
    fetch(url + path, {
      method: body ? 'PUT' : 'GET',
      headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  const list = async (): Promise<CatalogTranslationDto[]> =>
    (await (await call('/admin/game-data/translations/en', admin)).json()) as CatalogTranslationDto[];

  it('serves the dictionary without a login and rejects other languages', async () => {
    const dictionary = await (await call('/catalog-translations/en')).json();
    expect(dictionary).toMatchObject({ Nahrung: 'Food', 'Kyber-Kristalle': 'Kyber Crystals' });
    expect((await call('/catalog-translations/de')).status).toBe(400);
    expect((await call('/catalog-translations/xx')).status).toBe(400);
  });

  it('is maintained by admins only', async () => {
    expect((await call('/admin/game-data/translations/en')).status).toBe(401);
    expect((await call('/admin/game-data/translations/en', player)).status).toBe(403);
    expect((await call('/admin/game-data/translations/en', player, { source: 'Nahrung', text: 'x' })).status).toBe(403);
  });

  it('translates the shipped game data except the unused leftovers', async () => {
    const missing = (await list()).filter((row) => row.text === null).map((row) => row.source);
    // TEST_: field types that other suites leave behind in this preserved table.
    const unused = /^(?:TEST_\w+|Pakled Shuttle|Dhelan|Imerek|Zarlax|V'Rela|Enkud|Atarra|Hideki|Bronta|T'Liss|Taranortak|Matis|unused)$/;
    expect(missing.filter((source) => !unused.test(source))).toEqual([]);
  });

  it('leaves out what a player named', async () => {
    const [species] = await db.query(
      `INSERT INTO crew_species (name, chance, "maleRatio", "creatorUserId") SELECT 'Eigene Spezies', 1, 50, id FROM users LIMIT 1 RETURNING id`,
    );
    expect((await list()).some((row) => row.source === 'Eigene Spezies')).toBe(false);
    await db.query('DELETE FROM crew_species WHERE id = $1', [species.id]);
  });

  it('changes, removes and restores a translation and records each change', async () => {
    const save = (text: string) => call('/admin/game-data/translations/en', admin, { source: 'Nahrung', text });
    const current = async () => ((await (await call('/catalog-translations/en')).json()) as Record<string, string>).Nahrung;
    try {
      expect(await (await save('  Rations ')).json()).toEqual({ source: 'Nahrung', area: 'Waren', text: 'Rations' });
      expect(await current()).toBe('Rations');
      expect(await (await save('')).json()).toMatchObject({ text: null });
      expect(await current()).toBeUndefined();
      expect((await save('Food')).status).toBe(200);
      expect((await save('Food')).status).toBe(200);
      const changes = await db.getRepository(GameDataChange).find({ where: { domain: 'translations' }, order: { id: 'ASC' } });
      expect(changes.map((change) => change.action)).toEqual(['UPDATE', 'DELETE', 'CREATE']);
      expect(changes[0]).toMatchObject({ entityKey: 'en:Nahrung', before: { text: 'Food' }, after: { text: 'Rations' } });
    } finally {
      await db.getRepository(CatalogTranslation).upsert({ locale: 'en', source: 'Nahrung', text: 'Food' }, ['locale', 'source']);
    }
  });

  it('rejects texts that the game data does not contain', async () => {
    const response = await call('/admin/game-data/translations/en', admin, { source: 'Gibt es nicht', text: 'Nope' });
    expect(response.status).toBe(400);
    expect((await call('/admin/game-data/translations/en', admin, { source: 'Nahrung' })).status).toBe(400);
  });
});
