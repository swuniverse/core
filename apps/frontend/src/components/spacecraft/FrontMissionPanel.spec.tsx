import { act, fireEvent, render, screen } from '@testing-library/react';
import type { FrontMissionUpdate } from '@swuniverse/shared';
import { FrontMissionPanel } from './FrontMissionPanel';
const api = vi.hoisted(() => ({ get: vi.fn() }));
const socket = vi.hoisted(() => ({ emit: (_: unknown) => undefined as void }));
vi.mock('../../services/api', () => ({ api }));
vi.mock('../../hooks/use-socket', () => ({
  useSocket: (_event: string, handler: (payload: unknown) => void) => {
    socket.emit = handler;
  },
}));
const order = {
  id: 'a',
  kind: 'SUPPLY',
  after: null,
  progress: 4,
  supply: { commodityId: 5, name: 'Plasma', amount: 40 },
  x: 6,
  y: 7,
  targetName: 'Vigilance',
  lost: false,
};
const target = {
  systemId: 226,
  name: 'Taris',
  cx: 26,
  cy: 27,
  used: 2,
  missions: [{ kind: 'SUPPLY', points: 3, prestige: 6 }],
  orders: [order] as object[],
};
let board: object[];
beforeEach(() => {
  board = [target];
  api.get.mockImplementation(async (path: string) =>
    path === '/front-missions' ? board : [{ commodityId: 9, amount: 99 }, { commodityId: 5, amount: 36 }],
  );
});
const location = { scope: 'SYSTEM', systemId: 226, x: 1, y: 1 } as never;
const show = () =>
  render(<FrontMissionPanel shipId={7} location={location} refreshKey={0} />);
const current = () => document.querySelector('[aria-current=step]')?.textContent;

it('points to the next step of a real delivery', async () => {
  const { rerender } = show();
  await screen.findByText('✓ 36 Plasma laden');
  expect(current()).toBe('→ Kreuzer Vigilance bei 6 | 7 anfliegen');
  rerender(
    <FrontMissionPanel
      shipId={7}
      location={{ scope: 'SYSTEM', systemId: 226, x: 6, y: 7 } as never}
      refreshKey={1}
    />,
  );
  expect(current()).toBe('→ Plasma übergeben · 4 / 40');
  await act(async () => undefined);
});
it('reports success in a popup and drops the finished mission', async () => {
  show();
  await screen.findByText('Aufträge · Kriegsfront');
  board = [{ ...target, orders: [{ ...order, after: -61 }] }];
  await act(async () =>
    socket.emit({
      error: null,
      result: {
        kind: 'SUPPLY',
        systemName: 'Taris',
        targetName: 'Vigilance',
        faction: 2,
        before: -58,
        after: -61,
        prestige: 16,
        takeoverBonus: 10,
      },
    } as FrontMissionUpdate),
  );
  expect(screen.getByRole('dialog').textContent).toMatch(
    /3 Punkte für das Imperium · \+16 Ansehen.*10 Ansehen als Bonus/,
  );
  expect(screen.queryByText('Aufträge · Kriegsfront')).toBeNull();
  fireEvent.click(screen.getByText('Schließen'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('says why a scan did not count and stays quiet about part deliveries', async () => {
  show();
  await screen.findByText('Aufträge · Kriegsfront');
  await act(async () => socket.emit({ result: null, error: null }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () =>
    socket.emit({ result: null, error: 'Tageslimit deiner Fraktion erreicht' }),
  );
  expect(screen.getByRole('dialog').textContent).toContain('Tageslimit');
});
it('takes no space without accepted missions', async () => {
  board = [{ ...target, orders: [] }];
  const { container } = show();
  await act(async () => undefined);
  expect(container.textContent).toBe('');
});
