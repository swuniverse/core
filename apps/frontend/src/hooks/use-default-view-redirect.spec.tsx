import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import type { UserProfile } from '@swuniverse/shared';
import { useDefaultViewRedirect } from './use-default-view-redirect';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const player = { id: 7, username: 'leia', onboardingCompleted: true } as UserProfile;

function Shell({ user }: { user: UserProfile | null }) {
  useDefaultViewRedirect(user);
  return (
    <Routes>
      <Route path="/" element={<Link to="/trade">Dashboard</Link>} />
      <Route path="/trade" element={<Link to="/">Handel</Link>} />
      <Route path="/players/:id" element={<p>Profil</p>} />
    </Routes>
  );
}

function renderAt(path: string, user: UserProfile | null = player) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Shell user={user} />
    </MemoryRouter>,
  );
}

describe('useDefaultViewRedirect', () => {
  beforeEach(() => {
    sessionStorage.clear();
    apiMocks.get.mockReset().mockResolvedValue({ default_view: 'trade' });
  });

  it('opens the stored start page once per session when a token already exists', async () => {
    renderAt('/');
    const trade = await screen.findByRole('link', { name: 'Handel' });

    // Navigating back to the maindesk afterwards must not loop to the start page again.
    fireEvent.click(trade);
    expect(await screen.findByRole('link', { name: 'Dashboard' })).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledTimes(1);
  });

  it('stays on the maindesk after the start page was applied in this session (e.g. tick reload)', async () => {
    renderAt('/');
    await screen.findByRole('link', { name: 'Handel' });

    const reload = renderAt('/');
    expect(reload.getAllByRole('link', { name: 'Dashboard' })).toHaveLength(1);
    expect(apiMocks.get).toHaveBeenCalledTimes(1);
  });

  it('resolves the own profile start page to the user id', async () => {
    apiMocks.get.mockResolvedValue({ default_view: 'profile' });
    renderAt('/');
    expect(await screen.findByText('Profil')).toBeTruthy();
  });

  it('does nothing for the maindesk, other paths, unknown users or open onboarding', async () => {
    apiMocks.get.mockResolvedValue({ default_view: 'maindesk' });
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'Dashboard' })).toBeTruthy();

    sessionStorage.clear();
    apiMocks.get.mockClear().mockResolvedValue({ default_view: 'trade' });
    renderAt('/players/9');
    renderAt('/', null);
    renderAt('/', { ...player, onboardingCompleted: false });
    expect(apiMocks.get).not.toHaveBeenCalled();
  });
});
