import i18next from 'i18next';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@swuniverse/shared';
import { en } from '../locales/en';

const STORAGE_KEY = 'swu-language';
// American English with a 24-hour clock, like the tick times.
const LOCALE_TAGS: Record<Locale, string> = { de: 'de-DE', en: 'en-US-u-hc-h23' };

const i18n = i18next.createInstance();
void i18n.init({
  lng: DEFAULT_LOCALE,
  fallbackLng: false,
  // German source texts are the keys, so dots and colons in them are plain text.
  keySeparator: false,
  nsSeparator: false,
  initAsync: false,
  interpolation: { escapeValue: false }, // React escapes on output.
  resources: { en: { translation: en } },
});

/**
 * Translates a German source text; German itself and missing texts come back unchanged.
 * Call it while rendering, never in a module-level constant, or it keeps the first language.
 */
export function t(text: string, values?: Record<string, unknown>): string {
  return i18n.t(text, values ?? {});
}

export function currentLocale(): Locale {
  return isLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
}

/** BCP 47 tag for `Intl` and `toLocaleString`. */
export function localeTag(): string {
  return LOCALE_TAGS[currentLocale()];
}

export function onLocaleChange(listener: () => void): () => void {
  i18n.on('languageChanged', listener);
  return () => i18n.off('languageChanged', listener);
}

/** The language last used in this browser, if any. */
export function storedLocale(): Locale | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null; // Storage blocked: the choice lasts for this page load.
  }
}

function activate(locale: Locale): void {
  document.documentElement.lang = locale;
  if (locale !== currentLocale()) void i18n.changeLanguage(locale);
}

/** Switches the interface and remembers the language in this browser. */
export function applyLocale(locale: Locale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage blocked: see storedLocale.
  }
  activate(locale);
}

/** Before the first render: the remembered language, otherwise the browser's. */
export function initLocale(): void {
  const browser = navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
  activate(storedLocale() ?? browser);
}
