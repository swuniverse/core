import { Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { currentLocale, onLocaleChange } from '../../lib/i18n';

/** Remounts the app on a language change, so every `t()` below it runs again. */
export function LocaleRoot({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(onLocaleChange, currentLocale);
  return <Fragment key={locale}>{children}</Fragment>;
}
