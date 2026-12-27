import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../../services/api';
import { t } from '../../lib/i18n';

export const FrontAccess = createContext<boolean | null | 'error'>(false);
const RETRY_MS = 10_000;
export const useFrontAccess = () => useContext(FrontAccess) === true;

// The shell remounts this provider for account changes and reloads on each tick.
export function FrontAccessProvider({
  ready,
  children,
}: {
  ready: boolean;
  children: ReactNode;
}) {
  const [access, setAccess] = useState<boolean | null | 'error'>(null);
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    let revision = 0;
    let timer: number | undefined;
    const check = async () => {
      const current = ++revision;
      window.clearTimeout(timer);
      try {
        const result = await api.post<{ unlocked: boolean }>(
          '/front-missions/access',
          {},
        );
        if (!active || current !== revision) return;
        setAccess(result?.unlocked === true);
        setFailures(0);
      } catch {
        if (!active || current !== revision) return;
        // A short outage must not take away what the player already has.
        setAccess((known) => known ?? 'error');
        setFailures((count) => count + 1);
        timer = window.setTimeout(() => void check(), RETRY_MS);
      }
    };
    void check();
    const retry = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', retry);
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [ready]);
  return (
    <FrontAccess.Provider value={ready ? access : null}>
      {children}
      {/* One failure is usually just the tick. The text names no locked area. */}
      {ready && access === 'error' && failures > 1 && (
        <p
          role="status"
          className="fixed bottom-[calc(64px+env(safe-area-inset-bottom,0px))] right-3 z-40 rounded border border-amber-400/40 bg-amber-950/95 px-3 py-2 text-xs text-amber-100 md:bottom-3"
        >
          {t('Einige Bereiche konnten nicht geladen werden. Neuer Versuch läuft …')}
        </p>
      )}
    </FrontAccess.Provider>
  );
}

export function FrontGate({ children }: { children: ReactNode }) {
  const access = useContext(FrontAccess);
  if (access === null) return null;
  if (access === 'error')
    return (
      <p>{t('Die Verbindung ist fehlgeschlagen. Neuer Versuch läuft …')}</p>
    );
  return access ? <>{children}</> : <Navigate to="/" replace />;
}
