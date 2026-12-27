import { act, renderHook, waitFor } from '@testing-library/react';
import { applyLocale, currentLocale, initLocale } from '../lib/i18n';
import { useAccountLocale } from './use-account-locale';

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('../services/api', () => ({ api }));

describe('account language', () => {
  beforeEach(() => {
    act(() => applyLocale('de'));
    localStorage.clear();
    api.get.mockReset();
    api.patch.mockReset().mockResolvedValue({});
  });

  it('wins over the language remembered in the browser', async () => {
    api.get.mockResolvedValue({ language: 'en' });
    renderHook(() => useAccountLocale(7));
    await waitFor(() => expect(currentLocale()).toBe('en'));
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('takes over the choice made before the login', async () => {
    applyLocale('en');
    api.get.mockResolvedValue({ language: '' });
    renderHook(() => useAccountLocale(7));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/user/settings', { language: 'en' }),
    );
    expect(currentLocale()).toBe('en');
  });

  it('keeps existing players on German even in an English browser', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
    initLocale();
    api.get.mockResolvedValue({ language: '' });
    renderHook(() => useAccountLocale(7));
    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/user/settings', { language: 'de' }),
    );
    expect(currentLocale()).toBe('de');
  });
});
