import { useEffect, useState, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../services/api';
import { WIKI_URL } from '../lib/external-links';
import { useAuthStore } from '../stores/auth.store';
import { factionColor, factionPoster } from '../components/auth/faction-posters';
import { MusterungShell } from '../components/auth/MusterungShell';
import type { AuthResponse, RegisterResponse } from '@swuniverse/shared';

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
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [factionId, setFactionId] = useState<number | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [factions, setFactions] = useState<FactionOption[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');

  useEffect(() => {
    api.get<FactionOption[]>('/factions').then(setFactions);
  }, []);

  const selected = factions.find((f) => f.id === factionId);

  async function handleSubmit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!factionId) {
      setError('Wähle eine Fraktion');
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
      });
      if ('accessToken' in res) {
        // Without mandatory email verification the account is active at once.
        setAuth(res.accessToken, res.refreshToken, res.user);
        navigate('/');
      } else {
        setRegisteredEmail(res.email);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registrierung fehlgeschlagen');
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
          <h1 id="mail-title">Dein Bescheid ist unterwegs.</h1>
          <p>
            Der Bestätigungslink ging an <strong>{registeredEmail}</strong> und gilt 24 Stunden.
          </p>
          <div className="mus-actions">
            <button
              className="mus-btn mus-btn--line"
              type="button"
              onClick={handleResend}
              disabled={resendState !== 'idle'}
            >
              {resendState === 'sending'
                ? 'Wird gesendet...'
                : resendState === 'sent'
                  ? 'Mail wurde erneut gesendet'
                  : 'Mail erneut senden'}
            </button>
            <Link className="mus-btn mus-btn--line" to="/login">
              Zum Login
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
          <h1 id="draft-title">Musterungsbogen</h1>
          <p className="mus-draft__lead">Unter welcher Flagge dienst du?</p>
          <fieldset className="mus-pick">
            <legend className="sr-only">Fraktion wählen</legend>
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
                        : 'Alle vorgesehenen Spielerplätze dieser Fraktion sind belegt'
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
                      {f.playerLimit > 0 ? `${f.playerCount}/${f.playerLimit}` : f.playerCount}{' '}
                      Siedler
                      {!f.hasFreePlayerSlots && ', voll'}
                    </span>
                  </button>
                );
              })}
          </fieldset>
        </section>

        <section className="mus-sheet" aria-labelledby="sheet-title">
          <h2 id="sheet-title">Personalien</h2>
          <p className="mus-sheet__note">
            {selected ? `Du trittst ${selected.name} bei.` : 'Wähle zuerst deine Fraktion.'}
          </p>
          {error && (
            <div className="mus-error" role="alert" tabIndex={-1}>
              {error}
            </div>
          )}
          <label className="mus-field">
            Commander-Name <small>3 bis 32 Zeichen</small>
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
            E-Mail <small>zur Kontobestätigung</small>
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
            Passwort <small>mindestens 8 Zeichen</small>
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
                aria-label={showPassword ? 'Passwort verbergen' : 'Passwort anzeigen'}
                aria-pressed={showPassword}
              >
                {showPassword ? 'Verbergen' : 'Anzeigen'}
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
          <label className="mus-terms">
            <input
              name="acceptedTerms"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
            />
            <span>
              Ich habe die{' '}
              <a href={WIKI_URL} target="_blank" rel="noopener noreferrer">
                Spielregeln
              </a>{' '}
              und den{' '}
              <Link to="/datenschutz" target="_blank">
                Datenschutzhinweis
              </Link>{' '}
              gelesen und bin damit einverstanden.
            </span>
          </label>
          <div>
            <button
              className="mus-btn mus-btn--primary"
              type="submit"
              disabled={loading || !factionId || !acceptedTerms}
            >
              {loading ? 'Wird registriert...' : 'Commander registrieren'}
            </button>
          </div>
          <p className="mus-meta">
            Schon registriert? <Link to="/login">Zum Login</Link>
          </p>
        </section>
      </form>
    </MusterungShell>
  );
}
