import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { FrontTourProvider } from './FrontTour';
import { TutorialPadd } from './TutorialPadd';
import { FrontOverview } from '../../pages/front-overview';
import { FrontMissionsPage } from '../../pages/front-missions';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api }));
function Path() {
  const loc = useLocation();
  return <output>{loc.pathname + loc.search}</output>;
}
function show(known: boolean, imperial = false, path = '/missions') {
  api.post.mockClear();
  api.get.mockImplementation(async (path: string) =>
    path === '/tutorial/maindesk'
      ? {
          currentStepId: 'old',
          steps: [{ id: 'old', title: 'Bisheriger Schritt', text: 'Alt' }],
        }
      : known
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
              ships: [],
              used: 0,
              factionUsed: 0,
              faction: imperial ? 2 : 1,
              supplyName: 'Doonium',
              supplyAmount: 10,
            },
          ]
        : [],
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <FrontTourProvider imperial={imperial}>
        <Path />
        <TutorialPadd view="maindesk" />
        <Routes>
          <Route path="/" element={<FrontOverview />} />
          <Route
            path="/starmap"
            element={
              <>
                <span data-tutorial="front-toggle">Front</span>
                <span data-tutorial="front-control">Wert</span>
              </>
            }
          />
          <Route path="/missions" element={<FrontMissionsPage />} />
        </Routes>
      </FrontTourProvider>
    </MemoryRouter>,
  );
}
const click = async (name: string) =>
  fireEvent.click(await screen.findByRole('button', { name }));
const next = () => click('Weiter');
it.each([false, true])(
  'guides known targets without taking actions (imperial %s)',
  async (imperial) => {
    show(true, imperial);
    await click('Front-Rundgang starten');
    await screen.findByText('Lagezentrum · Kriegsfront');
    expect(screen.queryByText('Front-Rundgang starten')).toBeNull();
    expect(
      screen
        .getByText('Lagezentrum · Kriegsfront')
        .closest('section')
        ?.classList.contains('tutorial-target'),
    ).toBe(true);
    await next();
    expect(
      screen.getByText(/Astrometrie-Labor.*System kartographieren/),
    ).toBeTruthy();
    await next();
    expect(
      screen.getByText(/Messpunkte.*Kartographierung finalisieren.*drei Ticks/),
    ).toBeTruthy();
    await next();
    expect(screen.getByText('/starmap?layer=2&x=26&y=27&front=1')).toBeTruthy();
    expect(
      screen.getByText('Front').classList.contains('tutorial-target'),
    ).toBe(true);
    await next();
    expect(
      screen.getByText(imperial ? /−59 auf −61/ : /\+59 auf \+61/),
    ).toBeTruthy();
    await next();
    expect(screen.getByText('/missions?system=226')).toBeTruthy();
    expect(screen.getByText(/intakte Langstreckensensoren/)).toBeTruthy();
    await waitFor(() =>
      expect(
        document.querySelector(
          '[data-tutorial="mission-scan"].tutorial-target',
        ),
      ).toBeTruthy(),
    );
    expect(
      (screen.getByText('Aufklärung annehmen') as HTMLButtonElement).disabled,
    ).toBe(true);
    await next();
    expect(screen.getByText(/Lade 10 Doonium/)).toBeTruthy();
    await next();
    expect(screen.getByText(/Quittung/)).toBeTruthy();
    await next();
    expect(screen.getByText(/5 Punkte.*15.*03:00/)).toBeTruthy();
    await click('Fertig');
    expect(await screen.findByText('Bisheriger Schritt')).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();
  },
);
it('stays anonymous, skips and restarts without changing saved steps', async () => {
  show(false);
  await click('Front-Rundgang starten');
  await click('Überspringen');
  await click('Front-Rundgang starten');
  expect(screen.getByText(/Langstreckenscan allein reicht nicht/)).toBeTruthy();
  for (let i = 0; i < 8; i++) {
    await next();
    expect(screen.getByText('/missions')).toBeTruthy();
    expect(
      document.querySelector('a[href*="system="],a[href*="layer="]'),
    ).toBeNull();
    expect(screen.queryByText(/Taris|226|26 \| 27/)).toBeNull();
  }
  await click('Fertig');
  expect(api.post).not.toHaveBeenCalled();
});

it.each([true, false])(
  'has no tour launcher on the dashboard (known %s)',
  async (known) => {
    show(known, false, '/');
    await screen.findByText('Bisheriger Schritt');
    if (known) await screen.findByText('Lagezentrum · Kriegsfront');
    expect(api.get).toHaveBeenCalledWith('/front-missions/overview');
    expect(screen.queryByText('Front-Rundgang starten')).toBeNull();
  },
);
