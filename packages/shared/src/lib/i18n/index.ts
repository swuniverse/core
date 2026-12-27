export const LOCALES = ['de', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
/** The game's source language; players without a choice keep it. */
export const DEFAULT_LOCALE: Locale = 'de';

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** A German catalog text and its translation, for the admin editor. */
export interface CatalogTranslationDto {
  source: string;
  /** Where the text belongs, such as "Waren". */
  area: string;
  /** Null while the translation is missing. */
  text: string | null;
}
