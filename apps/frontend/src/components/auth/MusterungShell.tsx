import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { applyLocale, t } from '../../lib/i18n';
import { LocaleSelect } from '../i18n/LocaleSelect';

/** Kopfband und Rahmen der Zugangsseiten im Musterungs-Look (Login, Registrierung). */
export function MusterungShell({ children }: { children: ReactNode }) {
  return (
    <main className="mus">
      <header className="mus-band">
        <div className="mus__wrap mus-band__in">
          <Link className="mus-mark" to="/">
            {t('Star Wars Universe')}
          </Link>
          <nav aria-label={t('Hauptnavigation')}>
            <Link className="mus-keep" to="/">
              {t('Zur Startseite')}
            </Link>
            <LocaleSelect onSelect={applyLocale} />
          </nav>
        </div>
      </header>
      <div className="mus__wrap">{children}</div>
    </main>
  );
}
