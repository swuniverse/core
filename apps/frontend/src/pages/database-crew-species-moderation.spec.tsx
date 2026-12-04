import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CrewSpeciesModerationDto } from '@swuniverse/shared';
import { CrewSpeciesModeration } from './database-crew-species-moderation';
import { useAuthStore } from '../stores/auth.store';

const apiMocks = vi.hoisted(() => ({ post: vi.fn(), patch: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const entry = (overrides: Record<string, unknown>) => ({
  id: 4, name: 'Ithorianer', creatorId: 7, creatorName: 'Momaw', maleRatio: 100, chance: 20, shared: true,
  factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'], status: 'PENDING', rejectionReason: null, graphics: {},
  ...overrides,
});
const DATA = {
  pending: [entry({})],
  accepted: [entry({ id: 5, name: 'Rodianer', status: 'ACCEPTED' })],
  rejected: [],
} as unknown as CrewSpeciesModerationDto;

describe('CrewSpeciesModeration', () => {
  beforeEach(() => {
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    useAuthStore.setState({ user: { isAdmin: false, permissions: ['CREW_SPECIES_MODERATION'] } as never });
  });

  it('lists the three groups with creator and factions; only pending entries can be decided', () => {
    render(<CrewSpeciesModeration data={DATA} />);
    const pending = screen.getByRole('article', { name: 'Ithorianer' });
    expect(within(pending).getByText(/von Momaw \(7\)/).textContent).toContain('Rebellenallianz, Galaktisches Imperium');
    expect(within(pending).getByRole('button', { name: 'Akzeptieren' })).toBeTruthy();
    const accepted = screen.getByRole('article', { name: 'Rodianer' });
    expect(within(accepted).queryByRole('button', { name: 'Akzeptieren' })).toBeNull();
    expect(within(accepted).queryByLabelText('Name von Rodianer')).toBeNull();
    expect(screen.getByText('Keine Einträge')).toBeTruthy();
  });

  it('rejects with a reason and shows the returned lists', async () => {
    apiMocks.post.mockResolvedValue({ pending: [], accepted: [], rejected: [entry({ status: 'REJECTED', rejectionReason: 'Unscharf' })] });
    render(<CrewSpeciesModeration data={DATA} />);
    fireEvent.change(screen.getByLabelText('Ablehnungsgrund für Ithorianer'), { target: { value: 'Unscharf' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ablehnen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/database/crew-species-moderation/4/decision', { decision: 'reject', reason: 'Unscharf' }),
    );
    expect(await screen.findByText('Begründung: Unscharf')).toBeTruthy();
  });

  it('lets admins edit accepted entries including values', async () => {
    useAuthStore.setState({ user: { isAdmin: true, permissions: [] } as never });
    apiMocks.patch.mockResolvedValue(DATA);
    render(<CrewSpeciesModeration data={DATA} />);
    const accepted = screen.getByRole('article', { name: 'Rodianer' });
    fireEvent.click(within(accepted).getByRole('button', { name: 'Speichern' }));
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/database/crew-species-moderation/5', {
        name: 'Rodianer', maleRatio: '100', chance: '20', shared: true, factions: ['REBEL_ALLIANCE', 'GALACTIC_EMPIRE'],
      }),
    );
  });
});
