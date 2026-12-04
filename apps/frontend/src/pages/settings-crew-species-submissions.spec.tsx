import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CrewSpeciesSubmissionsSection } from './settings-crew-species-submissions';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), postForm: vi.fn(), patch: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const submission = (overrides: Record<string, unknown>) => ({
  id: 4, name: 'Ithorianer', creatorId: 7, creatorName: 'Momaw', maleRatio: 100, chance: 20, shared: false,
  factions: ['REBEL_ALLIANCE'], status: 'PENDING', rejectionReason: null, graphics: { m1: 'data:image/png;base64,AA==' },
  ...overrides,
});

describe('CrewSpeciesSubmissionsSection', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.postForm.mockReset();
    apiMocks.patch.mockReset();
  });

  it('shows status, reason and portraits; missing portraits are marked', async () => {
    apiMocks.get.mockResolvedValue([submission({ status: 'REJECTED', rejectionReason: 'Unscharf' })]);
    render(<CrewSpeciesSubmissionsSection />);
    const entry = await screen.findByRole('article', { name: 'Ithorianer' });
    expect(within(entry).getByText(/Abgelehnt/)).toBeTruthy();
    expect(within(entry).getByText('Begründung: Unscharf')).toBeTruthy();
    expect(within(entry).getByAltText('Kommandoposten Männlich').getAttribute('src')).toBe('data:image/png;base64,AA==');
    expect(within(entry).getByTitle('Taktik Männlich fehlt')).toBeTruthy();
    expect(within(entry).queryByText('Weiblich')).toBeNull();
  });

  it('submits a new species as multipart form without empty file fields', async () => {
    apiMocks.get.mockResolvedValue([]);
    apiMocks.postForm.mockResolvedValue([submission({})]);
    render(<CrewSpeciesSubmissionsSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Neue Crew-Spezies einreichen' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ithorianer' } });
    fireEvent.change(screen.getByLabelText('Männeranteil (%)'), { target: { value: '100' } });
    expect(screen.queryByLabelText('Kommandoposten Weiblich')).toBeNull();
    const file = new File([new Uint8Array([1])], 'k.png', { type: 'image/png' });
    expect(screen.getByText('0/6 Bilder gewählt')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Kommandoposten Männlich'), { target: { files: [file] } });
    expect((await screen.findByAltText('Vorschau Kommandoposten Männlich')).getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(screen.getByText('1/6 Bilder gewählt')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Einreichen' }));

    await waitFor(() => expect(apiMocks.postForm).toHaveBeenCalled());
    const [path, form] = apiMocks.postForm.mock.calls[0] as [string, FormData];
    expect(path).toBe('/user/crew-species-submissions');
    expect(form.get('name')).toBe('Ithorianer');
    expect(form.get('maleRatio')).toBe('100');
    expect(form.get('shared')).toBe('0');
    expect((form.get('m1') as File).name).toBe('k.png');
    expect(form.has('m2')).toBe(false);
    expect(await screen.findByText('Die Crew-Spezies wurde zur Freigabe eingereicht')).toBeTruthy();
  });

  it('resubmits a rejected species and releases an accepted one to all factions', async () => {
    const list = [submission({ status: 'REJECTED' }), submission({ id: 5, name: 'Rodianer', status: 'ACCEPTED' })];
    apiMocks.get.mockResolvedValue(list);
    apiMocks.postForm.mockResolvedValue(list);
    apiMocks.patch.mockResolvedValue([]);
    render(<CrewSpeciesSubmissionsSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Überarbeiten' }));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ithorianer');
    fireEvent.click(screen.getByRole('button', { name: 'Erneut einreichen' }));
    await waitFor(() => expect(apiMocks.postForm.mock.calls[0][0]).toBe('/user/crew-species-submissions/4/resubmit'));

    fireEvent.click(screen.getByRole('button', { name: 'Für alle Fraktionen freigeben' }));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/user/crew-species-submissions/5/distribution', {
        shared: true,
        factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'],
      }),
    );
  });
});
