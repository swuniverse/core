import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { BottomNav } from './bottom-nav';
import { Sidebar } from './sidebar';

let user: { isAdmin?: boolean; username?: string; hasStationsNavigation?: boolean; permissions?: string[] } | null = null;

vi.mock('../../stores/auth.store', () => ({
  useAuthStore: (selector: (state: object) => unknown) =>
    selector({ user, accessToken: null, setUser: vi.fn(), logout: vi.fn() }),
}));
vi.mock('../../hooks/use-status-bar', () => ({
  formatTickCountdown: () => '00:00',
  useStatusBar: () => ({
    serverTime: new Date(2026, 7, 5, 10, 5, 1),
    tick: {
      msToNext: 0,
      currentTickIndex: 0,
      totalTicks: 0,
      progress: 0,
      loaded: false,
    },
  }),
}));
vi.mock('../../services/api', () => ({ api: { get: vi.fn() } }));

describe('navigation icons', () => {
  it('shows the running server time below the tick ring', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByTitle('Serverzeit').textContent).toBe('05.08.202610:05:01');
  });

  it('shows round and version with a link to the newest changelog', () => {
    render(
      <MemoryRouter>
        <Sidebar gameStatus={{ round: 1234, version: 'v1.4.0', changelogNewsId: 9 }} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Runde 1234')).toBeTruthy();
    const version = screen.getByRole('link', { name: 'Version v1.4.0' });
    expect(version.getAttribute('href')).toBe('/news/9');
  });

  it('links the imprint in the logged-in sidebar', () => {
    render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: 'Impressum' }).getAttribute('href')).toBe('/impressum');
  });

  it('shows the version without a link when no changelog exists', () => {
    render(
      <MemoryRouter>
        <Sidebar gameStatus={{ round: null, version: 'dev', changelogNewsId: null }} />
      </MemoryRouter>,
    );

    expect(screen.getByText('Version dev')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Version/ })).toBeNull();
    expect(screen.queryByText(/Runde/)).toBeNull();
  });

  it('uses asset icon pairs and keeps the active desktop icon highlighted', () => {
    render(
      <MemoryRouter initialEntries={['/events']}>
        <Sidebar />
      </MemoryRouter>,
    );

    const eventsLink = screen.getByRole('link', { name: 'Ereignisse' });
    expect(eventsLink.getAttribute('href')).toBe('/events');
    expect(eventsLink.getAttribute('title')).toBe('Ereignisse');
    expect(eventsLink.querySelectorAll('svg')).toHaveLength(0);
    expect(
      eventsLink
        .querySelector('img[src="/assets/navigation/menu_history0.png"]')
        ?.classList.contains('hidden'),
    ).toBe(true);
    expect(
      eventsLink
        .querySelector('img[src="/assets/navigation/menu_history1.png"]')
        ?.classList.contains('hidden'),
    ).toBe(false);
  });

  it('uses asset icons in the mobile tab bar and more menu', () => {
    render(
      <MemoryRouter initialEntries={['/colonies']}>
        <BottomNav />
      </MemoryRouter>,
    );

    const coloniesLink = screen.getByRole('link', { name: /Kolonien/ });
    expect(
      coloniesLink.querySelector('img[src="/assets/navigation/menu_planets1.png"]'),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    const eventsLink = screen.getByRole('link', { name: 'Ereignisse' });
    expect(
      eventsLink.querySelector('img[src="/assets/navigation/menu_history0.png"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Mehr' })
        .querySelector('img[src="/assets/navigation/menu_more1.png"]')
        ?.classList.contains('hidden'),
    ).toBe(false);
  });

  it('shows the admin icon only for admins', () => {
    const { unmount } = render(
      <MemoryRouter>
        <Sidebar />
        <BottomNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
    unmount();

    user = { isAdmin: true, username: 'Leia' };
    render(
      <MemoryRouter>
        <Sidebar />
        <BottomNav />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('link', { name: 'Admin' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.getAllByRole('link', { name: 'Admin' })).toHaveLength(2);
  });
  it('shows "Stationen" only once stations are available like STU', () => {
    user = { username: 'Han' };
    const { unmount } = render(
      <MemoryRouter>
        <Sidebar />
        <BottomNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.queryByRole('link', { name: 'Stationen' })).toBeNull();
    unmount();

    user = { username: 'Han', hasStationsNavigation: true };
    const { unmount: unmount2 } = render(
      <MemoryRouter>
        <Sidebar />
        <BottomNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    const links = screen.getAllByRole('link', { name: 'Stationen' });
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/stations');
    unmount2();

    // STU has no admin exception (sc-AUD-28).
    user = { username: 'Leia', isAdmin: true };
    render(
      <MemoryRouter>
        <Sidebar />
        <BottomNav />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.queryByRole('link', { name: 'Stationen' })).toBeNull();
  });

  it('shows the map editor link only to map editors without admin rights', () => {
    user = { username: 'Leia', isAdmin: true };
    const { unmount } = render(<MemoryRouter><Sidebar /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Karteneditor' })).toBeNull();
    unmount();

    user = { username: 'Han', permissions: ['MAP_EDITOR'] };
    render(<MemoryRouter><Sidebar /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Karteneditor' }).getAttribute('href')).toBe('/admin/starmap');
  });
});
