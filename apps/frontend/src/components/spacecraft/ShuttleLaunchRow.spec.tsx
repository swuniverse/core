import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ShuttleManagementDto } from '@swuniverse/shared';
import { ShuttleLaunchRow } from './ShuttleLaunchRow';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const base: ShuttleManagementDto = {
  isShuttle: false,
  capacity: 2,
  storedCount: 0,
  blockReason: null,
  stored: [],
  nearby: [],
  colonies: [],
};

describe('ShuttleLaunchRow', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows nothing without stored shuttles like STU', async () => {
    apiMocks.get.mockResolvedValue({ ...base, nearby: [{ id: 3, name: 'Lambda', blockReason: null }] });
    const { container } = render(<ShuttleLaunchRow shipId={1} refreshKey="a" onUpdate={vi.fn()} />);

    await waitFor(() => expect(apiMocks.get).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('starts the selected stored shuttle and shows the loaded slots', async () => {
    apiMocks.get.mockResolvedValue({
      ...base,
      storedCount: 1,
      stored: [
        { commodityId: 7, landedKey: 'k1', name: 'Falke', amount: 1, energyCost: 2, crewRequired: 1, blockReason: null },
        { commodityId: 7, name: 'Lambda', amount: 3, energyCost: 2, crewRequired: 1, blockReason: null },
      ],
    });
    apiMocks.post.mockResolvedValue({});
    const onUpdate = vi.fn();
    render(<ShuttleLaunchRow shipId={1} refreshKey="a" onUpdate={onUpdate} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Shuttle starten' }));

    expect(screen.getByText('1 / 2 geladen')).toBeTruthy();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Falke', 'Lambda (3)']);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/1/shuttles/launch', { commodityId: 7, landedKey: 'k1' }),
    );
    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
  });
});
