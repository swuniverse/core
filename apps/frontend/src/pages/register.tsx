import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../services/api';
import { WIKI_URL } from '../lib/external-links';
import { useAuthStore } from '../stores/auth.store';
import { factionColor, factionPoster } from '../components/auth/faction-posters';
import { MusterungShell } from '../components/auth/MusterungShell';
import type { AuthResponse, RegisterResponse } from '@swuniverse/shared';
import { LocaleSelect } from '../components/i18n/LocaleSelect';
import { applyLocale, currentLocale, onLocaleChange, t } from '../lib/i18n';

interface FactionOption {
  id: number;
  key: string;
  name: string;
  colorPrimary: string;
  playerCount: number;
  playerLimit: number;
  isSelectable: boolean;
  hasFreePlayerSlots: boolean;
}

interface Draft {
  username: string;
  email: string;
  password: string;
  factionId: number | null;
  acceptedTerms: boolean;
  registeredEmail: string | null;
}

/** A language change rebuilds the page; this carries the entries over, in memory only. */
let draft: Draft | null = null;

function passwordStrength(pw: string): number {
  if (pw.length === 0) return 0;
  if (pw.length < 8) return 1;
  const hasDigit = /\d/.test(pw);
  const hasSpecial = /[^a-zA-Z0-9]/.test(pw);
  if (hasDigit && hasSpecial) return 4;
  if (hasDigit || hasSpecial) return 3;
  return 2;
}

export function RegisterPage() {
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [username, setUsername] = useState(draft?.username ?? '');
  const [email, setEmail] = useState(draft?.email ?? '');
  const [password, setPassword] = useState(draft?.password ?? '');
  const [showPassword, setShowPassword] = useState(false);
  const [factionId, setFactionId] = useState<number | null>(draft?.factionId ?? null);
  const [acceptedTerms, setAcceptedTerms] = useState(draft?.acceptedTerms ?? false);
  const [factions, setFactions] = useState<FactionOption[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(draft?.registeredEmail ?? null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');

  useEffect(() => {
    draft = null;
  }, []);

  useEffect(
    () =>
      onLocaleChange(() => {
        draft = { username, email, password, factionId, acceptedTerms, registeredEmail };
      }),
    [username, email, password, factionId, acceptedTerms, registeredEmail],
  );

  useEffect(() => {
    api.get<FactionOption[]>('/factions').then(setFactions);
  }, []);

  const selected = factions.find((f) => f.id === factionId);

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!factionId) {
      setError(t('Wähle eine Fraktion'));
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await api.post<AuthResponse | RegisterResponse>('/auth/register', {
        username,
        email,
        password,
        factionId,
        acceptedTerms,
        language: currentLocale(),
      });
      if ('accessToken' in res) {
        // Without mandatory email verification the account is active at once.
        setAuth(res.accessToken, res.refreshToken, res.user);
        navigate('/');
      } else {
        setRegisteredEmail(res.email);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('Registrierung fehlgeschlagen'));
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (!registeredEmail) return;
    setResendState('sending');
    try {
      await api.post('/auth/resend-verification', { email: registeredEmail });
    } finally {
      setResendState('sent');
    }
  }

  if (registeredEmail) {
    return (
      <MusterungShell>
        <section className="mus-mail" aria-labelledby="mail-title">
          <h1 id="mail-title">{t('Dein Bescheid ist unterwegs.')}</h1>
          <p>
            {t('Der Bestätigungslink ging an')}{' '}<strong>{registeredEmail}</strong>{' '}{t('und gilt 24 Stunden.')}
          </p>
          <div className="mus-actions">
            <button
              className="mus-btn mus-btn--line"
              type="button"
              onClick={handleResend}
              disabled={resendState !== 'idle'}
            >
              {resendState === 'sending'
                ? t('Wird gesendet...')
                : resendState === 'sent'
                  ? t('Mail wurde erneut gesendet')
                  : t('Mail erneut senden')}
            </button>
            <Link className="mus-btn mus-btn--line" to="/#login">
              {t('Zum Login')}
            </Link>
          </div>
        </section>
      </MusterungShell>
    );
  }

  return (
    <MusterungShell>
      <form className="mus-draft" onSubmit={handleSubmit}>
        <section aria-labelledby="draft-title">
          <h1 id="draft-title">{t('Musterungsbogen')}</h1>
          <p className="mus-draft__lead">{t('Unter welcher Flagge dienst du?')}</p>
          <fieldset className="mus-pick">
            <legend className="sr-only">{t('Fraktion wählen')}</legend>
            {factions
              .filter((f) => f.isSelectable)
              .map((f) => {
                const poster = factionPoster(f.key);
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={factionId === f.id}
                    disabled={!f.hasFreePlayerSlots}
                    title={
                      f.hasFreePlayerSlots
                        ? undefined
                        : t('Alle vorgesehenen Spielerplätze dieser Fraktion sind belegt')
                    }
                    onClick={() => {
                      setError('');
                      setFactionId(f.id);
                    }}
                    style={factionColor(f.colorPrimary)}
                  >
                    {poster ? (
                      <img src={poster.src} width={900} height={1350} alt="" />
                    ) : (
                      <span className="mus-pick__blank" aria-hidden="true" />
                    )}
                    <span className="mus-pick__label">
                      <b>{f.name}</b>
                      {t('{{value}} Siedler', { value: f.playerLimit > 0 ? `${f.playerCount}/${f.playerLimit}` : f.playerCount })}
                      {!f.hasFreePlayerSlots && t(', voll')}
                    </span>
                  </button>
                );
              })}
          </fieldset>
        </section>

        <section className="mus-sheet" aria-labelledby="sheet-title">
          <h2 id="sheet-title">{t('Personalien')}</h2>
          <p className="mus-sheet__note">
            {selected ? t('Du trittst {{name}} bei.', { name: selected.name }) : t('Wähle zuerst deine Fraktion.')}
          </p>
          {error && (
            <div className="mus-error" role="alert" tabIndex={-1}>
              {error}
            </div>
          )}
          <label className="mus-field">
            {t('Commander-Name')}{' '}<small>{t('3 bis 32 Zeichen')}</small>
            <input
              name="commander"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              minLength={3}
              maxLength={32}
            />
          </label>
          <label className="mus-field">
            {t('E-Mail')}{' '}<small>{t('zur Kontobestätigung')}</small>
            <input
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="mus-field">
            {t('Passwort')}{' '}<small>{t('mindestens 8 Zeichen')}</small>
            <span className="mus-pw">
              <input
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? t('Passwort verbergen') : t('Passwort anzeigen')}
                aria-pressed={showPassword}
              >
                {showPassword ? t('Verbergen') : t('Anzeigen')}
              </button>
            </span>
            {password.length > 0 && (
              <span className="mus-meter" data-level={passwordStrength(password)} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
            )}
          </label>
          <label className="mus-field">
            {t('Sprache')}{' '}<small>{t('für Spiel und E-Mails, später änderbar')}</small>
            <LocaleSelect onSelect={applyLocale} disabled={loading} />
          </label>
          <label className="mus-terms">
            <input
              name="acceptedTerms"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
            />
            <span>
              {t('Ich habe die')}{' '}
              <a href={WIKI_URL} target="_blank" rel="noopener noreferrer">
                {t('Spielregeln')}
              </a>{' '}
              {t('und den')}{' '}
              <Link to="/datenschutz" target="_blank">
                {t('Datenschutzhinweis')}
              </Link>{' '}
              {t('gelesen und bin damit einverstanden.')}
            </span>
          </label>
          <div>
            <button
              className="mus-btn mus-btn--primary"
              type="submit"
              disabled={loading || !factionId || !acceptedTerms}
            >
              {loading ? t('Wird registriert...') : t('Commander registrieren')}
            </button>
          </div>
          <p className="mus-meta">
            {t('Schon registriert?')}{' '}<Link to="/#login">{t('Zum Login')}</Link>
          </p>
        </section>
      </form>
    </MusterungShell>
  );
}
