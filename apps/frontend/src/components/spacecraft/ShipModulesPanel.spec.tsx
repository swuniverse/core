import { fireEvent, render, screen, within } from '@testing-library/react';
import { ShipModulesPanel } from './ShipModulesPanel';
import { ApiError } from '../../services/api';
import type * as ApiModule from '../../services/api';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

describe('ShipModulesPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.get.mockResolvedValue([]);
  });

  it('renders installed modules read-only and opens details', async () => {
    apiMocks.get.mockResolvedValue([
      {
        id: 7,
        moduleType: 'Fusionsreaktor',
        category: 'REACTOR',
        slotId: 'core',
        level: 2,
        integrity: 93,
        cooldown: 0,
        isActive: true,
        effects: [{ label: 'Output', value: '+4' }],
      },
    ]);
    render(<ShipModulesPanel shipId={2} />);
    const moduleButton = await screen.findByRole('button', {
      name: /Fusionsreaktor, Klasse 2, 93% Integrität, aktiv/i,
    });
    expect(
      screen.queryByRole('button', { name: /installieren|entfernen|upgrade/i }),
    ).toBeNull();
    expect(moduleButton.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/buttons/modul_screen_1.png',
    );
    expect(moduleButton.className).toContain('border-emerald-400');
    fireEvent.click(moduleButton);
    expect(screen.getByRole('dialog', { name: 'Moduldetails' })).toBeTruthy();
    expect(screen.getByText('Output: +4')).toBeTruthy();
  });

  it('shows compact commodity art without adding a status frame', async () => {
    const laser = {
      moduleType: 'Turbolaser',
      category: 'WEAPONS',
      cooldown: 0,
    };
    apiMocks.get.mockResolvedValue([
      {
        ...laser,
        id: 1,
        commodityId: 10732,
        level: 2,
        integrity: 100,
        isActive: true,
      },
      {
        ...laser,
        id: 2,
        commodityId: 10733,
        level: 3,
        integrity: 20,
        isActive: false,
      },
    ]);
    render(<ShipModulesPanel shipId={2} compact />);
    const group = screen.getByRole('region', { name: 'Verbaute Module' });
    const working = await within(group).findByRole('button', {
      name: 'Turbolaser, Klasse 2, 100% Integrität, aktiv',
    });
    const damaged = within(group).getByRole('button', {
      name: 'Turbolaser, Klasse 3, 20% Integrität, inaktiv',
    });
    expect(working.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/commodities/10732.png',
    );
    expect(damaged.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/commodities/10733.png',
    );
    expect(working.className).toBe(damaged.className);
    expect(working.className).not.toMatch(/\b(?:rounded|border|ring|bg)-?\b/);
    expect(working.textContent).toBe('');
    expect(damaged.textContent).toBe('');

    fireEvent.click(damaged);
    expect(screen.getByRole('dialog', { name: 'Moduldetails' })).toBeTruthy();
    expect(screen.getByText('Integrität: 20%')).toBeTruthy();
    expect(screen.getByText('Inaktiv')).toBeTruthy();
  });

  it('labels compact generic icons with the corresponding class color', async () => {
    apiMocks.get.mockResolvedValue([
      {
        id: 1,
        moduleType: 'Fusionsreaktor',
        category: 'REACTOR',
        commodityId: null,
        level: 2,
        integrity: 50,
        cooldown: 0,
        isActive: true,
      },
    ]);
    render(<ShipModulesPanel shipId={2} compact />);
    const marker = await screen.findByText('2');
    expect(marker.className).toContain('text-[#fffc00]');
    const moduleButton = screen.getByRole('button', {
      name: /Fusionsreaktor, Klasse 2/,
    });
    expect(moduleButton.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/buttons/modul_screen_1.png',
    );
  });

  it('distinguishes empty modules from a load error', async () => {
    apiMocks.get.mockResolvedValue([]);
    const { unmount } = render(<ShipModulesPanel shipId={2} />);
    expect(await screen.findByText('Keine Module verbaut.')).toBeTruthy();
    unmount();

    apiMocks.get.mockRejectedValueOnce(new ApiError(503, 'Module offline'));
    render(<ShipModulesPanel shipId={3} />);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Module offline',
    );
  });
});
