import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { FrontTourProvider } from './FrontTour';
import { TutorialPadd } from './TutorialPadd';
import { FrontOverview } from '../../pages/front-overview';
import { FrontMissionsPage } from '../../pages/front-missions';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api }));
vi.mock('../../hooks/use-socket', () => ({ useSocket: () => undefined }));
function Path() {
  const loc = useLocation();
  return <output>{loc.pathname + loc.search}</output>;
}
function show(known: boolean, path = '/missions') {
  api.post.mockClear();
  api.get.mockImplementation(async (path: string) =>
    path === '/tutorial/maindesk'
      ? {
          currentStepId: 'old',
          steps: [{ id: 'old', title: 'Bisheriger Schritt', text: 'Alt' }],
        }
      : known && !path.endsWith('/history')
        ? [
            {
              name: 'Taris',
              systemId: 226,
              cx: 26,
              cy: 27,
              layerId: 2,
              score: 0,
              status: 'CONTESTED',
              orders: [],
              missions: [{ kind: 'SCAN', points: 2, prestige: 4 }],
              used: 0,
              factionUsed: 0,
              faction: 1,
              supply: { commodityId: 5, name: 'Plasma', amount: 40 },
            },
          ]
        : [],
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <FrontTourProvider>
        <Path />
        <TutorialPadd view="maindesk" />
        <Routes>
          <Route path="/" element={<FrontOverview />} />
          <Route path="/spacecraft" element={<p>Schiffsliste</p>} />
          <Route path="/missions" element={<FrontMissionsPage />} />
        </Routes>
      </FrontTourProvider>
    </MemoryRouter>,
  );
}
const click = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const next = () => click('Weiter');
const highlighted = (key: string) =>
  waitFor(() =>
    expect(
      document.querySelector(`[data-tutorial="${key}"].tutorial-target`),
    ).toBeTruthy(),
  );
it('guides through four steps without taking actions', async () => {
  show(true);
  await click('Rundgang starten');
  await highlighted('front-overview');
  expect(screen.queryByText('Rundgang starten')).toBeNull();
  await next();
  expect(screen.getByText('/missions?system=226')).toBeTruthy();
  await highlighted('mission-list');
  expect(
    (
      screen.getByRole('button', {
        name: 'Aufklärung annehmen',
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  await next();
  expect(screen.getByText('Schiffsliste')).toBeTruthy();
  expect(screen.getByText(/such das Ziel mit den LSS/)).toBeTruthy();
  await next();
  await highlighted('mission-limit');
  expect(screen.getByText(/5 Punkte.*15.*03:00/)).toBeTruthy();
  await click('Fertig');
  expect(await screen.findByText('Bisheriger Schritt')).toBeTruthy();
  expect(api.post).not.toHaveBeenCalled();
});
it('does not offer the tour when no target remains', async () => {
  show(false);
  await screen.findByText(/Keine bekannten Frontziele/);
  expect(screen.queryByText('Rundgang starten')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});
it('allows skipping and repeating on a known target', async () => {
  show(true);
  await click('Rundgang starten');
  await click('Überspringen');
  fireEvent.click(await screen.findByText('Taris'));
  await click('Rundgang starten');
  expect(screen.getByText('Das Lagezentrum')).toBeTruthy();
  expect(api.post).not.toHaveBeenCalled();
});
it.each([true, false])(
  'has no tour launcher on the dashboard (known %s)',
  async (known) => {
    show(known, '/');
    await screen.findByText('Bisheriger Schritt');
    if (known) await screen.findByText('Lagezentrum · Galaktischer Bürgerkrieg');
    expect(api.get).toHaveBeenCalledWith('/front-missions/overview');
    expect(screen.queryByText('Rundgang starten')).toBeNull();
  },
);
