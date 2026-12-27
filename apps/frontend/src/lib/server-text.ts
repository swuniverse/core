import { DEFAULT_LOCALE, type Locale } from '@swuniverse/shared';
import { en } from '../locales/en';
import { serverDe, serverEn } from '../locales/server';
import { currentLocale } from './i18n';

const PLACEHOLDER = /\{\{(\w+)(?::[tT])?\}\}/g;
/** Templates with fewer letters of their own, such as "{{0}} auf {{1}}", match too much to stand alone. */
const MIN_LITERAL_LETTERS = 10;
const MAX_DEPTH = 5;
/** Longest text of several lines that the server puts in front of others. */
const MAX_BLOCK_LINES = 6;
const CACHE_LIMIT = 2_000;

interface Template {
  pattern: RegExp;
  /** Longest fixed part: a cheap test before the pattern runs. */
  anchor: string;
  names: string[];
  /** Values divided only by a space from a next one that gets translated. */
  adjacent: number[];
  translation: string;
  /** Specific enough to be recognised outside another text. */
  specific: boolean;
  letters: number;
}

interface Dictionary {
  exact: Map<string, string>;
  templates: Template[];
  cache: Map<string, string>;
}

const dictionaries = new Map<Locale, Dictionary>();
/** Translated catalog texts, such as commodity and building names, maintained in the admin editor. */
const catalogs = new Map<Locale, Map<string, string>>();

export function setCatalog(locale: Locale, texts: Record<string, string>): void {
  catalogs.set(locale, new Map(Object.entries(texts)));
  dictionaries.delete(locale);
}

function compile(source: string, translation: string): Template {
  const names = [...source.matchAll(PLACEHOLDER)].map(([, name]) => name);
  const literals = source.split(/\{\{\w+\}\}/);
  // A single-line text ends with its line, or its values would swallow the rest of a report.
  const value = source.includes('\n') ? '([\\s\\S]*?)' : '(.*?)';
  const letters = literals.join('').replace(/[^\p{L}]/gu, '').length;
  return {
    pattern: new RegExp(
      `^${literals.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(value)}$`,
    ),
    anchor: literals.reduce((longest, part) => (part.length > longest.length ? part : longest), ''),
    names,
    adjacent: names.flatMap((_, index) =>
      literals[index + 1] === ' ' && /^:[tT]\}/.test(translation.split(`{{${names[index + 1]}`)[1] ?? '')
        ? [index]
        : [],
    ),
    translation,
    specific: letters >= MIN_LITERAL_LETTERS || translation.includes(':T}}'),
    letters,
  };
}

function dictionary(locale: Locale): Dictionary {
  const known = dictionaries.get(locale);
  if (known) return known;
  const server = locale === DEFAULT_LOCALE ? serverDe : serverEn;
  // Fragments keep the space that joins them; alone they are looked up without it.
  const texts = Object.entries({ ...(locale === DEFAULT_LOCALE ? {} : en), ...server }).flatMap(
    ([text, translation]) =>
      text === text.trim()
        ? [[text, translation]]
        : [[text.trim(), translation.trim()], [text, translation]],
  );
  const created: Dictionary = {
    // Messages contain catalog names too; a text of the interface goes first.
    exact: new Map([
      ...(catalogs.get(locale) ?? []),
      ...texts.filter(([text]) => !text.includes('{{')).map(([text, translation]): [string, string] => [text, translation]),
    ]),
    // Only server texts number their values; templates of the interface never come from there.
    templates: texts
      .filter(([text]) => /\{\{(?:\d+|faction|sector)\}\}/.test(text))
      .map(([text, translation]) => compile(text, translation))
      .sort((left, right) => right.letters - left.letters),
    cache: new Map(),
  };
  dictionaries.set(locale, created);
  return created;
}

function fill(template: Template, found: string[], dict: Dictionary, depth: number): string | null {
  const values = [...found];
  // "Rogue Squadron den Krieg erklärt": the name ends where a known text begins.
  for (const index of template.adjacent) {
    const words = `${values[index]} ${values[index + 1]}`.split(' ');
    const end = words.findIndex((_, start) => start > 0 && dict.exact.has(words.slice(start).join(' ')));
    if (end < 0) continue;
    values[index] = words.slice(0, end).join(' ');
    values[index + 1] = words.slice(end).join(' ');
  }
  let complete = true;
  const text = template.translation.replace(/\{\{(\w+)(?::([tT]))?\}\}/g, (_, name: string, mode?: string) => {
    const value = values[template.names.indexOf(name)] ?? '';
    if (!mode) return value;
    if (mode === 't') return lenient(value, dict, depth + 1);
    const translated = lookup(value, dict, depth + 1, true);
    if (translated === null) complete = false;
    return translated ?? value;
  });
  return complete ? text : null;
}

/** The translation of one complete text, or null when it is unknown. */
function lookup(text: string, dict: Dictionary, depth: number, specificOnly = depth === 0): string | null {
  const exact = dict.exact.get(text);
  if (exact !== undefined) return exact;
  if (depth > MAX_DEPTH) return null;
  // "5 Nahrung" in a list of goods.
  const goods = depth > 0 ? /^([\d.,]+(?: ?[×x])? )(.+)$/.exec(text) : null;
  const good = goods && dict.exact.get(goods[2]);
  if (goods && good !== undefined) return goods[1] + good;
  // Before the templates, or the first value would swallow the following sentences.
  const parts =
    allParts(text, /(?<=[.!?]) +/, ' ', dict, depth) ?? allParts(text, /; /, '; ', dict, depth);
  if (parts !== null) return parts;
  for (const template of dict.templates) {
    if (specificOnly && !template.specific) continue;
    if (!text.includes(template.anchor)) continue;
    const match = template.pattern.exec(text);
    const filled = match && fill(template, match.slice(1), dict, depth);
    if (filled != null) return filled;
  }
  return null;
}

/** All parts or nothing, so no sentence ends up half translated. */
function allParts(text: string, separator: RegExp, joiner: string, dict: Dictionary, depth: number): string | null {
  const parts = text.split(separator);
  if (parts.length < 2) return null;
  const translated = parts.map((part) => lookup(part, dict, depth));
  return translated.some((part) => part === null) ? null : translated.join(joiner);
}

/** Line by line, except where several lines together form one known text. */
function lines(all: string[], dict: Dictionary, depth: number): string {
  const result: string[] = [];
  for (let start = 0; start < all.length; ) {
    let size = Math.min(MAX_BLOCK_LINES, all.length - start);
    let block: string | undefined;
    while (size > 1 && block === undefined) {
      block = dict.exact.get(all.slice(start, start + size).join('\n'));
      if (block === undefined) size -= 1;
    }
    result.push(block ?? lenient(all[start], dict, depth));
    start += size;
  }
  return result.join('\n');
}

/** Translates what is known: the whole text, its lines, its sentences or the items of a list. */
function lenient(text: string, dict: Dictionary, depth: number): string {
  if (!text.trim()) return text;
  const whole = lookup(text, dict, depth);
  if (whole !== null) return whole;
  if (text.includes('\n')) {
    return lines(text.split('\n'), dict, depth);
  }
  const [, before, inner, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) as RegExpExecArray;
  if (before || after) return before + lenient(inner, dict, depth) + after;
  if (text.startsWith('- ')) return `- ${lenient(text.slice(2), dict, depth)}`;
  // Inside a message, a list may mix known words with names.
  if (depth > 0 && text.includes(', ')) {
    return text.split(', ').map((item) => lookup(item, dict, depth) ?? item).join(', ');
  }
  return text;
}

/**
 * Shows a text the server composed in the reader's language. Unknown texts, such as
 * names and what players wrote, come back unchanged. Works for stored messages too.
 */
export function serverText(text: string): string {
  const dict = dictionary(currentLocale());
  const cached = dict.cache.get(text);
  if (cached !== undefined) return cached;
  const translated = lenient(text, dict, 0);
  if (dict.cache.size >= CACHE_LIMIT) dict.cache.clear();
  dict.cache.set(text, translated);
  return translated;
}

/** A name or description from the game catalog; everything else comes back like from `serverText`. */
export function catalogText(text: string): string {
  return catalogs.get(currentLocale())?.get(text) ?? serverText(text);
}

/** Fields that only ever hold a catalog name. Own names of players have other keys. */
const CATALOG_KEYS =
  /^(?:(?:commodity|offeredCommodity|wantedCommodity|building|function|shipClass|class|fieldType|systemType|type|region|dominantRegion|layer|faction|buildplan|default|nextQueued)Name|moduleNames)$/;
/** Lists and objects whose `name` comes from the catalog. */
const CATALOG_PARENTS =
  /^(?:commodity|commodities|usableCommodities|tradeableCommodities|ores|region|adminRegion|layer|targetLayer|layers|fieldType|byFieldType|functions|activeFunctions|present|active|research|shipReward|award|buildings|modules|shipClasses|terraformingJobs|moduleJobs|compatible|options|choices|buildplan)$/;
/** Endpoints that return nothing but catalog entries. */
const CATALOG_PATHS =
  /^\/(?:factions|research|starmap\/layers|spacecraft\/classes|colonies\/(?:buildings|commodities|terraforming)|database\/(?:commodities|modules|system-types|planet-types|regions|ship-classes|station-classes))(?:\/(?:all|available|tree|[\w-]+))?(?:\?|$)/;
const CATALOG_IDS = ['commodityId', 'torpedoTypeId', 'techId'];
const DISPLAY_NAME_IDS = ['commodityId', 'hangarCommodityId', 'itemKey', 'moduleType', 'shipClassKey', 'podId'];

/** Whether a field holds a catalog name; `parent` is the key of the object or list around it. */
function isCatalogName(key: string, record: Record<string, unknown>, parent: string, path: string): boolean {
  if (CATALOG_KEYS.test(key)) return true;
  if (key === 'displayName') return DISPLAY_NAME_IDS.some((id) => id in record);
  // What a commodity converter turns into what.
  if (key === 'sourceName' || key === 'targetName') return 'sourceCommodityId' in record;
  if (key !== 'name') return false;
  return CATALOG_PARENTS.test(parent) || CATALOG_PATHS.test(path) || CATALOG_IDS.some((id) => id in record);
}

/** Fields that hold a text composed by the server on every endpoint. */
const STATUS_KEYS = /^(?:message|detail|warning|notice|hint|\w*[rR]easons?|shieldBlocked|requirementLabel|locationLabel)$/;
/** Fields that hold such texts too, except where players write into them. */
const CONTENT_KEYS =
  /^(?:text|lines|information|title|label|\w+Label|description|effects|effectLines|effectTexts|difficulty|shipHint|warnings|events)$/;
/** Endpoints whose titles and texts are written by players or the game team. */
const WRITTEN_BY_PEOPLE = /^\/(?:holonet|rpg|forum|notes|news|contacts|ignore-list|alliances|messages|private)(?=[/?]|$)/;
/** The administration stays German. */
const ADMIN = /^\/(?:admin|multi)(?=[/?]|$)/;

function isServerMessage(value: Record<string, unknown>): boolean {
  return (
    typeof value.body === 'string' &&
    (value.isSystem === true ||
      (typeof value.folder === 'string' && value.folder !== 'PERSONAL'))
  );
}

interface Fields {
  isText: (key: string) => boolean;
  path: string;
}

function translateValue(
  value: unknown,
  translate: ((text: string) => string) | null,
  fields: Fields,
  parent = '',
): unknown {
  if (typeof value === 'string') return translate ? translate(value) : value;
  if (Array.isArray(value)) return value.map((item) => translateValue(item, translate, fields, parent));
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const serverMessage = isServerMessage(record);
  return Object.fromEntries(
    Object.entries(record).map(([key, item]) => {
      const isText = fields.isText(key) || (key === 'body' && serverMessage);
      const isName = !isText && isCatalogName(key, record, parent, fields.path);
      return [
        key,
        translateValue(
          item,
          isText ? serverText : isName ? catalogText : null,
          fields,
          // Entries of a map, keyed by an ID, belong to the map itself.
          /^\d+$/.test(key) ? parent : key,
        ),
      ];
    }),
  );
}

/** Translates the server-written texts in a response or event; `path` is the API path, if any. */
export function translatePayload<T>(payload: T, path = ''): T {
  if (ADMIN.test(path)) return payload;
  const written = WRITTEN_BY_PEOPLE.test(path);
  return translateValue(payload, null, {
    isText: (key) => STATUS_KEYS.test(key) || (!written && CONTENT_KEYS.test(key)),
    path,
  }) as T;
}
