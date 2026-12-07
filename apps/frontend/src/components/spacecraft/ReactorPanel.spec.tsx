import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ReactorPanel } from './ReactorPanel';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const props = {
  shipId: 2,
  warpdrive: 5,
  warpdriveMax: 20,
  battery: 3,
  batteryMax: 10,
  reactorFuel: 4,
  reactorFuelMax: 12,
  reactorWarpSplit: 30,
  reactorAutoCarryOver: false,
  hyperdriveActive: true,
  inSystem: false,
  canTransferReactorCharge: true,
  onUpdate: vi.fn(),
};

describe('ReactorPanel', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.get.mockResolvedValue({
      epsProduction: 8,
      warpProduction: 2,
      effectiveEpsProduction: 8,
      effectiveWarpProduction: 2,
    });
    props.onUpdate.mockReset();
  });

  it('shows authoritative compact reactor controls', async () => {
    render(<ReactorPanel {...props} />);
    expect(
      screen.getByRole('heading', { name: /Reaktor \+ Antrieb/ }),
    ).toBeTruthy();
    expect(
      document.querySelector('[src="/assets/buttons/warpk.png"]'),
    ).toBeTruthy();
    expect(
      document.querySelector('[src="/assets/buttons/battp2.png"]'),
    ).toBeTruthy();
    expect(
      document.querySelector('[src="/assets/buttons/transfer.png"]'),
    ).toBeTruthy();
    await waitFor(() => expect(screen.getByText('2')).toBeTruthy());
    expect(screen.getByText('+8')).toBeTruthy();
    expect(
      screen.getByRole('checkbox', {
        name: 'Überschüssige Energie übertragen',
      }),
    ).toBeTruthy();

    expect(
      screen.getByRole('button', { name: 'Hyperantrieb deaktivieren' }),
    ).toBeTruthy();
    expect(screen.getByText('Ersatzbatterie 3 / 10')).toBeTruthy();
  });

  it('toggles the hyperdrive with the STU warp icons', async () => {
    apiMocks.patch.mockResolvedValue({});
    render(<ReactorPanel {...props} hyperdriveActive={false} />);
    const toggle = screen.getByRole('button', { name: 'Hyperantrieb aktivieren' });
    expect(toggle.querySelector('img')?.getAttribute('src')).toBe('/assets/buttons/warp2.png');
    fireEvent.mouseEnter(toggle);
    expect(toggle.querySelector('img')?.getAttribute('src')).toBe('/assets/buttons/warp1.png');
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/systems/WARPDRIVE', {
        active: true,
      }),
    );
  });

  it('colours the reactor load like STU', () => {
    const { rerender } = render(<ReactorPanel {...props} reactorOutput={5} />);
    expect(screen.getByText('4/12').className).toContain('text-red-500');
    rerender(<ReactorPanel {...props} reactorFuel={3} reactorOutput={1} />);
    expect(screen.getByText('3/12').className).toContain('text-yellow-400');
    rerender(<ReactorPanel {...props} reactorFuel={10} reactorOutput={1} />);
    expect(screen.getByText('10/12').className).toContain('text-swu-primary');
  });

  it('hides hyperdrive controls inside a star system', () => {
    render(<ReactorPanel {...props} inSystem />);
    expect(
      screen.queryByRole('button', { name: 'Hyperantrieb deaktivieren' }),
    ).toBeNull();
  });

  it('sends clamped split changes and rolls back after failure', async () => {
    vi.useFakeTimers();
    apiMocks.patch.mockImplementation(async () => {
      throw new Error('Verteilung blockiert');
    });
    render(<ReactorPanel {...props} />);
    fireEvent.change(screen.getByLabelText('Reaktorverteilung EPS-Anteil'), {
      target: { value: '25' },
    });
    expect(
      (
        screen.getByLabelText(
          'Reaktorverteilung EPS-Anteil',
        ) as HTMLInputElement
      ).value,
    ).toBe('25');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(apiMocks.patch).toHaveBeenCalledWith(
      '/spacecraft/2/reactor-distribution',
      { warpSplit: 25, autoCarryOver: false },
    );
    expect(screen.getByRole('alert').textContent).toContain(
      'Verteilung blockiert',
    );
    expect(
      (
        screen.getByLabelText(
          'Reaktorverteilung EPS-Anteil',
        ) as HTMLInputElement
      ).value,
    ).toBe('30');
    vi.useRealTimers();
  });

  it('persists automatic energy transfer with the current split', async () => {
    apiMocks.patch.mockResolvedValue({
      reactorWarpSplit: 30,
      reactorAutoCarryOver: true,
    });
    render(<ReactorPanel {...props} />);

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Überschüssige Energie übertragen',
      }),
    );

    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/reactor-distribution',
        { warpSplit: 30, autoCarryOver: true },
      ),
    );
  });

  it('uses explicit amount and MAX engineering endpoints', async () => {
    apiMocks.post.mockResolvedValue({ transferred: 2 });
    render(<ReactorPanel {...props} />);
    fireEvent.change(screen.getByLabelText('Reaktor laden Menge'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'aufladen' }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/reactor/load', {
        amount: 2,
      }),
    );
    const maxButtons = screen.getAllByRole('button', { name: 'max' });
    fireEvent.click(maxButtons[1]);
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/spacecraft/2/battery/discharge',
        { amount: 'MAX' },
      ),
    );
  });

  it('loads transfer targets and sends selected reactor charges together', async () => {
    apiMocks.get.mockImplementation(async (path: string) =>
      path.endsWith('/reactor-transfer-targets')
        ? [
            { shipId: 3, name: 'Gamma', reactorFuel: 2, reactorFuelMax: 10 },
            { shipId: 4, name: 'Delta', reactorFuel: 0, reactorFuelMax: 5 },
          ]
        : {
            epsProduction: 8,
            warpProduction: 2,
            effectiveEpsProduction: 8,
            effectiveWarpProduction: 2,
          },
    );
    apiMocks.post.mockResolvedValue({ transferred: 9 });
    render(<ReactorPanel {...props} />);

    fireEvent.click(
      screen.getByRole('button', { name: 'Reaktorladung übertragen' }),
    );
    fireEvent.change(await screen.findByLabelText('Gamma Transfermenge'), {
      target: { value: '4' },
    });
    fireEvent.change(screen.getByLabelText('Delta Transfermenge'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer ausführen' }));

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/spacecraft/2/reactor-charge/transfer',
        {
          transfers: [
            { targetShipId: 3, amount: 4 },
            { targetShipId: 4, amount: 5 },
          ],
        },
      ),
    );
  });

  it('reports reactor loading failures and clears pending state', async () => {
    apiMocks.post.mockImplementation(async () => {
      throw new Error('Reaktor offline');
    });
    render(<ReactorPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'aufladen' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Reaktor offline',
    );
    // The toast appears in catch, the pending state clears in finally with a later render.
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'aufladen' }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('shows only the STU blocks the ship has: reactor, warp drive, battery', () => {
    const { unmount } = render(
      <ReactorPanel {...props} hasWarpdrive={false} batteryMax={0} />,
    );
    expect(document.querySelector('[src="/assets/buttons/fusrkt.png"]')).toBeTruthy();
    expect(document.querySelector('[src="/assets/buttons/warpk.png"]')).toBeNull();
    expect(document.querySelector('[src="/assets/buttons/battp2.png"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Hyperantrieb/ })).toBeNull();
    expect(screen.queryByText(/Ersatzbatterie/)).toBeNull();
    unmount();

    const { container } = render(
      <ReactorPanel {...props} hasReactor={false} hasWarpdrive={false} batteryMax={0} />,
    );
    expect(container.innerHTML).toBe('');
  });
  describe('STU "Flotte" checkboxes for the fleet leader', () => {
    const fleetMembers = [
      { id: 2, name: 'Defiant' },
      { id: 5, name: 'Antares' },
    ];

    it('offers no fleet checkbox without fleet members', () => {
      render(<ReactorPanel {...props} />);
      expect(screen.queryByRole('checkbox', { name: /^Flottenbefehl/ })).toBeNull();
    });

    it('loads every reactor of the fleet and lists per-ship failures', async () => {
      apiMocks.post.mockImplementation((path: string) =>
        path.startsWith('/spacecraft/5/')
          ? Promise.reject(new Error('Nicht genügend Crew vorhanden'))
          : Promise.resolve({ transferred: 1 }),
      );
      render(<ReactorPanel {...props} fleetMembers={fleetMembers} />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Flottenbefehl Reaktor aufladen' }));
      fireEvent.click(screen.getByRole('button', { name: 'aufladen' }));

      const status = await screen.findByRole('status');
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/reactor/load', { amount: 1 });
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/5/reactor/load', { amount: 1 });
      expect(status.textContent).toContain('Flottenbefehl ausgeführt: Aufladung des Reaktors');
      expect(status.textContent).toContain('Antares: Nicht genügend Crew vorhanden');
    });

    it('discharges every battery of the fleet', async () => {
      apiMocks.post.mockResolvedValue({ transferred: 1 });
      render(<ReactorPanel {...props} fleetMembers={fleetMembers} />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Flottenbefehl Ersatzbatterie entladen' }));
      fireEvent.click(screen.getByRole('button', { name: 'entladen' }));

      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/5/battery/discharge', { amount: 1 }),
      );
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/battery/discharge', { amount: 1 });
    });

    it('applies the reactor split to every ship of the fleet', async () => {
      apiMocks.patch.mockResolvedValue({ reactorWarpSplit: 30, reactorAutoCarryOver: true });
      render(<ReactorPanel {...props} fleetMembers={fleetMembers} />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Flottenbefehl Reaktorverteilung' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Überschüssige Energie übertragen' }));

      await waitFor(() =>
        expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/5/reactor-distribution', {
          warpSplit: 30,
          autoCarryOver: true,
        }),
      );
      expect(apiMocks.patch).toHaveBeenCalledWith('/spacecraft/2/reactor-distribution', {
        warpSplit: 30,
        autoCarryOver: true,
      });
    });
  });
});
