import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FrontAccess } from '../starmap/FrontAccess';
import { SensorOperationsPanel } from './SensorOperationsPanel';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
}));
vi.mock('../../services/api', () => ({ api: apiMocks }));

describe('SensorOperationsPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.post.mockReset();
    apiMocks.post.mockResolvedValue({});
    apiMocks.get.mockResolvedValue({ mode: 'DISABLED', available: true });
    apiMocks.patch.mockResolvedValue({});
  });

  it('keeps only the LSS mode choices, without the tachyon scan', async () => {
    apiMocks.get.mockResolvedValue({
      mode: 'DISABLED',
      available: true,
      tachyonAvailable: true,
    });
    render(
      <SensorOperationsPanel shipId={2} open onClose={vi.fn()} onUpdate={vi.fn()} />,
    );
    expect(await screen.findByText('Territorialansicht')).toBeTruthy();
    expect(screen.queryByText(/Gravitationswellen-Scan|Tachyon-Scan/)).toBeNull();
  });

  it.each([true, false])('offers the civil war view only once unlocked (%s)', async (unlocked) => {
    render(
      <FrontAccess.Provider value={unlocked}>
        <SensorOperationsPanel shipId={2} open onClose={vi.fn()} onUpdate={vi.fn()} />
      </FrontAccess.Provider>,
    );
    await screen.findByText('Territorialansicht');
    const choice = screen.queryByText('Bürgerkriegsansicht');
    expect(Boolean(choice)).toBe(unlocked);
    if (!choice) return;
    await waitFor(() => expect(choice.hasAttribute('disabled')).toBe(false));
    fireEvent.click(choice);
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/lss-mode', { mode: 'FRONT' }),
    );
  });

  it('renders only the STU-style filter choices in its modal', async () => {
    const onClose = vi.fn();
    const onUpdate = vi.fn();
    render(
      <SensorOperationsPanel
        shipId={2}
        open
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );
    expect(
      await screen.findByRole('dialog', { name: 'LSS Filter' }),
    ).toBeTruthy();
    expect(screen.getByText('Territorialansicht')).toBeTruthy();
    expect(screen.queryByText('Sternkarte')).toBeNull();
    fireEvent.click(screen.getByText('Kartographieansicht'));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/lss-mode', {
        mode: 'CARTOGRAPHY',
      }),
    );
    expect(onUpdate).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
