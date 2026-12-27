import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { SpacecraftEnergyFlowDto } from '@swuniverse/shared';
import { ReactorPanel } from './ReactorPanel';
import { useReactorDistribution } from './useReactorDistribution';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));
vi.mock('../../services/api', () => ({ api: apiMocks }));

const props = {
  shipId: 2,
  battery: 3,
  batteryMax: 10,
  reactorFuel: 4,
  reactorFuelMax: 12,
  hyperdriveActive: true,
  inSystem: false,
  onUpdate: vi.fn(),
};

const baseFlow: SpacecraftEnergyFlowDto = {
  energy: { current: 2, max: 30 },
  warpdrive: { current: 18, max: 20 },
  battery: { current: 3, max: 10 },
  reactorFuel: { current: 10, max: 12, commodityId: 5 },
  reactorOutput: 10,
  reactorWarpSplit: 30,
  reactorAutoCarryOver: false,
  flightCost: 1,
  totalSystemConsumption: 7,
  epsProduction: 8,
  warpProduction: 2,
  effectiveWarpProduction: 2,
  effectiveEpsProduction: 1,
  reactorUsage: 10,
  netEps: 1,
  systems: [],
};

const getFlow = vi.fn();
const ownShip = { id: props.shipId, reactorWarpSplit: 30, reactorAutoCarryOver: false };
function TestReactorPanel(input: Omit<Parameters<typeof ReactorPanel>[0], 'distribution'>) {
  const distribution = useReactorDistribution(ownShip);
  return <ReactorPanel {...input} distribution={distribution} />;
}

function pointer(target: HTMLElement | Window, type: string, pointerType = 'mouse') {
  fireEvent(target, Object.assign(new MouseEvent(type, { bubbles: true }), { pointerId: 1, pointerType }));
}

describe('ReactorPanel', () => {
  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    getFlow.mockReset().mockResolvedValue(baseFlow);
    apiMocks.get.mockImplementation((path: string) =>
      path.endsWith('/energy-flow') ? getFlow() : Promise.resolve([]),
    );
    props.onUpdate.mockReset();
  });

  it('shows authoritative compact reactor controls', async () => {
    render(<TestReactorPanel {...props} />);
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
    await waitFor(() => expect(screen.getByText('+2')).toBeTruthy());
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
    render(<TestReactorPanel {...props} hyperdriveActive={false} />);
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

  it('colours the reactor load like STU', async () => {
    const { rerender } = render(<TestReactorPanel {...props} reactorOutput={5} />);
    await screen.findByText('+2');
    expect(screen.getByText('4/12').className).toContain('text-red-500');
    rerender(<TestReactorPanel {...props} reactorFuel={3} reactorOutput={1} />);
    expect(screen.getByText('3/12').className).toContain('text-yellow-400');
    rerender(<TestReactorPanel {...props} reactorFuel={10} reactorOutput={1} />);
    expect(screen.getByText('10/12').className).toContain('text-swu-primary');
  });

  it('hides hyperdrive controls inside a star system', async () => {
    render(<TestReactorPanel {...props} inSystem />);
    await screen.findByText('+2');
    expect(
      screen.queryByRole('button', { name: 'Hyperantrieb deaktivieren' }),
    ).toBeNull();
  });

  it('saves keyboard changes and rolls back after failure', async () => {
    vi.useFakeTimers();
    apiMocks.patch.mockImplementation(async () => {
      throw new Error('Verteilung blockiert');
    });
    render(<TestReactorPanel {...props} />);
    fireEvent.change(screen.getByLabelText('Reaktorverteilung Energie-Anteil'), {
      target: { value: '25' },
    });
    expect(
      (
        screen.getByLabelText(
          'Reaktorverteilung Energie-Anteil',
        ) as HTMLInputElement
      ).value,
    ).toBe('25');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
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
          'Reaktorverteilung Energie-Anteil',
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
    render(<TestReactorPanel {...props} />);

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

  it.each(['mouse', 'touch'])('only persists a %s drag on release, even after a pause', async (kind) => {
    vi.useFakeTimers();
    getFlow.mockResolvedValueOnce(baseFlow).mockResolvedValue({ ...baseFlow, reactorWarpSplit: 100 });
    apiMocks.patch.mockResolvedValue({ reactorWarpSplit: 100, reactorAutoCarryOver: false });
    render(<TestReactorPanel {...props} />);
    await act(async () => Promise.resolve());
    const slider = screen.getByRole<HTMLInputElement>('slider');
    pointer(slider, 'pointerdown', kind);
    fireEvent.change(slider, { target: { value: '75' } });
    await act(async () => vi.advanceTimersByTimeAsync(400));
    expect(apiMocks.patch).not.toHaveBeenCalled();
    expect(screen.getByText('+9')).toBeTruthy();
    fireEvent.change(slider, { target: { value: '100' } });
    expect(screen.getByText('+10')).toBeTruthy();
    pointer(window, 'pointerup', kind);
    await act(async () => vi.advanceTimersByTimeAsync(400));
    expect(apiMocks.patch).toHaveBeenCalledExactlyOnceWith('/spacecraft/2/reactor-distribution', {
      warpSplit: 100, autoCarryOver: false,
    });
    expect(apiMocks.get.mock.calls.filter(([path]) => path.endsWith('/energy-flow'))).toHaveLength(2);
    expect(props.onUpdate).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('keeps the newer intent visible and serializes releases across a slow response', async () => {
    let finishFirst!: (result: unknown) => void;
    apiMocks.patch.mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockResolvedValueOnce({ reactorWarpSplit: 80, reactorAutoCarryOver: false });
    render(<TestReactorPanel {...props} />);
    await waitFor(() => expect(screen.getByText('+2')).toBeTruthy());
    const slider = screen.getByRole<HTMLInputElement>('slider');
    function releaseAt(value: string) {
      pointer(slider, 'pointerdown');
      fireEvent.change(slider, { target: { value } });
      pointer(window, 'pointerup');
    }
    releaseAt('50');
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledTimes(1));
    expect(slider.disabled).toBe(false);
    releaseAt('80');
    expect(slider.value).toBe('80');
    expect(apiMocks.patch).toHaveBeenCalledTimes(1);
    getFlow.mockResolvedValue({ ...baseFlow, reactorWarpSplit: 80 });
    await act(async () => finishFirst({ reactorWarpSplit: 50, reactorAutoCarryOver: false }));
    expect(apiMocks.patch.mock.calls.map(([, body]) => body.warpSplit)).toEqual([50, 80]);
    expect(slider.value).toBe('80');
  });

  it('discards a cancelled touch preview and skips a gesture ending at the original value', async () => {
    render(<TestReactorPanel {...props} />);
    await waitFor(() => expect(screen.getByText('+2')).toBeTruthy());
    const slider = screen.getByRole<HTMLInputElement>('slider');
    pointer(slider, 'pointerdown', 'touch');
    fireEvent.change(slider, { target: { value: '80' } });
    pointer(window, 'pointercancel', 'touch');
    expect(slider.value).toBe('30');
    pointer(slider, 'pointerdown');
    fireEvent.change(slider, { target: { value: '80' } });
    fireEvent.change(slider, { target: { value: '30' } });
    pointer(window, 'pointerup');
    await act(async () => Promise.resolve());
    expect(apiMocks.patch).not.toHaveBeenCalled();
  });

  it('uses explicit amount and MAX engineering endpoints', async () => {
    apiMocks.post.mockResolvedValue({ transferred: 2 });
    render(<TestReactorPanel {...props} />);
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

  it('reports reactor loading failures and clears pending state', async () => {
    apiMocks.post.mockImplementation(async () => {
      throw new Error('Reaktor offline');
    });
    render(<TestReactorPanel {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'aufladen' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Reaktor offline',
    );
    // The toast appears in catch, the pending state clears in finally with a later render.
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'aufladen' }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('shows only the STU blocks the ship has: reactor, warp drive, battery', async () => {
    const { unmount } = render(
      <TestReactorPanel {...props} hasWarpdrive={false} batteryMax={0} />,
    );
    expect(document.querySelector('[src="/assets/buttons/fusrkt.png"]')).toBeTruthy();
    expect(document.querySelector('[src="/assets/buttons/warpk.png"]')).toBeNull();
    expect(document.querySelector('[src="/assets/buttons/battp2.png"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Hyperantrieb/ })).toBeNull();
    expect(screen.queryByText(/Ersatzbatterie/)).toBeNull();
    unmount();

    const { container } = render(
      <TestReactorPanel {...props} hasReactor={false} hasWarpdrive={false} batteryMax={0} />,
    );
    await act(async () => Promise.resolve());
    expect(container.innerHTML).toBe('');
  });
  it('toggles the station battery reload in the battery box (STU control_right "reload")', async () => {
    apiMocks.post.mockResolvedValue({
      reloadBattery: true,
      message: 'Die automatische Ladung der Ersatzbatterie ist nun aktiv',
    });
    render(<TestReactorPanel {...props} reloadBattery={false} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /reload/ }));
    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/battery-reload', { enabled: true }),
    );
    expect(await screen.findByText(/nun aktiv/)).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: /reload/ }) as HTMLInputElement).checked).toBe(true);
  });

  it('offers no reload switch on a ship', () => {
    render(<TestReactorPanel {...props} />);
    expect(screen.queryByRole('checkbox', { name: /reload/ })).toBeNull();
  });

  describe('STU "Flotte" checkboxes for the fleet leader', () => {
    const fleetMembers = [
      { id: 2, name: 'Defiant' },
      { id: 5, name: 'Antares' },
    ];

    it('offers no fleet checkbox without fleet members', async () => {
      render(<TestReactorPanel {...props} />);
      await screen.findByText('+2');
      expect(screen.queryByRole('checkbox', { name: /^Flottenbefehl/ })).toBeNull();
    });

    it('loads every reactor of the fleet and lists per-ship failures', async () => {
      apiMocks.post.mockImplementation((path: string) =>
        path.startsWith('/spacecraft/5/')
          ? Promise.reject(new Error('Nicht genügend Crew vorhanden'))
          : Promise.resolve({ transferred: 1 }),
      );
      render(<TestReactorPanel {...props} fleetMembers={fleetMembers} />);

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
      render(<TestReactorPanel {...props} fleetMembers={fleetMembers} />);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Flottenbefehl Ersatzbatterie entladen' }));
      fireEvent.click(screen.getByRole('button', { name: 'entladen' }));

      await waitFor(() =>
        expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/5/battery/discharge', { amount: 1 }),
      );
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/battery/discharge', { amount: 1 });
    });

    it('applies the reactor split to every ship of the fleet', async () => {
      apiMocks.patch.mockResolvedValue({ reactorWarpSplit: 30, reactorAutoCarryOver: true });
      render(<TestReactorPanel {...props} fleetMembers={fleetMembers} />);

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
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('reports fleet failures once without rolling back a successful leader', async () => {
      getFlow.mockResolvedValueOnce(baseFlow).mockResolvedValue({ ...baseFlow, reactorAutoCarryOver: true });
      apiMocks.patch.mockResolvedValueOnce({ reactorWarpSplit: 30, reactorAutoCarryOver: true })
        .mockRejectedValueOnce(new Error('Reaktor offline'))
        .mockRejectedValueOnce(new Error('Schiff fehlt'));
      render(<TestReactorPanel {...props} fleetMembers={[...fleetMembers, { id: 8, name: 'Sirius' }]} />);
      await waitFor(() => expect(screen.getByText('+2')).toBeTruthy());
      fireEvent.click(screen.getByRole('checkbox', { name: 'Flottenbefehl Reaktorverteilung' }));
      const carryOver = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Überschüssige Energie übertragen' });
      fireEvent.click(carryOver);
      const message = await screen.findByRole('alert');
      expect(message.textContent).toContain('Antares: Reaktor offline');
      expect(message.textContent).toContain('Sirius: Schiff fehlt');
      expect(carryOver.checked).toBe(true);
      expect(screen.queryByRole('status')).toBeNull();
    });
  });
});

describe('ReactorPanel booster and navicomputer', () => {
  beforeEach(() => {
    apiMocks.get.mockReset().mockImplementation((path: string) =>
      Promise.resolve(path.endsWith('/energy-flow') ? baseFlow : []),
    );
    apiMocks.post.mockReset().mockResolvedValue({});
    props.onUpdate.mockReset();
  });

  it('triggers the hyperdrive booster below the warp rows (STU WARPDRIVE_BOOSTER)', async () => {
    render(<TestReactorPanel {...props} hyperdriveBooster={{ active: true, cooldown: 0 }} />);
    const button = screen.getByRole('button', { name: 'Hyperantriebs-Notladung auslösen' });
    const toggle = screen.getByRole('button', { name: /Hyperantrieb deaktivieren/ });
    expect(toggle.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(props.onUpdate).toHaveBeenCalled());
    expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/hyperdrive-boost', {});
  });

  it('shows the booster cooldown instead of the button', () => {
    render(
      <TestReactorPanel
        {...props}
        hyperdriveBooster={{ active: false, cooldown: Date.now() + 60_000 }}
      />,
    );
    expect(screen.queryByRole('button', { name: /Notladung/ })).toBeNull();
    expect(screen.getByText(/Notladung hat Cooldown bis/)).toBeTruthy();
  });

  it('renders the navicomputer jump as the last reactor row (STU TRANSWARP_COIL)', () => {
    render(
      <TestReactorPanel
        {...props}
        hyperdriveBooster={{ active: true, cooldown: 0 }}
        navicomputer={{ onJump: vi.fn() }}
      />,
    );
    const form = screen.getByRole('form', { name: 'Navicomputer-Sprung' });
    const booster = screen.getByRole('button', { name: 'Hyperantriebs-Notladung auslösen' });
    expect(booster.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(form.closest('div.divide-y')?.lastElementChild?.contains(form)).toBe(true);
  });
});
