import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FrontOverview, FrontReports } from './front-overview';
const get = vi.hoisted(() => vi.fn());
vi.mock('../services/api', () => ({ api: { get } }));
it('opens the matching mission and focuses the front on the map', async () => {
  get.mockResolvedValueOnce([
    {
      systemId: 226,
      name: 'Taris',
      cx: 26,
      cy: 27,
      layerId: 2,
      score: 61,
      status: 'REBEL',
      orders: [{ kind: 'SUPPLY', done: true }],
    },
  ]);
  render(
    <MemoryRouter>
      <FrontOverview />
    </MemoryRouter>,
  );
  expect((await screen.findByText(/Taris/)).getAttribute('href')).toBe(
    '/missions?system=226',
  );
  expect(screen.getByText(/Karte/).getAttribute('href')).toBe(
    '/starmap?layer=2&x=26&y=27&front=1',
  );
  expect(screen.getByText(/Versorgung · abgeschlossen/)).toBeTruthy();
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
