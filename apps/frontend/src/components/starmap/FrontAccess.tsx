import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../../services/api';

export const FrontAccess = createContext<boolean | null | 'error'>(false);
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
  useEffect(() => {
    if (!ready) return;
    let active = true;
    let revision = 0;
    const check = async () => {
      const current = ++revision;
      try {
        const result = await api.post<{ unlocked: boolean }>(
          '/front-missions/access',
          {},
        );
        if (active && current === revision)
          setAccess(result?.unlocked === true);
      } catch {
        if (active && current === revision) setAccess('error');
      }
    };
    void check();
    const retry = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', retry);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', retry);
    };
  }, [ready]);
  return (
    <FrontAccess.Provider value={ready ? access : null}>
      {children}
    </FrontAccess.Provider>
  );
}

export function FrontGate({ children }: { children: ReactNode }) {
  const access = useContext(FrontAccess);
  if (access === null) return null;
  if (access === 'error')
    return (
      <p>Die Verbindung ist fehlgeschlagen. Bitte lade die Seite erneut.</p>
    );
  return access ? <>{children}</> : <Navigate to="/" replace />;
}
