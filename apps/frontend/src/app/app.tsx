import { FrontGate } from '../components/starmap/FrontAccess';
import { FrontMissionsPage } from '../pages/front-missions';
import { MultiPage } from '../pages/multi';
import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { initAnalytics, schedulePageView } from '../lib/analytics';
import { ToastProvider } from '../components/Toast';
import { DatabaseNotices } from '../components/database/DatabaseNotices';
import { useAuthStore } from '../stores/auth.store';
import { AppShell } from '../components/layout/app-shell';
import { LoginPage } from '../pages/login';
import { LandingPage } from '../pages/landing';
import { RegisterPage } from '../pages/register';
import { LostPasswordPage, ResetPasswordPage } from '../pages/password-reset';
import { VerifyEmailPage } from '../pages/verify-email';
import { ConfirmDeletionPage } from '../pages/confirm-deletion';
import { DashboardPage } from '../pages/dashboard';
import { ColoniesPage } from '../pages/colonies';
import { SpacecraftPage } from '../pages/spacecraft';
import { SpacecraftDetailPage } from '../pages/spacecraft-detail';
import { StationsPage } from '../pages/stations';
import { StarmapPage } from '../pages/starmap';
import { EventsPage } from '../pages/events';
import { TradePage } from '../pages/trade';
import { ResearchPage } from '../pages/research';
import { ResearchTreePage } from '../pages/research-tree';
import { MessagesPage } from '../pages/messages';
import { HolonetComposePage, HolonetPage } from '../pages/holonet';
import {
  RpgPlotCreatePage,
  RpgPlotDetailPage,
  RpgPlotListPage,
} from '../pages/rpg-plots';
import { OnboardingPage } from '../pages/onboarding';
import { SettingsPage } from '../pages/settings';
import { DatabasePage, DatabaseSystemDetailPage } from '../pages/database';
import { DatabaseHullDetailPage } from '../pages/database-hull';
import { DatabasePlanetTypePage, DatabaseRegionPage, DatabaseSystemTypePage } from '../pages/database-entries';
import { PlayerProfilePage } from '../pages/player-profile';
import { AllianceMemberOverviewPage } from '../pages/alliance-member-overview';
import { StarmapAdminFullmapPage } from '../pages/starmap-admin-fullmap';
import { AdminLiveMapPage } from '../pages/admin-live-map';
import { AdminPage } from '../pages/admin';
import { AdminTicksPage } from '../pages/admin-ticks';
import { AdminMassMessagePage } from '../pages/admin-mass-message';
import { AdminNewsPage } from '../pages/admin-news';
import { AdminTranslationsPage } from '../pages/admin-translations';
import { AdminScriptsPage } from '../pages/admin-scripts';
import { AdminRpgShipsPage } from '../pages/admin-rpg-ships';
import { AdminShipsPage } from '../pages/admin-ships';
import { AdminGameDataPage } from '../pages/admin-game-data';
import { AdminUsersPage } from '../pages/admin-users';
import { AdminResearchTreePage } from '../pages/admin-research-tree';
import { AdminFactionsPage } from '../pages/admin-factions';
import { AdminAwardsPage } from '../pages/admin-awards';
import { AdminTradeDealsPage } from '../pages/admin-trade-deals';
import { AdminWormholesPage } from '../pages/admin-wormholes';
import { AdminLayout } from '../components/admin/AdminLayout';
import { NotesPage } from '../pages/notes';
import { ColonyScansPage } from '../pages/colony-scans';
import { ImprintPage } from '../pages/imprint';
import { PrivacyPage } from '../pages/privacy';
import { HelpPage } from '../pages/help';
import { NewsPage } from '../pages/news';
import {
  AllianceApplicationsPage,
  AllianceDetailPage,
  AllianceChroniclePage,
  AllianceDiplomacyPage,
  AllianceEditPage,
  AllianceFoundPage,
  AllianceIndexPage,
  AllianceListPage,
  SettlerDiplomacyPage,
} from '../pages/alliances';
import { AllianceDiplomacyGraphPage } from '../pages/alliance-diplomacy-graph';
import {
  AllianceForumBoardPage,
  AllianceForumPage,
  AllianceForumTopicPage,
} from '../pages/alliance-forum';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const location = useLocation();
  // Besucher ohne Anmeldung sehen auf `/` die Landing-Page, sonst geht es zum Login.
  if (!accessToken && location.pathname === '/') return <LandingPage />;
  if (!accessToken) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function PublicOnlyRoute({ children }: { children: React.ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  if (accessToken) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user?.isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function MapEditorRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user?.isAdmin && !user?.permissions?.includes('MAP_EDITOR'))
    return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AnalyticsTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    initAnalytics();
    return schedulePageView(pathname);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <ToastProvider>
      <DatabaseNotices />
      <BrowserRouter>
        <AnalyticsTracker />
        <Routes>
          <Route path="/impressum" element={<ImprintPage />} />
          <Route path="/datenschutz" element={<PrivacyPage />} />
          <Route path="/hilfe" element={<HelpPage />} />
          <Route path="/news/:id" element={<NewsPage />} />
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route
            path="/lost-password"
            element={
              <PublicOnlyRoute>
                <LostPasswordPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/reset-password"
            element={
              <PublicOnlyRoute>
                <ResetPasswordPage />
              </PublicOnlyRoute>
            }
          />
          <Route path="/confirm-deletion" element={<ConfirmDeletionPage />} />
          <Route
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route path="/" element={<DashboardPage />} />
            <Route path="/colonies" element={<ColoniesPage />} />
            <Route path="/spacecraft" element={<SpacecraftPage />} />
            <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
            <Route path="/stations" element={<StationsPage />} />
            <Route path="/starmap" element={<StarmapPage />} />
            <Route path="/missions" element={<FrontGate><FrontMissionsPage /></FrontGate>} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/trade" element={<TradePage />} />
            <Route
              path="/admin/starmap"
              element={
                <MapEditorRoute>
                  <StarmapAdminFullmapPage />
                </MapEditorRoute>
              }
            />
            <Route
              path="/admin/live-map"
              element={
                <AdminRoute>
                  <AdminLiveMapPage />
                </AdminRoute>
              }
            />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminRoute><AdminPage /></AdminRoute>} />
              <Route path="users" element={<AdminRoute><AdminUsersPage /></AdminRoute>} />
              <Route path="multi-accounts" element={<AdminRoute><MultiPage /></AdminRoute>} />
              <Route path="awards" element={<AdminRoute><AdminAwardsPage /></AdminRoute>} />
              <Route path="factions" element={<AdminRoute><AdminFactionsPage /></AdminRoute>} />
              <Route path="research-tree" element={<AdminRoute><AdminResearchTreePage /></AdminRoute>} />
              <Route path="messages" element={<AdminRoute><AdminMassMessagePage /></AdminRoute>} />
              <Route path="news" element={<AdminRoute><AdminNewsPage /></AdminRoute>} />
              <Route path="wormholes" element={<MapEditorRoute><AdminWormholesPage /></MapEditorRoute>} />
              <Route path="ticks" element={<AdminRoute><AdminTicksPage /></AdminRoute>} />
              <Route path="scripts" element={<AdminRoute><AdminScriptsPage /></AdminRoute>} />
              <Route path="ships" element={<AdminRoute><AdminShipsPage /></AdminRoute>} />
              <Route path="game-data" element={<AdminRoute><AdminGameDataPage /></AdminRoute>} />
              <Route path="translations" element={<AdminRoute><AdminTranslationsPage /></AdminRoute>} />
              <Route path="rpg-ships" element={<AdminRoute><AdminRpgShipsPage /></AdminRoute>} />
              <Route path="trade-deals" element={<AdminRoute><AdminTradeDealsPage /></AdminRoute>} />
            </Route>
            <Route path="/research" element={<ResearchPage />} />
            <Route path="/research/tree" element={<ResearchTreePage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/holonet" element={<HolonetPage />} />
            <Route path="/holonet/new" element={<HolonetComposePage />} />
            <Route path="/holonet/plots" element={<RpgPlotListPage />} />
            <Route path="/holonet/plots/new" element={<RpgPlotCreatePage />} />
            <Route path="/holonet/plots/:id" element={<RpgPlotDetailPage />} />
            <Route path="/holonet/:id" element={<HolonetPage />} />
            <Route path="/database/systems/:id" element={<DatabaseSystemDetailPage />} />
            <Route path="/database/ship-classes/:key" element={<DatabaseHullDetailPage kind="SHIP" />} />
            <Route path="/database/planet-types/:key" element={<DatabasePlanetTypePage />} />
            <Route path="/database/system-types/:id" element={<DatabaseSystemTypePage />} />
            <Route path="/database/regions/:id" element={<DatabaseRegionPage />} />
            <Route path="/database/station-classes/:key" element={<DatabaseHullDetailPage kind="STATION" />} />
            <Route path="/database" element={<DatabasePage />} />
            <Route path="/players/:id" element={<PlayerProfilePage />} />
            <Route path="/alliances" element={<AllianceIndexPage />} />
            <Route path="/alliances/list" element={<AllianceListPage />} />
            <Route path="/alliances/new" element={<AllianceFoundPage />} />
            <Route
              path="/alliances/diplomacy-graph"
              element={<AllianceDiplomacyGraphPage />}
            />
            <Route
              path="/alliances/settlers/diplomacy"
              element={<SettlerDiplomacyPage />}
            />
            <Route
              path="/alliances/:id/diplomacy"
              element={<AllianceDiplomacyPage />}
            />
            <Route
              path="/alliances/:id/forum"
              element={<AllianceForumPage />}
            />
            <Route
              path="/alliances/:id/forum/boards/:boardId"
              element={<AllianceForumBoardPage />}
            />
            <Route
              path="/alliances/:id/forum/topics/:topicId"
              element={<AllianceForumTopicPage />}
            />
            <Route
              path="/alliances/:id/member-overview"
              element={<AllianceMemberOverviewPage />}
            />
            <Route
              path="/alliances/:id/chronicle"
              element={<AllianceChroniclePage />}
            />
            <Route path="/alliances/:id" element={<AllianceDetailPage />} />
            <Route
              path="/alliances/:id/applications"
              element={<AllianceApplicationsPage />}
            />
            <Route path="/alliances/:id/edit" element={<AllianceEditPage />} />
            <Route path="/claim-colony" element={<OnboardingPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/colony-scans" element={<ColonyScansPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}

export default App;
