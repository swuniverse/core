import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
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
import { AdminPage } from '../pages/admin';
import { AdminTicksPage } from '../pages/admin-ticks';
import { AdminMassMessagePage } from '../pages/admin-mass-message';
import { AdminScriptsPage } from '../pages/admin-scripts';
import { AdminRpgShipsPage } from '../pages/admin-rpg-ships';
import { AdminShipsPage } from '../pages/admin-ships';
import { AdminUsersPage } from '../pages/admin-users';
import { AdminFactionsPage } from '../pages/admin-factions';
import { AdminAwardsPage } from '../pages/admin-awards';
import { AdminTradeDealsPage } from '../pages/admin-trade-deals';
import { AdminWormholesPage } from '../pages/admin-wormholes';
import { NotesPage } from '../pages/notes';
import { ColonyScansPage } from '../pages/colony-scans';
import { ImprintPage } from '../pages/imprint';
import { PrivacyPage } from '../pages/privacy';
import { HelpPage } from '../pages/help';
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

export function App() {
  return (
    <ToastProvider>
      <DatabaseNotices />
      <BrowserRouter>
        <Routes>
          <Route path="/impressum" element={<ImprintPage />} />
          <Route path="/datenschutz" element={<PrivacyPage />} />
          <Route path="/hilfe" element={<HelpPage />} />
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
            <Route path="/events" element={<EventsPage />} />
            <Route path="/trade" element={<TradePage />} />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/messages"
              element={
                <AdminRoute>
                  <AdminMassMessagePage />
                </AdminRoute>
              }
            />
            <Route path="/admin/scripts" element={<AdminRoute><AdminScriptsPage /></AdminRoute>} />
            <Route
              path="/admin/ticks"
              element={
                <AdminRoute>
                  <AdminTicksPage />
                </AdminRoute>
              }
            />
            <Route path="/admin/rpg-ships" element={<AdminRoute><AdminRpgShipsPage /></AdminRoute>} />
            <Route
              path="/admin/ships"
              element={
                <AdminRoute>
                  <AdminShipsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/starmap"
              element={
                <MapEditorRoute>
                  <StarmapAdminFullmapPage />
                </MapEditorRoute>
              }
            />
            <Route
              path="/admin/wormholes"
              element={
                <MapEditorRoute>
                  <AdminWormholesPage />
                </MapEditorRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <AdminRoute>
                  <AdminUsersPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/factions"
              element={
                <AdminRoute>
                  <AdminFactionsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/awards"
              element={
                <AdminRoute>
                  <AdminAwardsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/trade-deals"
              element={
                <AdminRoute>
                  <AdminTradeDealsPage />
                </AdminRoute>
              }
            />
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
