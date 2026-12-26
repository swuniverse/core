import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FrontOverview, FrontReports } from './front-overview';
const get = vi.hoisted(() => vi.fn());
vi.mock('../services/api', () => ({ api: { get } }));
it('opens the matching mission and counts the day at a glance', async () => {
  get.mockResolvedValueOnce([
    {
      systemId: 226,
      name: 'Taris',
      cx: 26,
      cy: 27,
      layerId: 2,
      score: 59,
      status: 'REBEL_INFLUENCE',
      orders: [
        { kind: 'SUPPLY', done: true },
        { kind: 'SCAN', done: false },
      ],
    },
  ]);
  render(
    <MemoryRouter>
      <FrontOverview />
    </MemoryRouter>,
  );
  expect(
    (await screen.findByText('Taris')).closest('a')?.getAttribute('href'),
  ).toBe('/missions?system=226');
  expect(screen.getByText('Alle Einsätze →').getAttribute('href')).toBe(
    '/missions',
  );
  for (const text of [
    'Kurz vor der Übernahme',
    '◐ 1 angenommen',
    '○ 1 offen',
    '✓ 1 erledigt',
  ])
    expect(screen.getByText(text)).toBeTruthy();
});
it('renders a public bulletin without place or player names', async () => {
  get.mockResolvedValueOnce([
    {
      at: '2026-12-24T11:00:00Z',
      status: 'EMPIRE',
      name: 'Taris',
      player: 'Alice',
    },
  ]);
  render(<FrontReports />);
  expect(await screen.findByText(/Imperium übernimmt/)).toBeTruthy();
  expect(screen.queryByText(/Taris|Alice/)).toBeNull();
});
