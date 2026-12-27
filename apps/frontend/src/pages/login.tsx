import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { LoginForm } from '../components/auth/LoginForm';
import { MusterungShell } from '../components/auth/MusterungShell';
import { factionColor, factionPoster } from '../components/auth/faction-posters';
import { LegalLinks } from '../components/legal/LegalLinks';
import { t } from '../lib/i18n';

interface PosterFaction {
  id: number;
  key: string;
  name: string;
  colorPrimary: string;
  isSelectable: boolean;
}

export function LoginPage() {
  const [maintenance, setMaintenance] = useState(false);
  const [round, setRound] = useState<number | null>(null);
  const [factions, setFactions] = useState<PosterFaction[]>([]);
  const [searchParams] = useSearchParams();
  const maintenanceMessage = searchParams.get('maintenance');
  const vacationActivated = searchParams.get('vacation') === 'activated';

  useEffect(() => {
    api
      .get<{ status: string; round?: number | null }>('/game-status')
      .then((s) => {
        setMaintenance(s?.status === 'MAINTENANCE');
        setRound(s?.round ?? null);
      })
      .catch(() => undefined);
    api
      .get<PosterFaction[]>('/factions')
      .then((list) => setFactions(Array.isArray(list) ? list.filter((f) => f.isSelectable) : []))
      .catch(() => undefined);
  }, []);

  return (
    <MusterungShell>
      <div className="mus-login">
        <LoginForm
          heading={
            <div>
              <h1>{t('Zurück zum Dienst.')}</h1>
              <p className="mus-sheet__note">{t('Die Front hat auf dich gewartet.')}</p>
            </div>
          }
          notices={
            <>
              {maintenanceMessage && (
                <div className="mus-notice-line" role="status">
                  {maintenanceMessage}
                </div>
              )}
              {vacationActivated && (
                <div className="mus-notice-line" role="status">
                  {t('Urlaubsmodus aktiviert. Er wird in 48 Stunden wirksam.')}
                </div>
              )}
            </>
          }
          meta={
            <>
              <div className="mus-meta mus-meta--row">
                {!maintenance && <Link to="/register">{t('Registrieren')}</Link>}
                <Link to="/lost-password">{t('Passwort vergessen?')}</Link>
                {round !== null && <span>{t('Runde {{round}}', { round })}</span>}
              </div>
              <LegalLinks className="mus-meta mus-meta--row" />
            </>
          }
        />
        <div className="mus-wall">
          {factions.map((f) => {
            const poster = factionPoster(f.key);
            return (
              <figure className="mus-poster" key={f.id} style={factionColor(f.colorPrimary)}>
                {poster && <img src={poster.src} width={900} height={1350} alt={poster.alt} />}
                <figcaption>
                  <b>{poster?.slogan ?? f.name}</b>
                  {poster && <span>{f.name}</span>}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    </MusterungShell>
  );
}
