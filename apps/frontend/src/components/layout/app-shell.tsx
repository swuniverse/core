import { FrontAccessProvider } from '../starmap/FrontAccess';
import { FrontTourProvider } from '../tutorial/FrontTour';
import { refreshPlayerNames, resetPlayerNames } from '../../stores/player-names.store';
import { useInterfaceTheme } from '../../hooks/use-interface-theme';
import { useAccountLocale } from '../../hooks/use-account-locale';
import { useDefaultViewRedirect } from '../../hooks/use-default-view-redirect';
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import type { ColonyTickReportPayload, TutorialView } from '@swuniverse/shared';
import { Header } from './header';
import { Sidebar } from './sidebar';
import { BottomNav } from './bottom-nav';
import { OrderBroadcastOverlay } from '../OrderBroadcastOverlay';
import { useSocket } from '../../hooks/use-socket';
import type { UserProfile } from '@swuniverse/shared';
import { api } from '../../services/api';
import { useAuthStore } from '../../stores/auth.store';
import { TutorialPadd } from '../tutorial/TutorialPadd';
import { t } from '../../lib/i18n';

type GameStatus = {
  status: 'ONLINE' | 'TICK' | 'MAINTENANCE_ANNOUNCED' | 'MAINTENANCE';
  message: string;
  round: number | null;
  version: string;
  changelogNewsId: number | null;
};

export function tutorialViewForPath(pathname: string): TutorialView | null {
  if (pathname === '/') return 'maindesk';
  const segment = pathname.split('/').filter(Boolean)[0];
  const views: Record<string, TutorialView> = {
    colonies: 'colony',
    research: 'research',
    spacecraft: 'spacecraft',
    starmap: 'starmap',
    messages: 'messages',
    holonet: 'holonet',
  };
  return views[segment] ?? null;
}

function formatColonyTickReport(payload: ColonyTickReportPayload): string {
  const first = payload.events[0];
  const reactivatedCount = payload.events.reduce(
    (count, event) => count + (event.reactivatedCount ?? 0),
    0,
  );
  const suffix =
    (payload.events.length > 1 ? ` (+${payload.events.length - 1})` : '') +
    (reactivatedCount > 0
      ? ` ${t('– Es wurden {{reactivatedCount}} Orbitalgebäude reaktiviert', { reactivatedCount })}`
      : '');
  if (!first) return t('Kolonie {{colonyId}}: Tickreport', { colonyId: payload.colonyId });
  if (first.type === 'BUILDING_DEACTIVATED') {
    return t('Kolonie {{colonyId}}: Gebäude auf Feld {{fieldIndex}} deaktiviert ({{reason}}){{suffix}}', { colonyId: payload.colonyId, fieldIndex: first.fieldIndex ?? '?', reason: first.reason ?? t('Mangel'), suffix });
  }
  if (first.type === 'STORAGE_FULL') {
    return t('Kolonie {{colonyId}}: Lager voll{{suffix}}', { colonyId: payload.colonyId, suffix });
  }
  if (first.type === 'BUILDING_FINISHED') {
    return t('Kolonie {{colonyId}}: Gebäude fertiggestellt{{suffix}}', { colonyId: payload.colonyId, suffix });
  }
  if (first.type === 'TERRAFORMING_FINISHED') {
    return t('Kolonie {{colonyId}}: Geoengineering abgeschlossen{{suffix}}', { colonyId: payload.colonyId, suffix });
  }
  if (first.type === 'WRECK_REPAIRED') {
    return t('Kolonie {{colonyId}}: Wrack repariert{{suffix}}', { colonyId: payload.colonyId, suffix });
  }
  if (first.type === 'DOME_FINISHED') {
    return t('Kolonie {{colonyId}}: Kuppel fertiggestellt{{suffix}}', { colonyId: payload.colonyId, suffix });
  }
  return t('Kolonie {{colonyId}}: {{total}} Tick-Ereignis(se)', { colonyId: payload.colonyId, total: payload.events.length });
}

export function AppShell() {
  const [tickReports, setTickReports] = useState<string[]>([]);
  const [gameStatus, setGameStatus] = useState<GameStatus | null>(null);
  const user = useAuthStore((state) => state.user);
  useInterfaceTheme(user?.id, user?.faction);
  useAccountLocale(user?.id);
  useDefaultViewRedirect(user);
  const setUser = useAuthStore((state) => state.setUser);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    resetPlayerNames();
    return resetPlayerNames;
  }, [user?.id]);
  useEffect(() => {
    if (user?.id) void refreshPlayerNames().catch(() => undefined);
  }, [user?.id, location.pathname]);


  useEffect(() => {
    void api
      .get<UserProfile>('/auth/me')
      .then(setUser)
      .catch(() => undefined);
  }, [setUser]);

  useEffect(() => {
    void api
      .get<GameStatus>('/game-status')
      .then(setGameStatus)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!user.onboardingCompleted && location.pathname !== '/claim-colony') {
      navigate('/claim-colony', { replace: true });
    }
  }, [location.pathname, navigate, user]);
  useSocket();
  useSocket('TICK', () => window.location.reload());
  useSocket('COLONY_TICK_REPORT', (payload) => {
    const message = formatColonyTickReport(payload as ColonyTickReportPayload);
    setTickReports((reports) => [message, ...reports].slice(0, 3));
    window.setTimeout(() => {
      setTickReports((reports) => reports.filter((item) => item !== message));
    }, 8000);
  });

  return (
    <div className="min-h-svh bg-swu-bg">
      <Header />
      <FrontAccessProvider key={user?.id} ready={!!user?.onboardingCompleted}>
        <Sidebar gameStatus={gameStatus} />
        <BottomNav />
        <FrontTourProvider>
          <TutorialPadd view={tutorialViewForPath(location.pathname)} />
          <OrderBroadcastOverlay />
          {gameStatus?.status !== 'ONLINE' && (
            <div
              className={`fixed inset-x-0 top-[58px] z-40 border-b px-3 py-2 text-center text-xs md:top-[86px] ${
                gameStatus?.status === 'MAINTENANCE'
                  ? 'border-red-400/40 bg-red-950/95 text-red-100'
                  : 'border-amber-400/40 bg-amber-950/95 text-amber-100'
              }`}
            >
              <strong>
                {gameStatus?.status === 'MAINTENANCE'
                  ? t('Wartung läuft')
                  : gameStatus?.status === 'TICK'
                    ? t('Tick läuft')
                    : t('Wartung angekündigt')}
              </strong>
              {gameStatus?.message && ` — ${gameStatus.message}`}
            </div>
          )}
          {tickReports.length > 0 && (
            <div className="fixed right-3 top-[66px] z-50 w-[min(360px,calc(100vw-24px))] space-y-2 md:top-[94px]">
              {tickReports.map((report) => (
                <div
                  key={report}
                  className="rounded border border-swu-accent/50 bg-swu-surface px-3 py-2 text-xs text-swu-primary shadow-xl"
                >
                  {report}
                </div>
              ))}
            </div>
          )}
          <main className="mt-[58px] px-3 py-2 pb-[calc(56px+env(safe-area-inset-bottom,0px)+8px)] md:ml-[68px] md:mt-[86px] md:px-4 md:pb-2">
            <Outlet />
          </main>
        </FrontTourProvider>
      </FrontAccessProvider>
    </div>
  );
}
