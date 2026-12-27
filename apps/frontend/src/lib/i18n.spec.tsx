import { act, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { LocaleRoot } from '../components/i18n/LocaleRoot';
import { en } from '../locales/en';
import { formatDate, formatGameDateTime, formatNumber } from './format';
import { applyLocale, currentLocale, initLocale, storedLocale, t } from './i18n';

const browserLanguage = (value: string) =>
  vi.spyOn(navigator, 'language', 'get').mockReturnValue(value);

afterEach(() => {
  act(() => applyLocale('de'));
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('language', () => {
  it('keeps German source texts and translates them to English', () => {
    expect(t('Einstellungen')).toBe('Einstellungen');
    applyLocale('en');
    expect(t('Einstellungen')).toBe('Settings');
    expect(document.documentElement.lang).toBe('en');
    expect(storedLocale()).toBe('en');
  });

  it('shows a missing translation in German with its values filled in', () => {
    applyLocale('en');
    expect(t('Kolonie: {{name}}. Fertig', { name: '$t(Profil) <b>' })).toBe(
      'Kolonie: $t(Profil) <b>. Fertig',
    );
  });

  it('starts in the remembered language, otherwise in the browser language', () => {
    browserLanguage('en-US');
    initLocale();
    expect(currentLocale()).toBe('en');
    expect(storedLocale()).toBeNull();
    applyLocale('de');
    initLocale();
    expect(currentLocale()).toBe('de');
  });

  it('formats numbers and dates in the chosen language', () => {
    const date = new Date(2026, 10, 14, 18, 30).toISOString();
    applyLocale('en');
    expect(formatNumber(1_234_567)).toBe('1,234,567');
    expect(formatDate(date)).toBe('11/14/2026');
    expect(formatGameDateTime(date)).toBe('11/14/3 ABY, 18:30');
  });

  it('rebuilds mounted pages on a change', () => {
    const Page = () => <p>{t('Profil')}</p>;
    render(<LocaleRoot><Page /></LocaleRoot>);
    expect(screen.getByText('Profil')).toBeTruthy();
    act(() => applyLocale('en'));
    expect(screen.getByText('Profile')).toBeTruthy();
  });
});

describe('English texts', () => {
  it('exist for every literal passed to t()', () => {
    const root = resolve(__dirname, '..');
    const missing = new Set<string>();
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(file) || /\.spec\.tsx?$/.test(file)) continue;
      const text = readFileSync(join(root, file), 'utf8');
      if (!text.includes('lib/i18n') && !text.includes('./i18n')) continue;
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text === 't' &&
          ts.isStringLiteralLike(node.arguments[0]) &&
          !(node.arguments[0].text in en)
        )
          missing.add(node.arguments[0].text);
        ts.forEachChild(node, visit);
      };
      visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX));
    }
    expect([...missing]).toEqual([]);
  });

  it('keep the placeholders of their German source', () => {
    const placeholders = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort();
    for (const [german, english] of Object.entries(en))
      expect(placeholders(english), german).toEqual(placeholders(german));
  });
});
