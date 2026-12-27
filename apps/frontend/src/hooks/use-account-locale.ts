import { useEffect } from 'react';
import { DEFAULT_LOCALE, isLocale } from '@swuniverse/shared';
import { applyLocale, storedLocale } from '../lib/i18n';
import { api } from '../services/api';

/**
 * The account's language wins. An account without one takes over the language chosen
 * in this browser, otherwise German, whatever the browser itself prefers.
 */
export function useAccountLocale(userId: number | undefined): void {
  useEffect(() => {
    if (userId === undefined) return;
    let active = true;
    void api
      .get<Record<string, string> | null>('/user/settings')
      .then(async (settings) => {
        if (!active || !settings) return;
        if (isLocale(settings.language)) return applyLocale(settings.language);
        const language = storedLocale() ?? DEFAULT_LOCALE;
        applyLocale(language);
        await api.patch('/user/settings', { language });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);
}
