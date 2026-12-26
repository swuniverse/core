import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FrontMissionsPage } from './front-missions';
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api }));
vi.mock('../hooks/use-socket', () => ({ useSocket: () => undefined }));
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
  orders: [] as object[],
  missions: [
    { kind: 'SCAN', points: 2, prestige: 4 },
    { kind: 'IDENTIFY', points: 2, prestige: 4 },
    { kind: 'SUPPLY', points: 3, prestige: 6 },
  ],
  supply: { commodityId: 5, name: 'Plasma', amount: 40 },
};
const order = {
  id: 'a',
  kind: 'SUPPLY',
  before: null,
  after: null,
  prestige: null,
  progress: 4,
  supply: { commodityId: 6, name: 'Phrik', amount: 25 },
  x: 6,
  y: 7,
  targetName: 'Vigilance',
  lost: false,
};
let board: object[] = [];
let log: object[] = [];
function show(path = '/missions') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <FrontMissionsPage />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  board = [t];
  log = [];
  api.get.mockImplementation(async (path: string) =>
    path.endsWith('/history') ? log : board,
  );
});
it('accepts once, then names the target and leads to the ship list only', async () => {
  show();
  const button = await screen.findByRole('button', {
    name: 'Versorgung Schiff annehmen',
  });
  expect(screen.getByText(/^40 Plasma an einen Kreuzer/)).toBeTruthy();
  board = [{ ...t, orders: [order] }];
  fireEvent.click(button);
  fireEvent.click(button);
  expect(
    await screen.findByText(/Kreuzer Vigilance bei 6 \| 7 · 4 \/ 25 geliefert/),
  ).toBeTruthy();
  // An accepted mission keeps its own good.
  expect(screen.getByText(/^25 Phrik an einen Kreuzer/)).toBeTruthy();
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/front-missions/accept/226/SUPPLY', {});
  expect(
    screen.getByText('Zur Schiffsübersicht →').getAttribute('href'),
  ).toBe('/spacecraft');
  fireEvent.click(
    screen.getByRole('button', { name: 'Versorgung Schiff abbrechen' }),
  );
  await waitFor(() =>
    expect(api.post).toHaveBeenCalledWith('/front-missions/a/cancel', {}),
  );
});
it('documents completed missions with score and Ansehen', async () => {
  board = [{ ...t, orders: [{ ...order, before: -58, after: -61 }] }];
  log = [
    {
      id: 'a',
      at: '2026-12-26T10:00:00Z',
      systemName: 'Taris',
      kind: 'SUPPLY',
      targetName: 'Vigilance',
      before: -58,
      after: -61,
      prestige: 16,
    },
  ];
  show();
  expect(await screen.findByText('✓ Erledigt')).toBeTruthy();
  expect(screen.getByText(/-58 → -61 · \+16 Ansehen/)).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: /Versorgung Schiff/ }),
  ).toBeNull();
});
it('counts accepted missions of all systems towards the daily limit', async () => {
  board = [t, { ...t, name: 'Corellia', systemId: 197, orders: [order] }];
  show('/missions?system=226');
  expect(await screen.findByText('Tageslimit reicht nicht')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Aufklärung annehmen' }),
  ).toBeTruthy();
});
it('shows a lost target without any action', async () => {
  board = [{ ...t, orders: [{ ...order, lost: true }] }];
  show();
  expect(await screen.findByText(/Das Ziel ist verloren/)).toBeTruthy();
  expect(
    screen.queryByRole('button', { name: /Versorgung Schiff/ }),
  ).toBeNull();
});
it('keeps the refusal of the server visible', async () => {
  api.post.mockRejectedValue(new Error('Im System ist kein Platz'));
  show();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Aufklärung annehmen' }),
  );
  expect((await screen.findByRole('status')).textContent).toContain(
    'kein Platz',
  );
});
it('shows no unknown target and no actions for an inaccessible link', async () => {
  show('/missions?system=999');
  expect(
    await screen.findByText('Dieses Ziel ist nicht verfügbar.'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: /annehmen/ })).toBeNull();
});
