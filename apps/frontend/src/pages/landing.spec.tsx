import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from './landing';
import { api } from '../services/api';
import { useAuthStore } from '../stores/auth.store';

vi.mock('../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string, public code?: string) {
      super(message);
    }
  },
}));

describe('LandingPage', () => {
  const observer = vi.fn();
  const localStorageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');

  beforeEach(() => {
    if (localStorageDescriptor) {
      Object.defineProperty(window, 'localStorage', localStorageDescriptor);
    }
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = observer;
        unobserve = observer;
        disconnect = observer;
      },
    );
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/auth/features') {
        return Promise.resolve({ passwordReset: false });
      }
      if (path === '/game-status') {
        return Promise.resolve({ status: 'ONLINE', message: '' });
      }
      return Promise.resolve(null);
    });
  });

  afterEach(() => {
    // Unmount before unstubbing: this hook runs before Testing Library's own cleanup,
    // and a late API response would otherwise mount a counter without IntersectionObserver.
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    if (localStorageDescriptor) {
      Object.defineProperty(window, 'localStorage', localStorageDescriptor);
    }
    useAuthStore.getState().logout();
  });

  it('renders system news and safe public links', async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/news') return Promise.resolve([{ id: 1, title: 'Server Update', renderedText: '<strong>Online</strong>', links: ['https://example.com'], isChangelog: true, createdAt: '2026-10-23T12:00:00.000Z' }]);
      if (path === '/auth/features') return Promise.resolve({ passwordReset: false });
      if (path === '/game-status') return Promise.resolve({ status: 'ONLINE', message: '' });
      return Promise.resolve(null);
    });
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(await screen.findByText('Server Update')).toBeTruthy();
    expect(screen.getByText('Online', { selector: 'strong' }).tagName).toBe('STRONG');
    expect(screen.getByRole('link', { name: 'https://example.com' }).getAttribute('href')).toBe('https://example.com');
  });

  it('shows the running round in the game status', async () => {
    vi.mocked(api.get).mockImplementation((path: string) =>
      Promise.resolve(path === '/game-status' ? { status: 'ONLINE', message: '', round: 77 } : null),
    );
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(await screen.findByText('Runde 77')).toBeTruthy();
  });

  it('renders the system news empty state', async () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(await screen.findByText('Keine System-News vorhanden.')).toBeTruthy();
  });

  it('shows the current maintenance status and keeps login but hides registration', async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/game-status') {
        return Promise.resolve({
          status: 'MAINTENANCE',
          message: 'Update läuft.',
        });
      }
      return Promise.resolve({
        settlers: 1,
        colonies: 1,
        ships: 1,
        totalTechs: 1,
        shipClasses: 1,
        planetTypes: 1,
        buildingTypes: 1,
      });
    });

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Wartung läuft')).toBeTruthy());
    expect(screen.getByLabelText('Spielstatus').className).toContain(
      'mus-status',
    );
    expect(screen.getByText('Spielstatus')).toBeTruthy();
    expect(screen.getByText('Update läuft.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Registrieren' })).toBeNull();
    expect(
      screen.getAllByRole('link', { name: 'Login' }).length,
    ).toBeGreaterThan(0);
  });

  it('offers the language in the page header', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(screen.getByRole('combobox', { name: 'Sprache' }).closest('header')).toBeTruthy();
  });

  it('links to login, registration and the legal pages', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(screen.getAllByRole('link', { name: 'Login' })[0].getAttribute('href')).toBe('#login');
    expect(screen.getAllByRole('link', { name: 'Registrieren' })[0].getAttribute('href')).toBe('/register');
    for (const [name, href] of [['Impressum', '/impressum'], ['Datenschutz', '/datenschutz'], ['Hilfe', '/hilfe']]) {
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe(href);
    }
  });

  it('shows the three newest news under Durchsagen', async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/news') {
        return Promise.resolve([
          { id: 3, title: 'Neueste', renderedText: 'a', links: [], isChangelog: false, createdAt: '2026-11-03T12:00:00.000Z' },
          { id: 2, title: 'Mittlere', renderedText: 'b', links: [], isChangelog: true, createdAt: '2026-11-02T12:00:00.000Z' },
          { id: 1, title: 'Alte', renderedText: 'c', links: [], isChangelog: false, createdAt: '2026-11-01T12:00:00.000Z' },
          { id: 0, title: 'Uralt', renderedText: 'd', links: [], isChangelog: false, createdAt: '2026-10-01T12:00:00.000Z' },
        ]);
      }
      if (path === '/game-status') return Promise.resolve({ status: 'ONLINE', message: '' });
      return Promise.resolve(null);
    });
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    await screen.findByText('Neueste');
    const section = screen.getByRole('heading', { name: 'Durchsagen' }).closest('section')!;
    expect(section.textContent).toContain('Mittlere');
    expect(section.textContent).toContain('Alte');
    expect(section.textContent).not.toContain('Uralt');
    expect(screen.getAllByRole('link', { name: 'Weiterlesen' })[0].getAttribute('href')).toBe('/news/3');
  });

  it('shows commanders and the online count', async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/database/overview') return Promise.resolve({ settlers: 7, colonies: 1, ships: 1, totalTechs: 2, shipClasses: 3, planetTypes: 1, buildingTypes: 4 });
      if (path === '/database/online') return Promise.resolve([{ id: 1 }, { id: 2 }]);
      if (path === '/game-status') return Promise.resolve({ status: 'ONLINE', message: '' });
      return Promise.resolve(null);
    });
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(await screen.findByText('Commander')).toBeTruthy();
    expect(screen.getByText('gerade online')).toBeTruthy();
  });

  it('states the free-to-play promise in the hero', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(screen.getByText('Keine Werbung · Keine Premiumfeatures · Kein Pay-to-win')).toBeTruthy();
  });

  it('shows every insight screenshot with a link to the full image', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    const section = screen.getByRole('heading', { name: 'Einblicke ins Spiel' }).closest('section')!;
    const images = Array.from(section.querySelectorAll('img'));
    expect(section.querySelectorAll('figcaption')).toHaveLength(8);
    expect(images).toHaveLength(9);
    for (const img of images) {
      expect(img.closest('a')!.getAttribute('href')).toBe(img.getAttribute('src'));
    }
    expect(section.textContent).not.toContain('Screenshot folgt');
  });

  it('offers the login form directly on the landing page', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(screen.getByLabelText('Login Formular')).toBeTruthy();
    expect(screen.getByLabelText('Login-Name')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Passwort vergessen?' }).getAttribute('href')).toBe('/lost-password');
  });

  it('confirms the vacation mode after the logout it causes', () => {
    render(<MemoryRouter initialEntries={['/?vacation=activated']}><LandingPage /></MemoryRouter>);
    expect(screen.getByText(/Urlaubsmodus aktiviert/)).toBeTruthy();
  });

  it('ranks the selectable factions in the galaxy overview from the API', async () => {
    vi.mocked(api.get).mockImplementation((path: string) => {
      if (path === '/factions') {
        return Promise.resolve([
          { id: 1, key: 'REBEL_ALLIANCE', name: 'Rebellenallianz', colorPrimary: '#2563eb', playerCount: 6, isSelectable: true },
          { id: 2, key: 'GALACTIC_EMPIRE', name: 'Galaktisches Imperium', colorPrimary: '#dc2626', playerCount: 11, isSelectable: true },
          { id: 3, key: 'DROIDS', name: 'Droiden', colorPrimary: '#a3a3a3', playerCount: 0, isSelectable: false },
        ]);
      }
      if (path === '/game-status') return Promise.resolve({ status: 'ONLINE', message: '' });
      return Promise.resolve(null);
    });
    render(<MemoryRouter><LandingPage /></MemoryRouter>);
    expect(await screen.findByText('Galaktisches Imperium führt. Rebellenallianz zählt auf dich.')).toBeTruthy();
    const list = screen.getByRole('heading', { name: 'Lage der Galaxis' }).closest('section')!;
    expect(list.textContent!.indexOf('Galaktisches Imperium')).toBeLessThan(list.textContent!.indexOf('Rebellenallianz'));
    expect(list.textContent).not.toContain('Droiden');
    expect(screen.getByText('Ordnung braucht Commander.')).toBeTruthy();
  });
});
