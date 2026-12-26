import { act, fireEvent, render, screen } from '@testing-library/react';
import type { FrontMissionUpdate } from '@swuniverse/shared';
import { FrontMissionPopup } from './FrontMissionPopup';
const socket = vi.hoisted(() => ({ emit: (_: unknown) => undefined as void }));
vi.mock('../../hooks/use-socket', () => ({
  useSocket: (_event: string, handler: (payload: unknown) => void) => {
    socket.emit = handler;
  },
}));

it('takes no space until a mission is fulfilled, then reports it in a popup', () => {
  const { container } = render(<FrontMissionPopup />);
  expect(container.textContent).toBe('');
  act(() =>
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
  fireEvent.click(screen.getByText('Schließen'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('says why a scan did not count and stays quiet about part deliveries', () => {
  render(<FrontMissionPopup />);
  act(() => socket.emit({ result: null, error: null }));
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() =>
    socket.emit({ result: null, error: 'Tageslimit deiner Fraktion erreicht' }),
  );
  expect(screen.getByRole('dialog').textContent).toContain('Tageslimit');
});
