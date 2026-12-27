import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type * as ApiModule from '../services/api';
import { AdminTranslationsPage } from './admin-translations';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});

const PATH = '/admin/game-data/translations/en';

async function renderPage() {
  render(<MemoryRouter><AdminTranslationsPage /></MemoryRouter>);
  await screen.findByText('Nahrung');
}
const entry = (source: string) => within(screen.getByText(source).closest('li') as HTMLElement);

describe('AdminTranslationsPage', () => {
  beforeEach(() => {
    apiMocks.get.mockResolvedValue([
      { source: 'Nahrung', area: 'Waren', text: 'Food' },
      { source: 'Neue Ware', area: 'Waren', text: null },
      { source: 'Cantina', area: 'Gebäude', text: 'Cantina' },
    ]);
    apiMocks.put.mockImplementation(async (_path: string, body: { source: string; text: string }) => ({
      source: body.source, area: 'Waren', text: body.text || null,
    }));
  });

  it('finds missing texts, by area and in both languages', async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText('Nur fehlende (1)'));
    expect(screen.queryByText('Nahrung')).toBeNull();
    expect(screen.getByText('Neue Ware')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Nur fehlende (1)'));

    fireEvent.change(screen.getByLabelText('Suche'), { target: { value: 'food' } });
    await waitFor(() => expect(screen.queryByText('Neue Ware')).toBeNull());
    expect(screen.getByText('Nahrung')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Suche'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Bereich'), { target: { value: 'Gebäude' } });
    await waitFor(() => expect(screen.getByText('1 von 3 Texten')).toBeTruthy());
  });

  it('saves a missing translation', async () => {
    await renderPage();
    const save = entry('Neue Ware').getByRole('button', { name: 'Speichern' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Englisch für Neue Ware'), { target: { value: 'New Good' } });
    fireEvent.click(save);
    expect(await screen.findByText('Übersetzung gespeichert.')).toBeTruthy();
    expect(apiMocks.put).toHaveBeenCalledWith(PATH, { source: 'Neue Ware', text: 'New Good' });
    expect(screen.getByLabelText('Nur fehlende (0)')).toBeTruthy();
  });

  it('keeps the text and shows the reason when saving fails', async () => {
    apiMocks.put.mockRejectedValue(new Error('Kein Netz'));
    await renderPage();
    fireEvent.change(screen.getByLabelText('Englisch für Nahrung'), { target: { value: 'Rations' } });
    fireEvent.click(entry('Nahrung').getByRole('button', { name: 'Speichern' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Kein Netz');
    expect((screen.getByLabelText('Englisch für Nahrung') as HTMLTextAreaElement).value).toBe('Rations');
  });
});
