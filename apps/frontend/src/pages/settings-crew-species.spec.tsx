import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SettingsPage } from './settings';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const species = (id: number, name: string, chance: number | null, share: number | null, creatorName: string | null = null) => ({
  id, name, standard: creatorName === null, creatorName, maleRatio: 50, chance, share, portraits: [] as string[],
});
const LIST = [species(1, 'Mensch', 50, 83.3), species(2, 'Duros', 10, 16.7), species(9, 'Ithorianer', null, null, 'Momaw')];

describe('SettingsPage crew species', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockImplementation(async (path: string) =>
      path === '/user/crew-species' ? LIST : path.startsWith('/user/crew-') ? [] : {},
    );
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.delete.mockReset();
  });

  const open = async () => {
    render(<MemoryRouter><SettingsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Gameplay' }));
    return (await screen.findByLabelText('Zufallsrate für Mensch')) as HTMLInputElement;
  };

  it('lists selected species with chance and share, others with creator and select button', async () => {
    const human = await open();
    expect(human.value).toBe('50');
    expect(screen.getByText('83.3 %')).toBeTruthy();
    expect(screen.getByText('von Momaw')).toBeTruthy();
    expect(screen.queryByLabelText('Zufallsrate für Ithorianer')).toBeNull();
  });

  it('saves a chance, selects and removes species', async () => {
    apiMocks.patch.mockResolvedValue([species(1, 'Mensch', 90, 90), species(2, 'Duros', 10, 10)]);
    apiMocks.post.mockResolvedValue(LIST);
    apiMocks.delete.mockResolvedValue([species(1, 'Mensch', 50, 100)]);
    const human = await open();

    fireEvent.change(human, { target: { value: '90' } });
    fireEvent.click(within(human.closest('tr')!).getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledWith('/user/crew-species/1', { chance: 90 }));
    expect(await screen.findByText('Die Zufallsrate wurde gespeichert')).toBeTruthy();
    expect(screen.getByText('90 %')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Duros abwählen' }));
    await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/user/crew-species/2'));
    expect(await screen.findByText('100 %')).toBeTruthy();
  });

  it('shows the server error', async () => {
    apiMocks.delete.mockRejectedValue(new Error('Es muss mindestens eine Crew-Spezies ausgewählt bleiben'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Mensch abwählen' }));
    expect((await screen.findByRole('alert')).textContent).toContain('mindestens eine Crew-Spezies');
  });

  it('selects a species', async () => {
    apiMocks.post.mockResolvedValue([...LIST.slice(0, 2), species(9, 'Ithorianer', 20, 25, 'Momaw')]);
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Auswählen' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/user/crew-species/9', {}));
    expect(await screen.findByLabelText('Zufallsrate für Ithorianer')).toBeTruthy();
  });
});
