import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ShipHeaderTable } from './ShipHeaderTable';
import { ApiError } from '../../services/api';
import type * as ApiModule from '../../services/api';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof ApiModule>();
  return { ...actual, api: apiMocks };
});
vi.mock('../../lib/assets', () => ({ shipImage: () => '/ship.png' }));

const ship = {
  id: 2,
  name: 'Falke',
  shipClassId: 7,
  shipClassName: 'Korvette',
  status: 'IDLE',
  alertState: 'GREEN',
  hull: 90,
  hullMax: 100,
  shields: 40,
  shieldsMax: 50,
  shieldRegeneration: 4,
  energy: 70,
  energyMax: 100,
  reactorOutput: 12,
  warpdrive: 8,
  warpdriveMax: 20,
  battery: 5,
  batteryMax: 10,
  warpSpeed: 2,
  crew: 4,
  crewRequired: 2,
  crewMax: 8,
  location: { scope: 'SYSTEM' as const, systemId: 9, x: 12, y: 13 },
};

describe('ShipHeaderTable', () => {
  beforeEach(() => {
    apiMocks.get.mockReset();
    apiMocks.put.mockReset();
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.delete.mockReset();
    apiMocks.get.mockResolvedValue({ targets: [], engineers: 0, cost: 0, durationSeconds: 10800, activeRepair: null });
    apiMocks.put.mockResolvedValue({});
    apiMocks.post.mockResolvedValue({});
    apiMocks.patch.mockResolvedValue({});
    apiMocks.delete.mockResolvedValue({});
  });

  it('renders authoritative summary values and renames the ship', async () => {
    const onUpdate = vi.fn();
    const onInfo = vi.fn();
    const onEnergy = vi.fn();
    render(
      <ShipHeaderTable
        ship={ship}
        onUpdate={onUpdate}
        onSelfDestruct={vi.fn()}
        onInfo={onInfo}
        onEnergy={onEnergy}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{
          SHIELDS: { active: true, integrity: 100 },
          WARPDRIVE: { active: false, integrity: 100 },
          COMPUTER: { active: true, integrity: 100 },
        }}
      />,
    );

    expect(screen.getByText('Korvette')).toBeTruthy();
    expect(screen.getAllByText('90/100').length).toBeGreaterThan(0);
    expect(screen.getAllByText('8/20').length).toBeGreaterThan(0);
    expect(screen.getAllByText('4 (2,8)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('40/50 +4')[0].className).toContain(
      'text-cyan-400',
    );
    expect(screen.queryByText('Warp')).toBeNull();
    expect(
      screen
        .getAllByAltText('')
        .some(
          (image) => image.getAttribute('src') === '/assets/buttons/crew.png',
        ),
    ).toBe(true);
    expect(
      screen.getAllByRole('button', { name: 'Aktualisieren' }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Andocken/ })).toBeNull();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Schiffsinformationen anzeigen' })[0],
    );
    expect(onInfo).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Energie' }));
    expect(onEnergy).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Alarmstufe ändern' }));
    expect(
      screen.getByRole('dialog', { name: 'Alarmstufe ändern' }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Energieverbrauch minimieren' })[0],
    );
    await waitFor(() =>
      expect(apiMocks.patch).toHaveBeenCalledWith(
        '/spacecraft/2/operating-mode',
        { operatingMode: 'STANDBY' },
      ),
    );
    const names = screen.getAllByLabelText('Schiffsname');
    fireEvent.change(names[0], { target: { value: '  Neuer Falke  ' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Ändern' })[0]);

    await waitFor(() =>
      expect(apiMocks.put).toHaveBeenCalledWith('/spacecraft/2', {
        name: 'Neuer Falke',
      }),
    );
    expect(onUpdate).toHaveBeenCalled();
  });

  it('shows shield regeneration, EPS flow, and crew readiness in the compact header', async () => {
    const energyFlow = {
      energy: { current: 70, max: 100 },
      warpdrive: { current: 8, max: 20 },
      battery: { current: 5, max: 10 },
      reactorFuel: { current: 30, max: 50, commodityId: 5 },
      reactorOutput: 20,
      reactorWarpSplit: 100,
      reactorAutoCarryOver: false,
      flightCost: 1,
      epsProduction: 12,
      warpProduction: 0,
      effectiveEpsProduction: 9,
      effectiveWarpProduction: 0,
      reactorUsage: 12,
      totalSystemConsumption: 3,
      netEps: 9,
      systems: [],
    };
    const onEnergy = vi.fn();

    render(
      <ShipHeaderTable
        ship={ship}
        energyFlow={energyFlow}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={onEnergy}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{ SHIELDS: { active: false, integrity: 100 } }}
      />,
    );

    expect(await screen.findAllByText('70/100 +9 (3/12)')).toHaveLength(2);
    expect(screen.getAllByText('40/50 +4')).toHaveLength(2);
    expect(screen.getAllByText('4 (2,8)')).toHaveLength(2);
    expect(screen.getAllByText('4 (2,8)')[0].className).toContain(
      'text-green-400',
    );
    fireEvent.mouseEnter(screen.getAllByText('Schilde')[0]);
    expect(
      await screen.findByText(
        'Kostenlose Schildregeneration alle 15 Minuten, wenn alle Voraussetzungen erfüllt sind: aufgerundet 10 % der maximalen Schilde, begrenzt auf die fehlenden Schilde.',
      ),
    ).toBeTruthy();
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'Energie' })[0]);
    expect(
      await screen.findByText(
        'Aktuell/Maximum, +Zuwachs, (Systemverbrauch/Reaktorbedarf)',
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Energie' })[0]);
    expect(onEnergy).toHaveBeenCalledOnce();
  });

  it('uses the server rate and hides regeneration when the provided rate is zero', () => {
    apiMocks.get.mockImplementation(() => new Promise(() => undefined));
    render(
      <ShipHeaderTable
        ship={{ ...ship, shieldRegeneration: 0 }}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );

    expect(screen.getAllByText('40/50')).toHaveLength(2);
    expect(screen.queryByText('40/50 +5')).toBeNull();
  });

  it('marks an understaffed crew in red', async () => {
    render(
      <ShipHeaderTable
        ship={{ ...ship, crew: 1 }}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );

    expect(screen.getAllByText('1 (2,8)')[0].className).toContain('text-red-400');
  });

  it('opens repair options and starts a repair', async () => {
    apiMocks.get.mockResolvedValue({
      targets: [{ type: 'MODULE', moduleId: 5, label: 'SENSOR', integrity: 10 }],
      engineers: 2,
      cost: 4,
      durationSeconds: 8640,
      activeRepair: null,
    });
    const onUpdate = vi.fn();
    render(
      <ShipHeaderTable
        ship={ship}
        onUpdate={onUpdate}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Reparaturoptionen anzeigen' })[0]);
    expect(await screen.findByText('SENSOR (10 %)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reparatur starten' }));
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/self-repair', {
      targetType: 'MODULE',
      moduleId: 5,
      partsType: 'SPARE_PARTS',
      instant: false,
    }));
    expect(onUpdate).toHaveBeenCalled();
  });

  it('has no fleet controls; STU keeps them on the ship list', () => {
    render(
      <ShipHeaderTable
        ship={ship}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );
    expect(screen.queryByText('Keine Flotte')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Flotte erstellen' })).toBeNull();
  });

  it('uses STU unknown-capacity notation for the Icarus', () => {
    render(
      <ShipHeaderTable
        ship={{ ...ship, crew: 0, crewRequired: 0, crewMax: 0 }}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );

    expect(screen.getAllByText('0 (0,kA)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Crew').length).toBeGreaterThan(0);
  });

  it('renders canonical system location coordinates', () => {
    render(
      <ShipHeaderTable
        ship={{
          ...ship,
          location: { scope: 'SYSTEM', systemId: 9, x: 21, y: 22 },
        }}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );

    expect(screen.getAllByText('21|22').length).toBeGreaterThan(0);
  });

  it('uses consistent framed 24px runtime-system icons', () => {
    const { container } = render(
      <ShipHeaderTable
        ship={ship}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{ SHIELDS: { active: true, integrity: 100 } }}
      />,
    );
    const systemIcon = screen.getAllByAltText('Schilde')[0];
    expect(systemIcon.className).toContain('size-6');
    expect(systemIcon.classList.contains('border')).toBe(true);
    expect(systemIcon.classList.contains('box-content')).toBe(true);
    expect(container.querySelector('[aria-label="Systemstatus"]')).toBeTruthy();
  });

  it('keeps the typed name and exposes an accessible request error', async () => {
    apiMocks.put.mockRejectedValueOnce(
      new ApiError(400, 'Name bereits vergeben'),
    );
    render(
      <ShipHeaderTable
        ship={ship}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{ SHIELDS: { active: true, integrity: 100 } }}
      />,
    );
    const input = screen.getAllByLabelText('Schiffsname')[0];
    fireEvent.change(input, { target: { value: 'Besetzt' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Ändern' })[0]);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Name bereits vergeben',
    );
    expect((input as HTMLInputElement).value).toBe('Besetzt');
  });

  it('shows header entries only for installed systems like STU', () => {
    render(
      <ShipHeaderTable
        ship={{ ...ship, batteryMax: 0 }}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{
          SHIELDS: { active: true, integrity: 100 },
          CLOAK: { active: false, integrity: 100 },
        }}
      />,
    );
    expect(screen.queryAllByText('Hyperantrieb')).toHaveLength(0);
    expect(screen.queryAllByText('Batterie')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Alarmstufe ändern' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: 'LSS-Filtermenü öffnen' })).toHaveLength(0);
    expect(screen.getAllByTitle('Tarnung: 100%, inaktiv').length).toBeGreaterThan(0);
  });

  it('keeps state and cooldowns in the tooltip without dimming an inactive icon', () => {
    const deadline = Date.now() + 3_600_000;
    render(
      <ShipHeaderTable
        ship={ship}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{
          SHIELDS: { active: true, integrity: 80, cooldown: 0 },
          CLOAK: { active: false, integrity: 100, cooldown: deadline },
          WARPDRIVE: { active: false, integrity: 50, cooldown: 3 },
        }}
      />,
    );
    const bar = screen.getAllByLabelText('Systemstatus')[0];
    const shields = within(bar).getByTitle('Schilde: 80%, aktiv');
    expect(shields.getAttribute('data-active')).toBe('true');
    const cloak = within(bar).getByTitle(/^Tarnung: 100%, inaktiv, Cooldown bis \d{2}\.\d{2}\./);
    expect(cloak.getAttribute('data-active')).toBe('false');
    expect(cloak.className).toBe(shields.className);
    expect(cloak.className).not.toMatch(/grayscale|opacity|bg-/);
    expect(within(bar).getByTitle(/, inaktiv, Cooldown noch 3 Ticks$/)).toBeTruthy();
  });

  it('uses the sTU icon order, spacing and exact integrity boundaries', () => {
    render(
      <ShipHeaderTable
        ship={ship}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{
          SHIELDS: { active: true, integrity: 100 },
          WARPDRIVE: { active: false, integrity: 76 },
          SHORT_RANGE_SENSORS: { active: true, integrity: 75 },
          LONG_RANGE_SENSORS: { active: true, integrity: 51 },
          CLOAK: { active: false, integrity: 50 },
          TORPEDO_BANK: { active: true, integrity: 26 },
          WEAPONS: { active: true, integrity: 25 },
          COMPUTER: { active: true, integrity: 1 },
          EPS: { active: false, integrity: 0 },
        }}
      />,
    );
    const bar = screen.getByLabelText('Systemstatus');
    const icons = Array.from(bar.querySelectorAll('img'));
    expect(icons.map((icon) => icon.getAttribute('src'))).toEqual(
      [1, 4, 5, 6, 7, 8, 9, 10, 11].map((id) => `/assets/system/${id}.png`),
    );
    expect(
      icons.map((icon) => icon.className.match(/border-\[(.*?)\]/)?.[1]),
    ).toEqual([
      '#ff0000',
      '#ffa200',
      '#ffa200',
      '#ffdd00',
      '#ffdd00',
      '#feff00',
      '#feff00',
      '#15ff00',
      '#15ff00',
    ]);
    expect(bar.classList.contains('gap-[5px]')).toBe(true);
  });

  const renderWith = (extra: object) =>
    render(
      <ShipHeaderTable
        ship={{ ...ship, ...extra }}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
      />,
    );

  it('hides repair and map when the server reports them unavailable like STU', () => {
    renderWith({
      actions: { repair: { available: false }, starMap: { available: false } },
    });
    expect(screen.queryAllByRole('button', { name: 'Reparaturoptionen anzeigen' })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: 'Karte anzeigen' })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Selbstzerstörung' }).length).toBeGreaterThan(0);
  });

  it('shows repair and map when available', () => {
    renderWith({
      actions: { repair: { available: true }, starMap: { available: true } },
    });
    expect(screen.getAllByRole('button', { name: 'Reparaturoptionen anzeigen' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Karte anzeigen' }).length).toBeGreaterThan(0);
  });

  it('orders the quick actions like STU', () => {
    render(
      <ShipHeaderTable
        ship={{
          ...ship,
          actions: { repair: { available: true }, starMap: { available: true } },
        }}
        onUpdate={vi.fn()}
        onSelfDestruct={vi.fn()}
        onInfo={vi.fn()}
        onEnergy={vi.fn()}
        standby={false}
        alertState="GREEN"
        onNavigation={vi.fn()}
        onSensors={vi.fn()}
        systems={{ LONG_RANGE_SENSORS: { active: true, integrity: 100 } }}
      />,
    );
    const toolbar = screen.getAllByRole('toolbar', { name: 'Schiffsaktionen' })[0];
    expect(
      Array.from(toolbar.querySelectorAll('button')).map((b) => b.getAttribute('aria-label')),
    ).toEqual([
      'Aktualisieren',
      'Schiffsinformationen anzeigen',
      'Kommunikation',
      'LSS-Filtermenü öffnen',
      'Karte anzeigen',
      'Energieverbrauch minimieren',
      'Reparaturoptionen anzeigen',
    ]);
  });

  it('offers no self-destruct on a construction like STU', () => {
    renderWith({ kind: 'STATION', stationRole: 'CONSTRUCTION' });
    expect(screen.queryAllByRole('button', { name: 'Selbstzerstörung' })).toHaveLength(0);
  });
});
