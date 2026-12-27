import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from './settings';
import { useAuthStore } from '../stores/auth.store';
import type { UserProfile } from '@swuniverse/shared';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));
const mockSettings = (settings: Record<string, unknown>) =>
  apiMocks.get.mockReset().mockImplementation(async (path: string) => (path.startsWith('/user/crew-') ? [] : settings));

describe('SettingsPage territorial color', () => {
  beforeEach(() => {
    mockSettings({ default_view: 'maindesk', rgb_code: '#123456' });
    apiMocks.post.mockReset().mockResolvedValue({});
    apiMocks.patch.mockReset().mockResolvedValue({});
  });

  it('shows the saved color, saves a selection, and resets it', async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));

    const picker = await screen.findByLabelText('Territorialfarbe') as HTMLInputElement;
    expect(picker.value).toBe('#123456');
    expect(screen.getByText('#123456')).toBeTruthy();
    expect(picker.type).toBe('color');
    fireEvent.change(picker, { target: { value: '#abcdef' } });
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { rgb_code: '#abcdef' }));
    expect(screen.getByText('#abcdef')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Territorialfarbe zurücksetzen' }));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenLastCalledWith('/user/settings', { rgb_code: '' }));
    expect(screen.getByText('Keine Territorialfarbe')).toBeTruthy();
    expect(await screen.findByText('/ Einstellungen')).toBeTruthy();
    expect(document.title).toBe('Einstellungen · Star Wars Universe');
  });

  it('shows the error and retains the previous color when saving fails', async () => {
    apiMocks.patch.mockRejectedValueOnce(new Error('Speichern fehlgeschlagen'));
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));

    const picker = await screen.findByLabelText('Territorialfarbe') as HTMLInputElement;
    fireEvent.change(picker, { target: { value: '#abcdef' } });
    expect((await screen.findByRole('alert')).textContent).toContain('Speichern fehlgeschlagen');
    expect(picker.value).toBe('#123456');
  });
});

describe('SettingsPage RPG behavior', () => {
  beforeEach(() => {
    mockSettings({ rpg_behavior: '0' });
    apiMocks.post.mockReset().mockResolvedValue({});
    apiMocks.patch.mockReset().mockResolvedValue({});
  });

  it('offers all four behaviors and saves a selection', async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));

    const selector = await screen.findByLabelText('RPG-Verhalten') as HTMLSelectElement;
    expect(Array.from(selector.options).map((option) => [option.value, option.textContent])).toEqual([
      ['0', 'Nicht gesetzt'],
      ['1', 'Betreibt gerne Rollenspiel'],
      ['2', 'Betreibt gelegentlich Rollenspiel'],
      ['3', 'Betreibt ungern Rollenspiel'],
    ]);
    fireEvent.change(selector, { target: { value: '2' } });
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { rpg_behavior: '2' }));
  });
});

describe('SettingsPage tutorial controls', () => {
  beforeEach(() => {
    mockSettings({ default_view: 'maindesk' });
    apiMocks.post.mockReset().mockResolvedValue({});
    apiMocks.patch.mockReset().mockResolvedValue({});
  });

  it('shows tutorials as on when the server says so', async () => {
    apiMocks.get.mockImplementation(async (path: string) =>
      path === '/tutorial/status' ? { enabled: true } : path.startsWith('/user/crew-') ? [] : {},
    );
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    const toggle = await screen.findByRole('switch', { name: 'Tutorials anzeigen' });
    await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
  });

  it('resets to enable, disables, and restarts tutorials from Gameplay', async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    expect(await screen.findByRole('heading', { name: 'Tutorial' })).toBeTruthy();

    const toggle = screen.getByRole('switch', { name: 'Tutorials anzeigen' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/tutorial/reset', {}));
    expect(toggle.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(toggle);
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/tutorial/disable', {}));

    fireEvent.click(screen.getByRole('button', { name: 'Tutorials neu starten' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenLastCalledWith('/tutorial/reset', {}));
  });
});


describe('Public online-status privacy', () => {
  it('shows the default and saves opting out', async () => {
    mockSettings({ show_online_status: '1' });
    apiMocks.patch.mockReset().mockResolvedValue({});
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    const toggle = await screen.findByRole('switch', { name: 'Online-Status öffentlich anzeigen' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { show_online_status: '0' }));
    expect(toggle.getAttribute('aria-checked')).toBe('false');
  });
});


describe('Interface palette', () => {
  it('applies a palette immediately and saves it', async () => {
    mockSettings({ css_color_sheet: 'default' });
    apiMocks.patch.mockReset().mockResolvedValue({});
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    const selector = await screen.findByLabelText('Oberfläche');
    fireEvent.change(selector, { target: { value: 'contrast' } });
    expect(document.documentElement.dataset.theme).toBe('contrast');
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { css_color_sheet: 'contrast' }));
  });
});


describe('Fleet and reactor creation defaults', () => {
  it('persists both switches independently', async () => {
    mockSettings({ fleet_fixed_default: '0', reactor_auto_carryover_default: '1' });
    apiMocks.patch.mockReset().mockResolvedValue({});
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    const fleet = await screen.findByRole('switch', { name: 'Neue Flotten standardmäßig fixieren' });
    const reactor = screen.getByRole('switch', { name: 'Reaktor-Übertrag für neue Schiffe aktivieren' });
    expect(fleet.getAttribute('aria-checked')).toBe('false');
    expect(reactor.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(fleet);
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { fleet_fixed_default: '1' }));
    fireEvent.click(reactor);
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/settings', { reactor_auto_carryover_default: '0' }));
  });
});


describe('SettingsPage always active account and legal flows', () => {
  beforeEach(() => {
    mockSettings({ deletionMark: 0 });
    apiMocks.post.mockReset().mockResolvedValue({});
  });

  it('requires email confirmation for deletion and offers revocation', async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gefahrenzone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Konto löschen...' }));
    fireEvent.change(screen.getByPlaceholderText('Passwort bestätigen'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Endgültig löschen' }));
    expect(await screen.findByText('Löschung beantragt. Bitte bestätige den Link in der E-Mail.')).toBeTruthy();
    expect(apiMocks.post).toHaveBeenCalledWith('/user/delete', { password: 'secret' });
    fireEvent.click(screen.getByRole('button', { name: 'Löschantrag zurückziehen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/user/delete/revoke', {}));
  });
});

describe('SettingsPage start page', () => {
  beforeEach(() => {
    mockSettings({ default_view: 'trade' });
    apiMocks.patch.mockReset().mockResolvedValue({});
  });
  afterEach(() => useAuthStore.setState({ user: null }));

  async function startPageOptions(isAdmin: boolean) {
    useAuthStore.setState({ user: { id: 7, username: 'leia', isAdmin } as UserProfile });
    const view = render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    const selector = await screen.findByLabelText('Startseite') as HTMLSelectElement;
    await waitFor(() => expect(selector.value).toBe('trade'));
    const options = Array.from(selector.options).map((option) => option.textContent);
    view.unmount();
    return options;
  }

  it('offers every STU module as start page and Admin only to admins', async () => {
    expect(await startPageOptions(false)).toEqual([
      'Maindesk (Dashboard)', 'Kolonien', 'Schiffe', 'Stationen', 'Nachrichten', 'HoloNet',
      'Forschung', 'Handel', 'Allianz', 'Datenbank', 'Ereignisse', 'Sternenkarte',
      'Einstellungen', 'Eigenes Profil',
    ]);
    expect(await startPageOptions(true)).toContain('Admin');
  });
});
