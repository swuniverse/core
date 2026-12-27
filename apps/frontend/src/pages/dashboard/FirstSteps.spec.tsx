import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { FirstStepDto } from '@swuniverse/shared';
import { setCatalog } from '../../lib/server-text';
import { FirstSteps } from './FirstSteps';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../services/api', () => ({ api }));
vi.mock('../../hooks/use-socket', () => ({ useSocket: vi.fn() }));

const steps: FirstStepDto[] = [
  { key: 'BUILD', completed: true, href: '/colonies?selected=5' },
  { key: 'FOOD', completed: false, href: '/research?focus=1', name: 'Aqua-Zuchtfarm' },
  { key: 'FLY', completed: false, href: '/spacecraft' },
];
const show = () => render(<MemoryRouter><FirstSteps /></MemoryRouter>);

describe('FirstSteps', () => {
  it('links open steps and explains only the next one', async () => {
    api.get.mockResolvedValue(steps);
    show();
    expect((await screen.findByRole('link', { name: /Erforsche: Aqua-Zuchtfarm/ })).getAttribute('href')).toBe('/research?focus=1');
    expect(screen.getByText('1 von 3')).toBeTruthy();
    expect(screen.getByText(/Damit nutzt du Wasserfelder/)).toBeTruthy();
    expect(screen.queryByText(/Es wartet im Orbit/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Baue dein erstes Gebäude/ })).toBeNull();
  });

  it('shows building names from the catalog translation', async () => {
    setCatalog('de', { 'Aqua-Zuchtfarm': 'Aqua Breeding Farm' });
    api.get.mockResolvedValue(steps);
    show();
    expect(await screen.findByRole('link', { name: /Aqua Breeding Farm/ })).toBeTruthy();
    setCatalog('de', {});
  });

  it.each([null, steps.map((step) => ({ ...step, completed: true }))])(
    'shows nothing when tutorials are off or all is done',
    async (value) => {
      api.get.mockReset().mockResolvedValue(value);
      const { container } = show();
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/tutorial/first-steps'));
      expect(container.innerHTML).toBe('');
    },
  );
});
