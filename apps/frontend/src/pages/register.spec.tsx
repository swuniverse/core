import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { RegisterPage } from './register';
import { LocaleRoot } from '../components/i18n/LocaleRoot';
import { applyLocale } from '../lib/i18n';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  ApiError: class ApiError extends Error {},
}));

const faction = {
  id: 1,
  key: 'GALACTIC_EMPIRE',
  name: 'Galaktisches Imperium',
  colorPrimary: '#ff0000',
  playerCount: 3,
  playerLimit: 0,
  isSelectable: true,
  hasFreePlayerSlots: true,
  modifiers: [],
};

describe('RegisterPage', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset().mockResolvedValue([faction]);
    vi.mocked(api.post).mockReset();
  });

  it('shows no faction bonus, even if an old API still sends modifiers', async () => {
    vi.mocked(api.get).mockResolvedValue([
      { ...faction, modifiers: [{ researchMultiplier: 1.1, colonyGrowthMultiplier: 1.1 }] },
    ]);
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await screen.findByText('Galaktisches Imperium');
    expect(screen.queryByText('+10%')).toBeNull();
    expect(screen.queryByText(/Forschung/)).toBeNull();
    expect(screen.queryByText(/Koloniewachstum/)).toBeNull();
  });

  it('shows n/limit, marks full factions and hides unselectable ones', async () => {
    vi.mocked(api.get).mockResolvedValue([
      { ...faction, playerLimit: 3, hasFreePlayerSlots: false },
      { ...faction, id: 2, name: 'Rebellenallianz', playerCount: 1, playerLimit: 5 },
      { ...faction, id: 3, name: 'Hutten', isSelectable: false },
    ]);
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    const full = (await screen.findByText('Galaktisches Imperium')).closest('button')!;
    expect(full.disabled).toBe(true);
    expect(full.textContent).toContain('3/3 Siedler, voll');
    const open = screen.getByText('Rebellenallianz').closest('button')!;
    expect(open.disabled).toBe(false);
    expect(open.textContent).toContain('1/5 Siedler');
    expect(screen.queryByText('Hutten')).toBeNull();
  });

  it('has no invite key field', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await screen.findByText('Galaktisches Imperium');
    expect(screen.queryByText(/Invite Key/i)).toBeNull();
  });

  it('shows the confirmation view instead of logging in after registering', async () => {
    vi.mocked(api.post).mockResolvedValue({
      message: 'confirm',
      email: 'tarkin@galaxy.net',
    });

    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    const type = (name: string, value: string) =>
      fireEvent.change(container.querySelector(`[name=${name}]`)!, {
        target: { value },
      });

    fireEvent.click(await screen.findByText('Galaktisches Imperium'));
    type('commander', 'Tarkin');
    type('email', 'tarkin@galaxy.net');
    type('password', 'correct-horse');
    const submit = screen.getByRole('button', { name: 'Commander registrieren' });
    expect(submit).toHaveProperty('disabled', true);
    expect(
      screen.getByRole('link', { name: 'Datenschutzhinweis' }).getAttribute('href'),
    ).toBe('/datenschutz');
    expect(
      screen.getByRole('link', { name: 'Spielregeln' }).getAttribute('href'),
    ).toBe('https://wiki.swuniverse.net');
    fireEvent.click(container.querySelector('[name=acceptedTerms]')!);
    expect(submit).toHaveProperty('disabled', false);
    fireEvent.click(submit);

    await waitFor(() =>
      expect(screen.getByText('Dein Bescheid ist unterwegs.')).toBeTruthy(),
    );
    expect(screen.getByText('tarkin@galaxy.net')).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      username: 'Tarkin',
      email: 'tarkin@galaxy.net',
      password: 'correct-horse',
      factionId: 1,
      acceptedTerms: true,
      language: 'de',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mail erneut senden' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/auth/resend-verification', {
        email: 'tarkin@galaxy.net',
      }),
    );
  });

  it('keeps registration locked until a faction is chosen', async () => {
    const { container } = render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    await screen.findByText('Galaktisches Imperium');
    fireEvent.click(container.querySelector('[name=acceptedTerms]')!);
    const submit = screen.getByRole('button', { name: 'Commander registrieren' });
    expect(submit).toHaveProperty('disabled', true);
    expect(container.querySelector('[name=confirm-password]')).toBeNull();

    fireEvent.click(screen.getByText('Galaktisches Imperium'));
    expect(submit).toHaveProperty('disabled', false);
    expect(screen.getByText('Du trittst Galaktisches Imperium bei.')).toBeTruthy();
  });

  it('switches the language without losing the entries and registers with it', async () => {
    vi.mocked(api.post).mockResolvedValue({ message: 'confirm', email: 'tarkin@galaxy.net' });
    const page = () => <LocaleRoot><MemoryRouter><RegisterPage /></MemoryRouter></LocaleRoot>;
    const { container, unmount } = render(page());
    const field = (name: string) => container.querySelector(`[name=${name}]`) as HTMLInputElement;
    try {
      fireEvent.click(await screen.findByText('Galaktisches Imperium'));
      fireEvent.change(field('commander'), { target: { value: 'Tarkin' } });
      fireEvent.change(field('email'), { target: { value: 'tarkin@galaxy.net' } });
      fireEvent.change(field('password'), { target: { value: 'correct-horse' } });
      fireEvent.click(field('acceptedTerms'));
      fireEvent.change(container.querySelector('form select') as HTMLSelectElement, { target: { value: 'en' } });

      const submit = await screen.findByRole('button', { name: 'Register Commander' });
      expect(field('commander').value).toBe('Tarkin');
      fireEvent.click(submit);
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith('/auth/register', {
          username: 'Tarkin',
          email: 'tarkin@galaxy.net',
          password: 'correct-horse',
          factionId: 1,
          acceptedTerms: true,
          language: 'en',
        }),
      );
      // Opened anew, the form is empty again.
      unmount();
      const again = render(page());
      expect((again.container.querySelector('[name=commander]') as HTMLInputElement).value).toBe('');
    } finally {
      applyLocale('de');
    }
  });
});
