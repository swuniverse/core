import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/auth.store';
import { AdminUsersPage } from './admin-users';
import type * as ApiModule from '../services/api';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

describe('AdminUsersPage', () => {
  beforeEach(() => {
    apiMocks.get.mockResolvedValue([
      {
        id: 9,
        username: 'Hutten-Kartell',
        description: 'Neutraler Händler',
        isNpc: true,
        isAdmin: false,
        permissions: [],
        faction: null,
        createdAt: '2026-01-01T12:00:00.000Z',
        lastActiveAt: null,
        vacationMode: false,
        deletionMark: 0,
        blocked: false,
        lock: null,
      },
    ]);
    apiMocks.patch.mockResolvedValue(undefined);
    apiMocks.post.mockResolvedValue(undefined);
    apiMocks.delete.mockResolvedValue(undefined);
  });

  it('marks NPC accounts and lets admins edit name and description', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);

    expect(await screen.findByText('NPC')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Name für Hutten-Kartell'), {
      target: { value: 'Hutten-Handel' },
    });
    fireEvent.change(screen.getByLabelText('Beschreibung für Hutten-Handel'), {
      target: { value: 'Neue Beschreibung' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'NPC speichern' }));

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/auth/admin/users/9', {
        username: 'Hutten-Handel',
        description: 'Neue Beschreibung',
      }),
    );
  });

  it('grants and revokes the colony sandbox feature', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    await screen.findByText('NPC');
    fireEvent.click(screen.getByLabelText('COLONY_SANDBOX für Hutten-Kartell'));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/auth/admin/users/9/permissions', { permissions: ['COLONY_SANDBOX'] }));
    fireEvent.click(screen.getByLabelText('COLONY_SANDBOX für Hutten-Kartell'));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenLastCalledWith('/auth/admin/users/9/permissions', { permissions: [] }));
    expect(await screen.findByText('/ Admin / Spielerliste')).toBeTruthy();
    expect(document.title).toBe('Spielerliste · Star Wars Universe');
  });

  it('confirms and immediately deletes an account', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    await screen.findByText('NPC');
    fireEvent.click(screen.getByRole('button', { name: 'Sofort löschen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Konto endgültig löschen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/auth/admin/users/9/delete', {}));
  });

  it('shows player details and submits the lock dialog', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    expect(await screen.findByText('01.01.2026, 13:00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sperren' }));
    fireEvent.change(screen.getByLabelText('Anzahl Ticks'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Begründung'), { target: { value: 'Regelverstoß' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sperre setzen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/auth/admin/users/9/lock', { ticks: 3, reason: 'Regelverstoß' }));
  });

  it('confirms blocking a player and shows the blocked state', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    await screen.findByText('NPC');
    fireEvent.click(screen.getByRole('button', { name: 'Blockieren' }));
    fireEvent.click(screen.getByRole('button', { name: 'Spieler blockieren' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/auth/admin/users/9/block', {}));
    expect(screen.queryByRole('button', { name: 'Blockieren' })).toBeNull();
  });

  it('toggles the deletion ban', async () => {
    apiMocks.patch.mockResolvedValue({ deletionMark: 3 });
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    await screen.findByText('NPC');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Löschverbot' }));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/auth/admin/users/9/deletion-forbidden', { forbidden: true }));
    expect((screen.getByRole('checkbox', { name: 'Löschverbot' }) as HTMLInputElement).checked).toBe(true);
  });

  it('books a prestige correction with mandatory description for players only', async () => {
    apiMocks.get.mockResolvedValue([
      { id: 9, username: 'Hutten-Kartell', description: '', isNpc: true, isAdmin: false, permissions: [], faction: null, createdAt: '2026-01-01T12:00:00.000Z', lastActiveAt: null, vacationMode: false, deletionMark: 0, blocked: false, lock: null },
      { id: 12, username: 'Leia', description: null, isNpc: false, isAdmin: false, permissions: [], faction: null, createdAt: '2026-01-01T12:00:00.000Z', lastActiveAt: null, vacationMode: false, deletionMark: 0, blocked: false, lock: null },
    ]);
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    await screen.findByText('NPC');
    // NPC accounts carry no prestige.
    expect(screen.getAllByRole('button', { name: 'Ansehen' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ansehen' }));
    const submit = screen.getByRole('button', { name: 'Ansehen buchen' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Ansehen-Betrag'), { target: { value: '-25' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Ansehen-Beschreibung'), { target: { value: '  Bugausnutzung  ' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/admin/prestige/correction', { playerId: 12, amount: -25, description: 'Bugausnutzung' }),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ansehen buchen' })).toBeNull());
  });

  it('makes another player admin after confirmation', async () => {
    apiMocks.get.mockResolvedValue([
      { id: 5, username: 'Leia', description: null, isNpc: false, isAdmin: false, permissions: [], faction: null, createdAt: '2026-01-01T12:00:00.000Z', lastActiveAt: null, vacationMode: false, deletionMark: 0, blocked: false, lock: null },
    ]);
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    fireEvent.click(await screen.findByLabelText('ADMIN für Leia'));
    expect(apiMocks.patch).not.toHaveBeenCalledWith('/auth/admin/users/5/admin', { isAdmin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Zum Admin machen' }));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/auth/admin/users/5/admin', { isAdmin: true }));
    expect((screen.getByLabelText('ADMIN für Leia') as HTMLInputElement).checked).toBe(true);
  });

  it('does not allow making NPC accounts admin', async () => {
    render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);
    expect((await screen.findByLabelText('ADMIN für Hutten-Kartell') as HTMLInputElement).disabled).toBe(true);
  });

  it('shows avatar, alliance, profile and PM link, but no PM link to oneself', async () => {
    const base = { description: null, isNpc: false, isAdmin: false, permissions: [], faction: null, createdAt: '2026-01-01T12:00:00.000Z', lastActiveAt: null, vacationMode: false, deletionMark: 0, blocked: false, lock: null };
    apiMocks.get.mockResolvedValue([
      { ...base, id: 5, username: 'Leia', avatar: '/avatars/leia.png', alliance: { id: 3, name: 'Echo' } },
      { ...base, id: 6, username: 'Han', avatar: null, alliance: null },
    ]);
    useAuthStore.setState({ user: { id: 6 } as never });
    const { container } = render(<MemoryRouter><AdminUsersPage /></MemoryRouter>);

    expect((await screen.findByRole('link', { name: 'Echo' })).getAttribute('href')).toBe('/alliances/3');
    expect(screen.getByRole('link', { name: 'Profil von Leia' }).getAttribute('href')).toBe('/players/5');
    expect(container.querySelector('img[src="/avatars/leia.png"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nachricht an Leia schreiben' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nachricht an Han schreiben' })).toBeNull();
    useAuthStore.setState({ user: null });
  });
});
