import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AdminScriptsPage } from './admin-scripts';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminScriptsPage />
    </MemoryRouter>,
  );
}

const region = (name: string) => screen.getByRole('region', { name });

describe('AdminScriptsPage', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockImplementation(async (url: string) => {
      if (url === '/database/commodities') return [{ id: 21, name: 'Deuterium' }];
      if (url === '/admin/scripts/bbcode')
        return { findings: [{ target: 'SPACECRAFT', id: 4, before: '[b]Falke', after: 'Falke' }] };
      if (url === '/admin/scripts/crew-usage')
        return { findings: [{ spacecraftId: 9, name: 'Adler', userId: 2, before: 3, after: 5 }] };
      throw new Error(`unexpected ${url}`);
    });
    apiMocks.post.mockReset().mockResolvedValue({ message: 'Erledigt', count: 1 });
  });

  it('credits commodities to a spacecraft', async () => {
    renderPage();
    const panel = region('Waren gutschreiben');
    await within(panel).findByRole('option', { name: 'Deuterium' });
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Ziel' }), { target: { value: 'SPACECRAFT' } });
    fireEvent.change(within(panel).getByRole('spinbutton', { name: 'Spacecraft-ID' }), { target: { value: '7' } });
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Ware' }), { target: { value: '21' } });
    fireEvent.change(within(panel).getByRole('spinbutton', { name: 'Menge' }), { target: { value: '50' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Waren gutschreiben' }));

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/commodities', {
        target: 'SPACECRAFT',
        targetId: 7,
        commodityId: 21,
        amount: 50,
      }),
    );
    expect(await screen.findByText('Erledigt')).toBeTruthy();
  });

  it('creates crew on a colony', async () => {
    renderPage();
    const panel = region('Crew erstellen');
    const button = within(panel).getByRole('button', { name: 'Crew erstellen' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(within(panel).getByRole('spinbutton', { name: 'Kolonie-ID' }), { target: { value: '12' } });
    fireEvent.change(within(panel).getByRole('spinbutton', { name: 'Anzahl' }), { target: { value: '5' } });
    fireEvent.click(button);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/crew', { target: 'COLONY', targetId: 12, amount: 5 }),
    );
  });

  it('creates crew aboard a spacecraft', async () => {
    renderPage();
    const panel = region('Crew erstellen');
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Ziel' }), { target: { value: 'SPACECRAFT' } });
    fireEvent.change(within(panel).getByRole('spinbutton', { name: 'Spacecraft-ID' }), { target: { value: '33' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Crew erstellen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/crew', { target: 'SPACECRAFT', targetId: 33, amount: 10 }),
    );
  });

  it('charges spacecraft selected by ids and players', async () => {
    renderPage();
    const panel = region('Spacecraft aufladen');
    const button = within(panel).getByRole('button', { name: 'Aufladen' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Ladeziel' }), { target: { value: 'SHIELDS' } });
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Spacecraft-IDs' }), { target: { value: '12, 15 12' } });
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Spieler-IDs (alle Spacecraft)' }), { target: { value: '3' } });
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Stationen' }));
    fireEvent.click(button);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/charge', {
        target: 'SHIELDS',
        value: 'max',
        spacecraftIds: [12, 15],
        userIds: [3],
        ships: true,
        stations: true,
      }),
    );

    fireEvent.change(within(panel).getByRole('textbox', { name: 'Wert (max oder Zahl)' }), { target: { value: '50' } });
    fireEvent.click(button);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenLastCalledWith('/admin/scripts/charge', expect.objectContaining({ value: 50 })),
    );
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Spacecraft-IDs' }), { target: { value: '12, x' } });
    expect(button.disabled).toBe(true);
  });

  it('runs the colony correction and missing awards handlers', async () => {
    renderPage();
    fireEvent.click(within(region('Kolonie-Korrektur')).getByRole('button', { name: 'Kolonien korrigieren' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/colony-correction', {}));
    fireEvent.click(within(region('Fehlende Awards')).getByRole('button', { name: 'Fehlende Awards vergeben' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/missing-awards', {}));
  });

  it('completes all running builds as a test helper', async () => {
    apiMocks.post.mockResolvedValue({ completed: '3 Gebäude' });
    renderPage();
    fireEvent.click(within(region('Alle Bauten abschließen')).getByRole('button', { name: 'Alle Bauten abschließen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/admin/colony/complete-all-builds', {}));
    expect(await screen.findByText('Abgeschlossen: 3 Gebäude')).toBeTruthy();
  });

  it('previews BB-Code findings before cleaning', async () => {
    renderPage();
    const panel = region('BB-Code-Bereinigung');
    fireEvent.click(within(panel).getByRole('button', { name: 'Vorschau' }));
    expect(await within(panel).findByText('[b]Falke')).toBeTruthy();
    expect(apiMocks.post).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Bereinigen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/bbcode', {}));
    await waitFor(() => expect(within(panel).queryByText('[b]Falke')).toBeNull());
  });

  it('previews crew usage differences before recalculating', async () => {
    renderPage();
    const panel = region('Crewbedarf neu berechnen');
    fireEvent.click(within(panel).getByRole('button', { name: 'Vorschau' }));
    expect(await within(panel).findByText('3 → 5')).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Neu berechnen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/admin/scripts/crew-usage', {}));
  });

  it('shows errors and keeps the preview', async () => {
    apiMocks.post.mockRejectedValue(new Error('Kaputt'));
    renderPage();
    const panel = region('BB-Code-Bereinigung');
    fireEvent.click(within(panel).getByRole('button', { name: 'Vorschau' }));
    await within(panel).findByText('[b]Falke');
    fireEvent.click(within(panel).getByRole('button', { name: 'Bereinigen' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Kaputt');
    expect(within(panel).getByText('[b]Falke')).toBeTruthy();
  });
});
