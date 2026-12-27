import type { Locale } from '@swuniverse/shared';
import { currentLocale, t } from '../../lib/i18n';

/** Languages carry their own names, so everyone can find theirs. */
export function LocaleSelect({
  onSelect,
  disabled,
  className,
}: {
  onSelect: (locale: Locale) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <select
      aria-label={t('Sprache')}
      value={currentLocale()}
      disabled={disabled}
      onChange={(event) => onSelect(event.target.value as Locale)}
      className={className}
    >
      <option value="de" lang="de">Deutsch</option>
      <option value="en" lang="en">English</option>
    </select>
  );
}
