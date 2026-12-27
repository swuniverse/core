import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { defaultViewPath, type AuthResponse } from '@swuniverse/shared';
import { api, ApiError } from '../../services/api';
import { useAuthStore } from '../../stores/auth.store';
import { markDefaultViewApplied } from '../../hooks/use-default-view-redirect';
import { t } from '../../lib/i18n';

function getRememberLoginPreference(): boolean {
  try {
    return localStorage.getItem('swu-remember-login') !== 'false';
  } catch {
    return true;
  }
}

function saveRememberLoginPreference(rememberLogin: boolean): void {
  try {
    localStorage.setItem('swu-remember-login', String(rememberLogin));
  } catch {
    // Remember-me is optional when browser storage is unavailable.
  }
}

interface LoginFormProps {
  /** Heading block; the caller picks the level (h1 on /login, h2 on the landing page). */
  heading: ReactNode;
  /** Status lines shown above errors, e.g. maintenance or vacation notices. */
  notices?: ReactNode;
  /** Links below the submit button. */
  meta?: ReactNode;
  className?: string;
}

/** Login form shared by the login page and the landing page. */
export function LoginForm({ heading, notices, meta, className = 'mus-sheet' }: LoginFormProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberLogin, setRememberLogin] = useState(getRememberLoginPreference);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);

  async function handleLogin(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setUnverified(false);
    setResendState('idle');
    setLoading(true);
    try {
      const res = await api.post<AuthResponse>('/auth/login', {
        username,
        password,
      });
      saveRememberLoginPreference(rememberLogin);
      setAuth(res.accessToken, res.refreshToken, res.user, rememberLogin);
      markDefaultViewApplied();
      navigate(
        res.user.onboardingCompleted
          ? defaultViewPath(res.defaultView, res.user.id)
          : '/onboarding',
        {
          state: res.vacationEnded ? { toast: t('Urlaubsmodus beendet') } : undefined,
        },
      );
    } catch (err) {
      setUnverified(err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED');
      setError(err instanceof ApiError ? err.message : t('Anmeldung fehlgeschlagen'));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendVerification() {
    setResendState('sending');
    try {
      await api.post('/auth/resend-verification', { email: loginEmail });
    } finally {
      setResendState('sent');
    }
  }

  return (
    <form className={className} onSubmit={handleLogin} aria-label={t('Login Formular')}>
      {heading}
      {notices}
      {error && (
        <div className="mus-error" role="alert">
          {error}
        </div>
      )}
      {unverified && (
        <div className="mus-field">
          <label htmlFor="verification-email">{t('E-Mail-Adresse deines Kontos')}</label>
          <input
            id="verification-email"
            name="verification-email"
            type="email"
            autoComplete="email"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
          />
          <button
            className="mus-btn mus-btn--line"
            type="button"
            onClick={handleResendVerification}
            disabled={!loginEmail || resendState !== 'idle'}
          >
            {resendState === 'sending'
              ? t('Wird gesendet...')
              : resendState === 'sent'
                ? t('Falls ein Konto existiert, wurde eine Mail gesendet')
                : t('Bestätigungsmail erneut senden')}
          </button>
        </div>
      )}
      <label className="mus-field">
        {t('Login-Name')}
        <input
          name="username"
          autoComplete="username"
          placeholder={t('Login-Name oder Spieler-ID')}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
        />
      </label>
      <label className="mus-field">
        {t('Passwort')}
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <label className="mus-terms">
        <input
          type="checkbox"
          name="rememberLogin"
          checked={rememberLogin}
          onChange={(event) => {
            setRememberLogin(event.target.checked);
            saveRememberLoginPreference(event.target.checked);
          }}
        />
        <span>{t('Angemeldet bleiben')}</span>
      </label>
      <div>
        <button className="mus-btn mus-btn--primary" type="submit" disabled={loading}>
          {loading ? t('Anmeldung...') : t('Login')}
        </button>
      </div>
      {meta}
    </form>
  );
}
