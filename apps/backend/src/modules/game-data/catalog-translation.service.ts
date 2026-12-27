import { BadRequestException, Injectable } from '@nestjs/common';
import { DEFAULT_LOCALE, isLocale, type CatalogTranslationDto, type Locale } from '@swuniverse/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { CatalogTranslation } from './entities/catalog-translation.entity';
import { GameDataChangeLogService } from './game-data-change-log.service';
import { GAME_DATA_SYNCS } from './game-data-registry';

const TEXT_KEY = /^(?:name|description|displayName|label|moduleType)$/;
/** Postgres indexes the source text, and an index entry holds about 2,700 bytes. */
const MAX_SOURCE_LENGTH = 1_300;
const MAX_TEXT_LENGTH = 4_000;
const CHANGE_KEY_LENGTH = 128;

/** Texts of the game team outside the game data snapshot; what players named stays out. */
const TABLE_TEXTS = `
  SELECT 'Kartenfelder' AS area, name AS text FROM galaxy_field_types
  UNION ALL SELECT 'Fraktionen', name FROM factions
  UNION ALL SELECT 'Crew-Spezies', name FROM crew_species WHERE "creatorUserId" IS NULL
  UNION ALL SELECT 'Regionen', unnest(ARRAY[name, description]) FROM map_regions
  UNION ALL SELECT 'Kartenebenen', name FROM layers`;

const AREAS: Record<string, string> = {
  commodities: 'Waren',
  trade_torpedoes: 'Torpedos',
  buildings: 'Gebäude',
  upgrades: 'Ausbau und Geoengineering',
  colonies: 'Kolonieklassen',
  research: 'Forschung',
  ship_building: 'Schiffbau',
  fabrication: 'Module und Fertigung',
};

@Injectable()
export class CatalogTranslationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly changes: GameDataChangeLogService,
  ) {}

  /** All translations of a language, German source text to translated text. */
  async dictionary(locale: string): Promise<Record<string, string>> {
    const rows = await this.dataSource
      .getRepository(CatalogTranslation)
      .find({ where: { locale: translatable(locale) }, order: { source: 'ASC' } });
    return Object.fromEntries(rows.map((row) => [row.source, row.text]));
  }

  /** Every catalog text in use with its translation; null marks a missing one. */
  async list(locale: string): Promise<CatalogTranslationDto[]> {
    const [translations, sources] = await Promise.all([
      this.dictionary(locale),
      this.sources(this.dataSource.manager),
    ]);
    return [...sources].map(([source, area]) => ({ source, area, text: translations[source] ?? null }));
  }

  /** An empty text removes the translation; players then see the German one. */
  async save(adminUserId: number, locale: string, body: unknown): Promise<CatalogTranslationDto> {
    const language = translatable(locale);
    const { source, text } = (body ?? {}) as Record<string, unknown>;
    if (typeof source !== 'string' || typeof text !== 'string') {
      throw new BadRequestException('Quelltext und Übersetzung sind erforderlich');
    }
    if (source.length > MAX_SOURCE_LENGTH) throw new BadRequestException('Der Quelltext ist zu lang für eine Übersetzung');
    if (text.length > MAX_TEXT_LENGTH) throw new BadRequestException('Die Übersetzung ist zu lang');
    const translation = text.trim();
    return this.dataSource.transaction(async (manager) => {
      const area = (await this.sources(manager)).get(source);
      if (area === undefined) throw new BadRequestException('Diesen Text gibt es in den Spieldaten nicht mehr');
      const key = { locale: language, source };
      const before = await manager.findOne(CatalogTranslation, { where: key, lock: { mode: 'pessimistic_write' } });
      if ((before?.text ?? '') !== translation) {
        if (translation) await manager.upsert(CatalogTranslation, { ...key, text: translation }, ['locale', 'source']);
        else await manager.delete(CatalogTranslation, key);
        await this.changes.record(manager, adminUserId, {
          domain: 'translations',
          entityKey: `${language}:${source}`.slice(0, CHANGE_KEY_LENGTH),
          action: !before ? 'CREATE' : translation ? 'UPDATE' : 'DELETE',
          before: before ? { source, text: before.text } : null,
          after: translation ? { source, text: translation } : null,
        });
      }
      return { source, area, text: translation || null };
    });
  }

  /** German catalog texts in use, each with the area it was found in first. */
  private async sources(manager: EntityManager): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    const add = (text: unknown, area: string) => {
      if (typeof text === 'string' && /\p{L}{2}/u.test(text) && !found.has(text)) found.set(text, area);
    };
    const walk = (value: unknown, area: string): void => {
      if (value === null || typeof value !== 'object') return;
      for (const [key, item] of Object.entries(value)) {
        if (TEXT_KEY.test(key)) add(item, area);
        walk(item, area);
      }
    };
    for (const sync of GAME_DATA_SYNCS) {
      // Surface texts only describe the generator and never reach a player.
      if (sync.domain !== 'surfaces') walk(await sync.read(manager), AREAS[sync.domain] ?? sync.domain);
    }
    const rows: { area: string; text: string | null }[] = await manager.query(TABLE_TEXTS);
    for (const row of rows) add(row.text, row.area);
    return found;
  }
}

function translatable(locale: string): Locale {
  if (!isLocale(locale) || locale === DEFAULT_LOCALE) throw new BadRequestException('Unbekannte Sprache');
  return locale;
}
