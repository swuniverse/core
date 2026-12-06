import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store';
import { AdminPage } from './admin';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

describe('AdminPage', () => {
  it('shows the game status and the admin tools grouped like the navigation', async () => {
    useAuthStore.setState({ user: { isAdmin: true } as never });
    apiMocks.get.mockResolvedValue({ status: 'ONLINE', message: '' });
    render(<MemoryRouter><AdminPage /></MemoryRouter>);

    expect(await screen.findByText('/ Admin')).toBeTruthy();
    expect(document.title).toBe('Admin · Star Wars Universe');
    expect(screen.getByText('Spielstatus')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Skripte' })).getByRole('link', { name: /Ship Spawn/ }).getAttribute('href')).toBe('/admin/ships');
    expect(screen.getByRole('region', { name: 'Nachrichten' })).toBeTruthy();
    // The main tick is started on /admin/ticks only.
    expect(screen.queryByRole('button', { name: 'Tick auslösen' })).toBeNull();
  });
});
