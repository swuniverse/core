import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StationExpansionPanel } from './StationExpansionPanel';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

describe('StationExpansionPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
  });

  it('shows station costs and starts a ready expansion', async () => {
    apiMocks.get.mockResolvedValue([
      {
        classKey: 'REBEL_DEPOT_SMALL',
        name: 'Versorgungsdepot',
        role: 'DEPOT_SMALL',
        buildTimeTicks: 30,
        workbees: { docked: 15, required: 15, sufficient: true },
        location: { rule: 'INSIDE_SYSTEM', allowed: true },
        limit: { maximum: null, current: 0, reached: false },
        modules: [
          {
            commodityId: 10101,
            name: 'Stationsmodul L1',
            level: 1,
            stored: 4,
            required: 4,
            sufficient: true,
          },
        ],
        specialModules: [],
        canStart: true,
      },
    ]);
    apiMocks.post.mockResolvedValue({});
    const onExpanded = vi.fn();

    render(<StationExpansionPanel stationId={100} onExpanded={onExpanded} />);

    expect(await screen.findByText('Versorgungsdepot')).toBeTruthy();
    expect(screen.getByText('Stationsmodul L1')).toBeTruthy();
    expect(screen.getByText((_, element) => element?.tagName === 'LI' && element.textContent === 'Stationsmodul L1: 4 / 4')).toBeTruthy();
    expect(screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === '15 / 15 Arbeitsdroiden')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Station ausbauen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/spacecraft/100/construction/expand',
        { classKey: 'REBEL_DEPOT_SMALL', specialModuleCommodityIds: [] },
      ),
    );
    expect(onExpanded).toHaveBeenCalled();
    expect(screen.queryByText('Auswahl der Spezialmodule')).toBeNull();
  });

  it('builds the chosen special modules and offers only stored ones', async () => {
    apiMocks.get.mockResolvedValue([
      {
        classKey: 'REBEL_OUTPOST',
        name: 'Außenposten',
        role: 'OUTPOST',
        buildTimeTicks: 40,
        workbees: { docked: 30, required: 30, sufficient: true },
        location: { rule: 'OUTSIDE_SYSTEM', allowed: true },
        limit: { maximum: null, current: 0, reached: false },
        modules: [],
        specialModules: [
          { commodityId: 19003, name: 'Gravitationswellenscanner', stored: 0 },
          { commodityId: 19010, name: 'Shuttlerampe', stored: 2 },
        ],
        canStart: true,
      },
    ]);
    apiMocks.post.mockResolvedValue({});

    render(<StationExpansionPanel stationId={100} onExpanded={vi.fn()} />);

    expect(await screen.findByText('Auswahl der Spezialmodule')).toBeTruthy();
    expect((screen.getByLabelText('Gravitationswellenscanner (0 geladen)') as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Shuttlerampe (2 geladen)'));
    fireEvent.click(screen.getByRole('button', { name: 'Station ausbauen' }));

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/100/construction/expand', {
        classKey: 'REBEL_OUTPOST',
        specialModuleCommodityIds: [19010],
      }),
    );
  });
});
