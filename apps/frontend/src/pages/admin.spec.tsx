import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store';
import { AdminPage } from './admin';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const weather = [
  { layerId: 1, name: 'Tullamore Trench', width: 10, height: 8, stormFields: [{ cx: 2, cy: 3 }, { cx: 3, cy: 3 }] },
  { layerId: 2, name: 'Ruhig', width: 5, height: 5, stormFields: [] },
];

describe('AdminPage', () => {
  beforeEach(() => {
    apiMocks.get.mockImplementation(async (url: string) =>
      url === '/starmap/admin/weather' ? weather : { status: 'ONLINE', message: '' },
    );
  });

  it('shows the game status and the admin tools grouped like the navigation', async () => {
    useAuthStore.setState({ user: { isAdmin: true } as never });
    render(<MemoryRouter><AdminPage /></MemoryRouter>);

    expect(await screen.findByText('/ Admin')).toBeTruthy();
    expect(document.title).toBe('Admin · Star Wars Universe');
    expect(screen.getByText('Spielstatus')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Skripte' })).getByRole('link', { name: /Ship Spawn/ }).getAttribute('href')).toBe('/admin/ships');
    expect(screen.getByRole('region', { name: 'Nachrichten' })).toBeTruthy();
    // The main tick is started on /admin/ticks only.
    expect(screen.queryByRole('button', { name: 'Tick auslösen' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Karte' })).getByRole('link', { name: /Livekarte/ }).getAttribute('href')).toBe('/admin/live-map');
  });

  it('shows a small ion storm map per layer as weather report', async () => {
    useAuthStore.setState({ user: { isAdmin: true } as never });
    render(<MemoryRouter><AdminPage /></MemoryRouter>);

    const report = screen.getByRole('region', { name: 'Wetterbericht' });
    const stormy = await within(report).findByRole('img', { name: 'Ionenstürme auf Tullamore Trench: 2 Felder' });
    expect(stormy.getAttribute('viewBox')).toBe('0 0 10 8');
    expect(stormy.querySelectorAll('rect')).toHaveLength(2);
    expect(within(report).getByText('2 Sturmfelder')).toBeTruthy();
    expect(within(report).getByText('Keine Ionenstürme')).toBeTruthy();
  });
});
