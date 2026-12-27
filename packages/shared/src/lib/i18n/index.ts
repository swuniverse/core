export const LOCALES = ['de', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
/** The game's source language; players without a choice keep it. */
export const DEFAULT_LOCALE: Locale = 'de';

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}
