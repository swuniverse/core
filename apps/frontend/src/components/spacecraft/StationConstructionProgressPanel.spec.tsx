import { render, screen } from '@testing-library/react';
import { StationConstructionProgressPanel } from './StationConstructionProgressPanel';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

describe('StationConstructionProgressPanel', () => {
  it('shows remaining ticks and docked against needed Workbees like STU', async () => {
    apiMocks.get.mockResolvedValue({
      remainingTicks: 12,
      workbees: { docked: 3, required: 20, sufficient: false },
    });

    render(<StationConstructionProgressPanel stationId={100} />);

    expect(await screen.findByText('Baufortschritt')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/100/construction/progress', { cache: 'no-store' });
    expect(screen.getByText('Verbleibende Ticks:').nextElementSibling?.textContent).toBe('12');
    const workbees = screen.getByText('3/20');
    expect(workbees.className).toContain('text-red-300');
  });
});
