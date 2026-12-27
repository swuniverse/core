import { DEFAULT_LOCALE, type Locale } from '@swuniverse/shared';
import { currentLocale } from './i18n';
import { setCatalog } from './server-text';

const TIMEOUT_MS = 10_000;

const loaded = new Map<Locale, Promise<void>>();

async function load(locale: Locale): Promise<void> {
  const response = await fetch(`/api/catalog-translations/${locale}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Catalog translations: ${response.status}`);
  setCatalog(locale, await response.json());
}

/**
 * Resolves once the catalog names of the current language are there. Without them the game
 * stays usable with German names, so a failure only means another try with the next request.
 */
export function catalogReady(): Promise<void> {
  const locale = currentLocale();
  if (locale === DEFAULT_LOCALE) return Promise.resolve();
  let promise = loaded.get(locale);
  if (!promise) {
    promise = load(locale).catch(() => {
      loaded.delete(locale);
    });
    loaded.set(locale, promise);
  }
  return promise;
}
