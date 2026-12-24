import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FrontMissionsPage } from './front-missions';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api }));
const t = {
  name: 'Taris',
  systemId: 226,
  cx: 26,
  cy: 27,
  layerId: 2,
  used: 0,
  factionUsed: 0,
  faction: 2,
  score: -58,
  orders: [],
  ships: [{ id: 7, name: 'Aurora', sensors: true, supplyStock: 10 }],
  supplyAmount: 10,
  supplyName: 'Doonium',
};
function show(path = '/missions') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <FrontMissionsPage />
    </MemoryRouter>,
  );
}
beforeEach(() => vi.resetAllMocks());
it('delivers once and keeps the selected receipt after completion', async () => {
  const order = { id: 'a', kind: 'SUPPLY', before: null, after: null };
  const other = { ...t, name: 'Corellia', systemId: 197 };
  api.get
    .mockResolvedValueOnce([other, { ...t, orders: [order] }])
    .mockResolvedValue([
      other,
      {
        ...t,
        score: -61,
        used: 3,
        orders: [{ ...order, before: -58, after: -61 }],
      },
    ]);
  show();
  const button = await screen.findByText('10 Doonium abgeben');
  fireEvent.click(button);
  fireEvent.click(button);
  expect(await screen.findByText(/Kontrolle -58 → -61/)).toBeTruthy();
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/front-missions/a/complete/7', {});
});
it('prevents a scan without sensors and allows cancellation', async () => {
  api.get
    .mockResolvedValueOnce([
      {
        ...t,
        orders: [{ id: 'a', kind: 'SCAN', after: null }],
        ships: [{ ...t.ships[0], sensors: false }],
      },
    ])
    .mockResolvedValue([t]);
  show();
  expect(
    ((await screen.findByText('Jetzt scannen')) as HTMLButtonElement).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText('Einsatz abbrechen'));
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/front-missions/a/cancel', {}),
  );
  expect(await screen.findByText('Aufklärung annehmen')).toBeTruthy();
});
it('shows no unknown target and no actions for an inaccessible link', async () => {
  api.get.mockResolvedValue([t]);
  show('/missions?system=999');
  expect(
    await screen.findByText('Dieses Ziel ist nicht verfügbar.'),
  ).toBeTruthy();
  expect(screen.queryByText('Versorgung annehmen')).toBeNull();
});
it('honours the personal daily budget for both actions', async () => {
  api.get.mockResolvedValue([{ ...t, used: 5 }]);
  show();
  for (const name of ['Versorgung annehmen', 'Aufklärung annehmen'])
    expect(
      ((await screen.findByText(name)) as HTMLButtonElement).disabled,
    ).toBe(true);
});
