import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TrackerPanel } from './TrackerPanel';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const tracked = {
  targetId: 7,
  canAttack: true,
  targetName: 'Vagrant Hope',
  ticksRemaining: 42,
  hull: 80,
  hullMax: 100,
  shields: 10,
  shieldsMax: 40,
  energy: 5,
  energyMax: 20,
  shipClassId: 9,
  shipClassKey: null,
  location: { scope: 'GALAXY' as const, x: 12, y: 9, fieldId: 33 },
};

describe('TrackerPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the marked target with status bars and attacks it', async () => {
    apiMocks.get.mockResolvedValue(tracked);
    const member = (id: number) => ({ id, name: `S${id}`, destroyed: false });
    const fleetFight = {
      parties: { attacker: [member(2), member(4)], defender: [member(7)] },
      rounds: [],
      outcome: { winner: 'draw', destroyedShipIds: [] },
    };
    apiMocks.post.mockResolvedValue(fleetFight);
    const onActionResult = vi.fn();
    const onUpdate = vi.fn();

    render(
      <TrackerPanel
        shipId={2}
        system={{ active: true, cooldown: 0, integrity: 100 }}
        onUpdate={onUpdate}
        onActionResult={onActionResult}
      />,
    );

    expect(await screen.findByText('Markiert: Vagrant Hope · 42 Ticks')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/tracker');
    expect(screen.getByText('12|9')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Vagrant Hope' })).toBeTruthy();
    expect(screen.getByRole('meter', { name: 'Hülle' }).getAttribute('aria-valuenow')).toBe('80');
    expect(screen.getByRole('meter', { name: 'Schilde' }).getAttribute('aria-valuemax')).toBe('40');
    expect(screen.getByRole('meter', { name: 'Energie' }).getAttribute('aria-valuenow')).toBe('5');

    fireEvent.click(screen.getByRole('button', { name: 'Getarntes Ziel angreifen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/combat/attack-tracked', {
        attackerId: 2,
        targetId: 7,
      }),
    );
    // Same presentation as a normal attack (NearbySensorPanel).
    await waitFor(() =>
      expect(onActionResult).toHaveBeenCalledWith(['Angriff durchgeführt'], fleetFight),
    );
  });

  it('deactivates the tracker', async () => {
    apiMocks.get.mockResolvedValue(tracked);
    apiMocks.delete.mockResolvedValue(undefined);
    const onUpdate = vi.fn();
    render(
      <TrackerPanel
        shipId={2}
        system={{ active: true, cooldown: 0, integrity: 100 }}
        onUpdate={onUpdate}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'deaktivieren' }));
    await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/spacecraft/2/tracker'));
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(screen.queryByText(/Vagrant Hope/)).toBeNull();
  });

  it('shows the cooldown without a marked target and nothing otherwise like STU', async () => {
    apiMocks.get.mockResolvedValue(null);
    const { container, rerender } = render(
      <TrackerPanel
        shipId={2}
        system={{ active: false, cooldown: 1, integrity: 100 }}
        onUpdate={vi.fn()}
      />,
    );
    expect(await screen.findByText('Gesperrt noch 1 Ticks')).toBeTruthy();
    rerender(
      <TrackerPanel
        shipId={2}
        system={{ active: false, cooldown: 0, integrity: 100 }}
        onUpdate={vi.fn()}
      />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('hides the attack unless the target is cloaked in the same sector like STU', async () => {
    apiMocks.get.mockResolvedValue({ ...tracked, canAttack: false });
    render(<TrackerPanel shipId={2} system={{ active: true, cooldown: 0, integrity: 100 }} onUpdate={vi.fn()} />);
    await screen.findByText('Markiert: Vagrant Hope · 42 Ticks');
    expect(screen.queryByRole('button', { name: 'Getarntes Ziel angreifen' })).toBeNull();
  });
});
