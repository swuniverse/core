import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LocaleRoot } from '../components/i18n/LocaleRoot';
import { applyLocale, currentLocale } from '../lib/i18n';
import { SettingsPage } from './settings';

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('../services/api', () => ({ api }));

describe('language setting', () => {
  beforeEach(() => {
    api.get.mockResolvedValue({});
    api.patch.mockReset();
    render(<LocaleRoot><MemoryRouter><SettingsPage /></MemoryRouter></LocaleRoot>);
  });
  afterEach(() => act(() => applyLocale('de')));

  const choose = (value: string) =>
    fireEvent.change(screen.getByRole('combobox', { name: 'Sprache' }), { target: { value } });

  it('saves English and switches the page', async () => {
    api.patch.mockResolvedValue({});
    choose('en');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Danger Zone' })).toBeTruthy());
    expect(api.patch).toHaveBeenCalledWith('/user/settings', { language: 'en' });
  });

  it('stays in the old language when saving fails', async () => {
    api.patch.mockRejectedValue(new Error('Keine Verbindung'));
    choose('en');
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Keine Verbindung'));
    expect(currentLocale()).toBe('de');
  });
});
