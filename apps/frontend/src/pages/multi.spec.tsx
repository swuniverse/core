import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MultiPage } from './multi';
import { MultiContext } from '../components/admin/MultiReport';
import { api } from '../services/api';
vi.mock('../services/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('../components/PmLink', () => ({ PmLink: () => null }));
it('reviews a pair with a mandatory reason and no sanction', async () => {
  vi.mocked(api.get).mockResolvedValue({
    profiles: [],
    events: [],
    flows: [],
    trades: [],
    log: [],
  });
  vi.mocked(api.post).mockResolvedValue({ ok: true });
  const reload = vi.fn();
  const report = {
    ipEnabled: false,
    rules: {
      days: 30,
      seconds: 120,
      switches: 5,
      alert: 40,
      critical: 80,
      enabled: true,
      devices: true,
      economy: true,
    },
    cases: [
      {
        a: 1,
        b: 2,
        first: 'Alpha',
        second: 'Bravo',
        status: 'Offen',
        household: 'Kein',
        score: 35,
        devices: 1,
        days: 0,
        changes: 0,
        deliveries: 0,
        recipient: null,
        suppliers: 0,
        reasons: { Browser: 35 },
      },
    ],
  };
  render(
    <MemoryRouter initialEntries={['/admin/multi-accounts?pair=1-2']}>
      <MultiContext.Provider value={{ report, reload, failed: false }}>
        <MultiPage />
      </MultiContext.Provider>
    </MemoryRouter>,
  );
  await screen.findByText('Prüfverlauf und Anträge');
  fireEvent.change(screen.getByLabelText('Prüfentscheidung'), {
    target: { value: 'Unbedenklich' },
  });
  fireEvent.change(screen.getByLabelText('Interne Begründung'), {
    target: { value: 'Geprüft' },
  });
  fireEvent.click(screen.getByText('Entscheidung dokumentieren'));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/multi/admin/review', {
    a: 1,
    b: 2,
    action: 'Unbedenklich',
    note: 'Geprüft',
  });
});
it('navigates from a supply network to an individual pair', async () => {
  const base = {
    a: 1,
    first: 'Alpha',
    score: 40,
    devices: 0,
    days: 0,
    changes: 0,
    deliveries: 3,
    recipient: 1,
    suppliers: 3,
    status: 'Offen',
    household: 'Kein',
    reasons: {},
  };
  const report = {
    ipEnabled: false,
    rules: {
      days: 30,
      seconds: 120,
      switches: 5,
      alert: 40,
      critical: 80,
      enabled: true,
      devices: true,
      economy: true,
    },
    cases: ['Beta', 'Gamma', 'Delta'].map((second, i) => ({
      ...base,
      second,
      b: i + 2,
    })),
  };
  vi.mocked(api.get).mockResolvedValue({
    profiles: [],
    events: [],
    flows: [],
    trades: [],
    log: [],
  });
  render(
    <MemoryRouter>
      <MultiContext.Provider value={{ report, reload: vi.fn(), failed: false }}>
        <MultiPage />
      </MultiContext.Provider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('Netzwerke'));
  fireEvent.click(screen.getByText(/3 regelmäßige Zulieferer/));
  fireEvent.click(screen.getByText(/Gamma · 40/));
  await screen.findByText('Prüfverlauf und Anträge');
  expect(api.get).toHaveBeenCalledWith('/multi/admin/1/3?v=0');
});
