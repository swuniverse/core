import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from './settings';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const RANKS = [
  { rank: 'CADET', defaultName: 'Kadett', customName: 'Rekrut' },
  { rank: 'ADMIRAL', defaultName: 'Admiral', customName: null },
];

describe('SettingsPage crew ranks', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockImplementation(async (path: string) => (path === '/user/crew-ranks' ? RANKS : path.startsWith('/user/crew-') ? [] : {}));
    apiMocks.put.mockReset();
  });

  const open = async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    return (await screen.findByLabelText('Eigener Rangname für Kadett')) as HTMLInputElement;
  };

  it('shows defaults with own names and saves all fields, empty ones included', async () => {
    apiMocks.put.mockResolvedValue([
      { rank: 'CADET', defaultName: 'Kadett', customName: null },
      { rank: 'ADMIRAL', defaultName: 'Admiral', customName: 'Großadmiral' },
    ]);
    const cadet = await open();
    expect(cadet.value).toBe('Rekrut');
    expect(screen.getByText('Admiral')).toBeTruthy();

    fireEvent.change(cadet, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Eigener Rangname für Admiral'), { target: { value: 'Großadmiral' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crew-Ränge speichern' }));

    await waitFor(() =>
      expect(apiMocks.put).toHaveBeenCalledWith('/user/crew-ranks', { names: { CADET: '', ADMIRAL: 'Großadmiral' } }),
    );
    expect(await screen.findByText('Die Crew-Ränge wurden aktualisiert')).toBeTruthy();
    expect((screen.getByLabelText('Eigener Rangname für Admiral') as HTMLInputElement).value).toBe('Großadmiral');
  });

  it('shows the server error and keeps the input', async () => {
    apiMocks.put.mockRejectedValue(
      new Error('Rangnamen dürfen nur Buchstaben, einzelne Leerzeichen, Apostrophe und Akzentzeichen enthalten'),
    );
    const cadet = await open();
    fireEvent.change(cadet, { target: { value: 'Rang1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crew-Ränge speichern' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Rangnamen dürfen nur Buchstaben');
    expect(cadet.value).toBe('Rang1');
  });
});
