import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import { en } from '../locales/en';
import { serverDe, serverEn } from '../locales/server';
import { applyLocale } from './i18n';
import { serverText, translatePayload } from './server-text';

afterEach(() => applyLocale('de'));

describe('server texts in English', () => {
  const english = (text: string) => {
    applyLocale('en');
    return serverText(text);
  };

  it('fills in names and translates known values', () => {
    expect(english('Die Kolonie wurde von der Falke angegriffen.')).toBe('The colony was attacked by the Falke.');
    expect(english('In Sektor 12|7 befinden sich 3 Flotte(n) auf [b][color=red]Alarm Rot![/color][/b]')).toBe(
      'There are 3 Fleet(s) on [b][color=red]Red Alert![/color][/b] in sector 12|7',
    );
  });

  it('translates the terrain names of a finished geoengineering', () => {
    expect(
      english('Geoengineering auf Feld 23 abgeschlossen: Bewachsene Felsplatte wurde in Felsplatte umgewandelt.'),
    ).toBe('Geoengineering on field 23 completed: Overgrown Rock Slab was converted to Rock Slab.');
  });

  it('translates a battle report line by line and keeps unknown lines', () => {
    expect(
      english(
        'Eigene Schiffe auf [b][color=red]Alarm Rot[/color][/b], Kampf in Sektor 1|2\n- Gebäudeschaden: 5\nXyzzy',
      ),
    ).toBe('Own ships on [b][color=red]Red Alert[/color][/b], battle in sector 1|2\n- Building damage: 5\nXyzzy');
  });

  it('recognises an order with its effect and a ship name in front of a report', () => {
    expect(
      english(
        'Danke Han für deine Suche nach Bugs! Du hast diesen Monat mit Abstand die meisten gefunden!\n[[effect]]Effekt: 30 Tage +5 % auf die Produktion von Doonium, Kunststoff und Durastahl',
      ),
    ).toBe(
      'Thank you Han for hunting bugs! You found by far the most this month!\n[[effect]]Effect: 30 days of +5% production of Doonium, Plastic and Durasteel',
    );
    expect(english('Falke: Wurmloch durchflogen')).toBe('Falke: passed through a wormhole');
    expect(english('Falke: Beeinträchtigung der Zielerfassung durch unbekannten Feldtyp')).toMatch(/^Falke: .*unknown field type$/);
    expect(english('Han: Bis morgen')).toBe('Han: Bis morgen');
  });

  it('keeps values within their line and sentence', () => {
    expect(english('Die Wache feuert mit einem Laser auf die Falke\n- Xyzzy')).toBe(
      'The Wache fires at the Falke with a Laser\n- Xyzzy',
    );
    expect(
      english(
        'Die Kolonie Bespin hat 2 Crewman zu der Falke transferiert. Die Kolonie Bespin hat 1 Crewman von der Falke transferiert.',
      ),
    ).not.toMatch(/transferiert| hat /);
  });

  it('separates a name of several words from the known text after it', () => {
    expect(english('Leia hat im Namen der Allianz Rogue Squadron den Beziehungsvorschlag angenommen')).toBe(
      'Leia accepted the relation proposal on behalf of the alliance Rogue Squadron',
    );
  });

  it('leaves names, unknown texts and half-known sentences alone', () => {
    for (const text of ['Der Rote Blitz', '3 auf Tatooine', 'Unbekannter Satz. Die Allianz existiert nicht.', '', '  '])
      expect(english(text)).toBe(text);
  });

  it('is stable when applied twice', () => {
    const once = english('Die Allianz existiert nicht');
    expect(once).not.toBe('Die Allianz existiert nicht');
    expect(serverText(once)).toBe(once);
  });

  it('stays fast on long unknown texts', () => {
    applyLocale('en');
    const text = Array.from({ length: 400 }, (_, i) => `Die Zeile ${i} von der Kolonie auf Feld ${i}, unbekannt`).join('\n');
    const start = performance.now();
    serverText(text);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe('server texts in German', () => {
  it('keeps German and translates what the server words in English', () => {
    expect(serverText('Die Allianz existiert nicht')).toBe('Die Allianz existiert nicht');
    expect(serverText('Verification link has expired')).toBe('Der Bestätigungslink ist abgelaufen');
  });
});

describe('translatePayload', () => {
  const known = 'Die Allianz existiert nicht';
  const translated = 'The alliance does not exist';

  it('translates text fields only', () => {
    applyLocale('en');
    expect(translatePayload({ name: known, message: known, items: [{ blockReason: known, count: 2 }], none: null }, '/trade')).toEqual({
      name: known,
      message: translated,
      items: [{ blockReason: translated, count: 2 }],
      none: null,
    });
  });

  it('leaves player texts and the administration alone', () => {
    applyLocale('en');
    expect(translatePayload({ text: known }, '/holonet/posts')).toEqual({ text: known });
    expect(translatePayload({ message: known }, '/admin/users')).toEqual({ message: known });
    expect(translatePayload([{ body: known, isSystem: false, folder: 'PERSONAL' }], '/messages')).toEqual([
      { body: known, isSystem: false, folder: 'PERSONAL' },
    ]);
  });

  it('translates system messages and battle reports', () => {
    applyLocale('en');
    expect(
      translatePayload([{ body: known, isSystem: true }, { body: known, isSystem: false, folder: 'SHIP' }], '/messages'),
    ).toEqual([{ body: translated, isSystem: true }, { body: translated, isSystem: false, folder: 'SHIP' }]);
  });
});

const BACKEND = resolve(import.meta.dirname, '../../../backend/src');
/** Administration, catalogue maintenance and game set-up: German only. */
const INTERNAL_FILES =
  /spec|test-support|migrations|testing\/|deployment|seed|main\.ts|admin|catalog|editor|multi-account|game-data|nebula|npc-|maintenance|mail\/|hutten-daily\.(?:clock|controller)|tick\/|database\/(?!database)|starmap\/(?:generator|presets)|colony-sandbox/;
/** Admin actions and broken catalogue data inside files that players use too. */
const INTERNAL_TEXTS = [
  /^(?:isAdmin|forbidden|active|Sichtbarkeit) muss .*sein$/,
  /Admin-Rechte|NPC-Konten|^Admins können|^NPC account|^Invalid NPC sender|^Admin not found|^Ticks müssen|^Grund muss/,
  /^(?:Reaktor-Ladeprofil fehlt|Stationsdaten fehlen|Stationsbaukosten fehlen|Ungültiger Zufallswert|Fabrication item queue)/,
  /^(?:Ungültige oder doppelte Feldressourcen|Unbekannte Ware, ungültige|Feldtyp nicht gefunden|Chance muss)/,
  /^Award § not found$/,
  /hat folgende Waren §|^von der$/, // Listed once for each direction.
  /^Order 66:/, // The same in both languages.
];

/** Placeholders reduced to one sign, so source and dictionary compare equal. */
const shape = (text: string) => text.replace(/\{\{\w+(?::[tT])?\}\}|\{[a-z]\w*\}/g, '§');

function playerFacingTexts(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of readdirSync(BACKEND, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.ts') || INTERNAL_FILES.test(file)) continue;
    const source = ts.createSourceFile(file, readFileSync(resolve(BACKEND, file), 'utf8'), ts.ScriptTarget.Latest, true);
    const collect = (node: ts.Node): void => {
      const text = ts.isStringLiteralLike(node)
        ? node.text
        : ts.isTemplateExpression(node)
          ? node.head.text + node.templateSpans.map((span) => `§${span.literal.text}`).join('')
          : null;
      if (text !== null && /\p{L}{3,} \S/u.test(text) && !INTERNAL_TEXTS.some((known) => known.test(text))) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.set(text, `${file}:${line + 1}`);
      }
      if (text === null || ts.isTemplateExpression(node)) ts.forEachChild(node, collect);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isNewExpression(node) && /Exception$/.test(node.expression.getText())) node.arguments?.forEach(collect);
      else if (ts.isCallExpression(node) && /\.sendSystem$/.test(node.expression.getText())) {
        if (node.arguments[1]) collect(node.arguments[1]);
      } else if (ts.isPropertyAssignment(node) && /^(?:message|detail|reason|blockReason|warning)$/.test(node.name.getText()))
        collect(node.initializer);
      else ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

it('knows every message, reason and error the server words for players', () => {
  const known = new Set([...Object.keys(serverEn), ...Object.keys(serverDe), ...Object.keys(en)].map(shape));
  const missing = [...playerFacingTexts()].filter(([text]) => !known.has(shape(text))).map(([text, at]) => `${at} ${text}`);
  expect(missing).toEqual([]);
});

it('uses only values of the source text in a translation', () => {
  const names = (text: string) => new Set([...text.matchAll(/\{\{(\w+)/g)].map((match): string => match[1]));
  for (const [source, translation] of [...Object.entries(serverEn), ...Object.entries(serverDe)])
    expect([...names(translation)].filter((name) => !names(source).has(name)), source).toEqual([]);
});
