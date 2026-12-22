import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Kopfband und Rahmen der Zugangsseiten im Musterungs-Look (Login, Registrierung). */
export function MusterungShell({ children }: { children: ReactNode }) {
  return (
    <main className="mus">
      <header className="mus-band">
        <div className="mus__wrap mus-band__in">
          <Link className="mus-mark" to="/">
            Star Wars Universe
          </Link>
          <nav aria-label="Hauptnavigation">
            <Link className="mus-keep" to="/">
              Zur Startseite
            </Link>
          </nav>
        </div>
      </header>
      <div className="mus__wrap">{children}</div>
    </main>
  );
}
