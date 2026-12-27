import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { calculateSpacecraftResourceFlow, WsEventType } from '@swuniverse/shared';
import { SpacecraftDetailPage } from './spacecraft-detail';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
const socketHandlers = vi.hoisted(
  () => new Map<string, (payload: unknown) => void>(),
);
vi.mock('../services/api', () => ({
  api: apiMocks,
  ApiError: class ApiError extends Error {},
}));
vi.mock('../hooks/use-socket', () => ({
  useSocket: (event: string, handler: (payload: unknown) => void) => {
    if (!socketHandlers.has(event)) socketHandlers.set(event, handler);
  },
}));
vi.mock('../lib/assets', () => ({
  shipImage: () => '/ship.png',
  commodityImage: () => '/commodity.png',
  planetThumbnail: () => '/planet.png',
  spaceBackgroundTile: () => '/space.png',
  starTileImage: () => '/star.png',
  systemTypeImage: () => '/system.png',
}));

vi.mock('../components/starmap/StarmapView', () => ({
  StarmapView: ({ target }: { target: unknown }) => <output data-testid="starmap-view">{JSON.stringify(target)}</output>,
}));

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
  energy: 70,
  energyMax: 100,
  epsMax: 100,
  reactorOutput: 12,
  warpdrive: 8,
  warpdriveMax: 20,
  warpSpeed: 2,
  battery: 5,
  batteryMax: 10,
  evadeChance: 0,
  crew: 4,
  crewRequired: 2,
  crewMax: 8,
  cargoUsed: 0,
  cargoMax: 20,
  reactorWarpSplit: 30,
  reactorAutoCarryOver: false,
  runtimeSystems: {
    REACTOR: { active: true, cooldown: 0, integrity: 100 },
    SHIELDS: {
      active: true,
      cooldown: 0,
      integrity: 100,
      current: 40,
      max: 50,
    },
  },
  location: { scope: 'GALAXY' as const, layerId: 3, x: 5, y: 5 },
  tractor: {
    heldBy: { id: 9, name: 'Imperialer Schlepper' },
    canEscape: true,
  },
};
const map = {
  mode: 'galaxy',
  shipX: 5,
  shipY: 5,
  sensorRange: 0,
  canEnterSystem: false,
  canLeaveSystem: false,
  fields: [
    {
      id: 1,
      cx: 5,
      cy: 5,
      fieldType: { id: 1, key: 'EMPTY_SPACE', name: 'Leerer Raum' },
      starSystemId: null,
      starSystem: null,
    },
  ],
  ships: [],
};

const locationProbe = vi.hoisted(() => ({ current: '' }));
function CurrentLocation() {
  const location = useLocation();
  locationProbe.current = `${location.pathname}${location.search}`;
  return <output data-testid="current-location">{locationProbe.current}</output>;
}

describe('SpacecraftDetailPage', () => {
  it.each([
    [{ scope: 'GALAXY', layerId: 3, x: 5, y: 6 }, { layerId: 3, x: 5, y: 6 }],
    [{ scope: 'SYSTEM', systemId: 9, x: 2, y: 4, layerId: 3, galaxyX: 26, galaxyY: 27 }, { layerId: 3, x: 26, y: 27 }],
  ])('opens the shared star map on the ship position', async (location, target) => {
    apiMocks.get.mockImplementation(async (path: string) => {
      if (path === '/spacecraft/2') return { ...ship, location };
      if (path.endsWith('/local-map')) return map;
      if (path.endsWith('/field-context') || path.endsWith('/torpedoes') || path.endsWith('/cartography')) return null;
      return [];
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes><Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click((await screen.findAllByRole('button', { name: 'Karte anzeigen' }))[0]);
    expect(screen.getByRole('dialog', { name: 'Sternkarte' })).toBeTruthy();
    expect(JSON.parse(screen.getByTestId('starmap-view').textContent ?? '')).toEqual(target);
    expect(apiMocks.get.mock.calls.some(([path]) => String(path).includes('centred-map'))).toBe(false);
  });

  it('refreshes shield regeneration only for the selected ship', async () => {
    socketHandlers.delete(WsEventType.SPACECRAFT_EVENT);
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') return Promise.resolve(ship);
      if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
      if (path === '/spacecraft/2/field-context')
        return Promise.resolve({
          coordinates: { x: 5, y: 5 },
          wormholePassages: [],
          starSystem: null,
          region: null,
          colony: null,
          information: { canSectorScan: false, cartographyKnown: true },
        });
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/spacecraft/2/cartography') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.resolve([]);
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Korvette')).toBeTruthy();
    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2/field-context'),
    );
    await act(async () => Promise.resolve());
    apiMocks.get.mockClear();

    const eventHandler = socketHandlers.get(WsEventType.SPACECRAFT_EVENT);
    expect(eventHandler).toBeTypeOf('function');
    await act(async () => {
      eventHandler?.({ type: 'SYSTEM_TOGGLED', shipId: 2 });
      eventHandler?.({ type: 'SHIELDS_REGENERATED', shipId: 99 });
    });
    expect(apiMocks.get).not.toHaveBeenCalled();

    await act(async () => {
      eventHandler?.({ type: 'SHIELDS_REGENERATED', shipId: 2 });
    });
    await waitFor(() =>
      expect(
        apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2'),
      ).toHaveLength(1),
    );

    // A battle of the player's ships (alert reaction on someone else's flight) refreshes the view.
    await act(async () => {
      socketHandlers.get(WsEventType.COMBAT_FINISHED)?.({ attackerId: 9, defenderId: 2 });
    });
    await waitFor(() =>
      expect(
        apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2'),
      ).toHaveLength(2),
    );
  });

  it('loads cartography once and shows it in the field context', async () => {
    apiMocks.get.mockClear();
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') return Promise.resolve(ship);
      if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
      if (path === '/spacecraft/2/field-context')
        return Promise.resolve({
          coordinates: { x: 5, y: 5 },
          wormholePassages: [],
          starSystem: { id: 8, name: 'Testsystem', canLeave: true, leaveReason: null },
          region: null,
          colony: null,
          information: { canSectorScan: false, cartographyKnown: true },
        });
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/spacecraft/2/cartography')
        return Promise.resolve({ status: 'DONE', completionOutcome: 'SUCCESS', remainingFieldIds: [] });
      return Promise.resolve([]);
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('System ist kartographiert')).toBeTruthy();
    expect(
      apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2/cartography'),
    ).toHaveLength(1);
    // Later tests count calls on the shared mock.
    apiMocks.get.mockClear();
  });

  it('shows a live reactor preview in both header layouts and isolates a ship switch from a late save', async () => {
    const first = {
      ...ship,
      energy: 107, energyMax: 142, warpdrive: 67, warpdriveMax: 71,
      reactorWarpSplit: 67,
      runtimeSystems: { ...ship.runtimeSystems, WARPDRIVE: { active: false, cooldown: 0, integrity: 100 } },
    };
    const second = { ...first, id: 3, name: 'Sirius', warpdrive: 69, reactorWarpSplit: 100 };
    const energyFlow = (selected: typeof first) => {
      const inputs = {
        reactorWarpSplit: selected.reactorWarpSplit,
        reactorAutoCarryOver: false,
        energy: { current: selected.energy, max: selected.energyMax },
        warpdrive: { current: selected.warpdrive, max: selected.warpdriveMax },
        reactorOutput: 40, flightCost: 2, totalSystemConsumption: 4,
      };
      return { ...inputs, ...calculateSpacecraftResourceFlow(inputs), systems: [] };
    };
    apiMocks.get.mockImplementation(async (path: string) => {
      if (path === '/spacecraft/2') return first;
      if (path === '/spacecraft/3') return second;
      if (path === '/spacecraft/2/energy-flow') return energyFlow(first);
      if (path === '/spacecraft/3/energy-flow') return energyFlow(second);
      if (path.endsWith('/local-map')) return map;
      if (path.endsWith('/field-context') || path.endsWith('/torpedoes')) return null;
      return [];
    });
    let acknowledge!: (value: unknown) => void;
    apiMocks.patch.mockImplementationOnce(() => new Promise(resolve => { acknowledge = resolve; }));
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Link to="/spacecraft/3">Schiff wechseln</Link>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findAllByText('67/71 +4')).toHaveLength(2);
    expect(screen.getAllByText('107/142 +24 (4/36)')).toHaveLength(2);
    expect(apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2/energy-flow')).toHaveLength(1);
    const slider = screen.getByRole<HTMLInputElement>('slider');
    const pointer = (type: string) => Object.assign(new MouseEvent(type, { bubbles: true }), { pointerId: 1 });
    fireEvent(slider, pointer('pointerdown'));
    fireEvent.input(slider, { target: { value: '89' } });
    expect(screen.getAllByText('67/71 +2')).toHaveLength(2);
    expect(screen.getAllByText('107/142 +32 (4/40)')).toHaveLength(2);
    expect(apiMocks.patch).not.toHaveBeenCalled();
    fireEvent(window, pointer('pointerup'));
    await waitFor(() => expect(apiMocks.patch).toHaveBeenCalledExactlyOnceWith(
      '/spacecraft/2/reactor-distribution', { warpSplit: 89, autoCarryOver: false },
    ));
    fireEvent.click(screen.getByText('Schiff wechseln'));
    expect(await screen.findAllByText('69/71 +0')).toHaveLength(2);
    await act(async () => acknowledge({ reactorWarpSplit: 89, reactorAutoCarryOver: false }));
    expect(screen.getByRole<HTMLInputElement>('slider').value).toBe('100');
    expect(screen.getAllByText('107/142 +35 (4/39)')).toHaveLength(2);
    expect(apiMocks.get.mock.calls.filter(([path]) => path === '/spacecraft/2/energy-flow')).toHaveLength(1);
  });

  it('lets a tractored ship attempt to escape', async () => {
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') return Promise.resolve(ship);
      if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
      if (path === '/spacecraft/2/field-context') {
        return Promise.resolve({
          coordinates: { x: 5, y: 5 },
          region: null,
          adminRegion: null,
          information: {},
          colony: null,
          actions: {},
        });
      }
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.resolve([]);
    });
    apiMocks.post.mockResolvedValue({
      outcome: 'ESCAPED',
      message: 'Der Fluchtversuch ist gelungen\nDer Traktorstrahl wurde getrennt',
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Fluchtversuch' }));

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/tractor/escape', {}),
    );
    // Every result line stays in the sticky Meldungsbox below the page header (sh-AUD-09b).
    const box = (await screen.findByRole('heading', { name: 'Meldung' })).closest('section');
    expect(within(box!).getByText('Der Fluchtversuch ist gelungen')).toBeTruthy();
    expect(within(box!).getByText('Der Traktorstrahl wurde getrennt')).toBeTruthy();
    expect(screen.getByText('/ Schiffe / Falke')).toBeTruthy();
    expect(document.title).toBe('Falke · Star Wars Universe');
  });

  describe('tractor box of the holding spacecraft', () => {
    const renderHolder = (holder: object) => {
      apiMocks.get.mockImplementation((path: string) => {
        if (path === '/spacecraft/2') return Promise.resolve(holder);
        if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
        if (path === '/spacecraft/2/field-context') {
          return Promise.resolve({ coordinates: { x: 5, y: 5 }, information: {}, colony: null, actions: {} });
        }
        if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
        if (['/spacecraft/2/modules', '/spacecraft/2/cargo', '/colonies'].includes(path)) return Promise.resolve([]);
        return Promise.reject(new Error(`unexpected ${path}`));
      });
      render(
        <MemoryRouter initialEntries={['/spacecraft/2']}>
          <Routes>
            <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
          </Routes>
        </MemoryRouter>,
      );
    };
    const holding = { heldBy: null, holding: { id: 5, name: 'Beute' }, canEscape: false };

    it('shows the held ship and releases the beam', async () => {
      apiMocks.delete.mockResolvedValue({});
      renderHolder({ ...ship, tractor: holding });

      const box = await screen.findByRole('region', { name: 'Traktorstrahl' });
      expect(within(box).getByText('Gerichtet auf: Beute')).toBeTruthy();
      expect(within(box).queryByRole('button', { name: 'Fluchtversuch' })).toBeNull();
      expect(within(box).queryByRole('button', { name: 'Gehaltenes Schiff andocken' })).toBeNull();
      fireEvent.click(within(box).getByRole('button', { name: 'deaktivieren' }));

      await waitFor(() => expect(apiMocks.delete).toHaveBeenCalledWith('/spacecraft/2/tractor'));
      expect(await screen.findByText('Traktorstrahl deaktiviert')).toBeTruthy();
    });

    it('lets a station dock the held ship and shows rejection reasons', async () => {
      apiMocks.post
        .mockRejectedValueOnce(new Error('Aktion nicht möglich. Das Ziel ist nicht auf Alarm Grün.'))
        .mockResolvedValueOnce({ message: 'Andockvorgang abgeschlossen', shipIds: [5] });
      renderHolder({ ...ship, kind: 'STATION', stationRole: 'SENSOR', dockCapacity: 2, dockedShips: [], tractor: holding });

      const dock = await screen.findByRole('button', { name: 'Gehaltenes Schiff andocken' });
      fireEvent.click(dock);
      expect(await screen.findByText('Aktion nicht möglich. Das Ziel ist nicht auf Alarm Grün.')).toBeTruthy();
      fireEvent.click(dock);

      await waitFor(() => expect(apiMocks.post).toHaveBeenLastCalledWith('/spacecraft/2/tractor/dock', {}));
      expect(await screen.findByText('Andockvorgang abgeschlossen')).toBeTruthy();
    });
  });

  it('keeps the primary desktop regions in three columns and auxiliary panels below', async () => {
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') return Promise.resolve(ship);
      if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Korvette')).toBeTruthy();
    expect(screen.getByLabelText('Systemstatus')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: /Reaktor \+ Antrieb/ }),
    ).toBeTruthy();
    expect(await screen.findByText(/Lagerraum 0\/20/)).toBeTruthy();
    expect(screen.queryByText('Fracht')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Torpedos' })).toBeNull();
    expect(screen.queryByText('STU-Parität')).toBeNull();
    // Station-only layout and header icon stay away from ships.
    expect(document.querySelector('.xl\\:grid-cols-\\[1fr_2fr\\]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Station demontieren' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Selbstzerstörung', hidden: true }).length).toBeGreaterThan(0);
  });

  it('lays a station out in two columns like STU with trade post row and scrap icon', async () => {
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2')
        return Promise.resolve({
          ...ship,
          kind: 'STATION',
          stationRole: 'OUTPOST',
          shipClassName: 'Außenposten',
          dockCapacity: 2,
          dockedShips: [],
          tractor: undefined,
        });
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      if (path === '/trade/stations/2/post')
        return Promise.resolve({
          tradePostId: 7,
          name: 'Bespin-Posten',
          description: '',
          networkId: 1,
          networkName: 'Netz',
          storage: { used: 0, capacity: 100 },
          condition: null,
          licenseeCount: 0,
          tradeableCommodities: [],
        });
      if (path === '/spacecraft/2/scrapping')
        return Promise.resolve({
          confirmationCode: 'ABC',
          active: false,
          immediate: false,
          remainingTicks: 12,
          requiredWorkbees: 3,
          dockedWorkbees: 0,
          blockReason: null,
        });
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Außenposten')).toBeTruthy();
    const grid = document.querySelector('.xl\\:grid-cols-\\[1fr_2fr\\]');
    expect(grid?.children).toHaveLength(2);
    const [left, right] = Array.from(grid?.children ?? []) as HTMLElement[];
    const docking = within(left).getByRole('heading', { name: /Angedockte Schiffe/ });
    const trade = await within(left).findByRole('button', { name: 'Warenkontotransfer' });
    const reactor = within(left).getByRole('heading', { name: /Reaktor/ });
    expect(docking.compareDocumentPosition(trade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trade.compareDocumentPosition(reactor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(right).getByRole('region', { name: 'Langstreckensensoren' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Station demontieren' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Handelsposten' })).toBeNull();

    fireEvent.click(trade);
    const tradeDialog = screen.getByRole('dialog', { name: 'Handelsposten' });
    expect(tradeDialog.textContent).toContain('Bespin-Posten');
    fireEvent.click(within(tradeDialog).getByRole('button', { name: 'Schließen' }));

    // Header icon next to self-destruct (desktop and mobile header).
    fireEvent.click(screen.getAllByRole('button', { name: 'Station demontieren', hidden: true })[0]);
    const scrapDialog = screen.getByRole('dialog', { name: 'Station demontieren' });
    expect((await within(scrapDialog).findByText(/Dauer: 12 Ticks/)).textContent).toContain('3 einsatzfähige');
  });

  it('renders station systems and storage without wormhole rules but hides flight controls', async () => {
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') {
        return Promise.resolve({
          ...ship,
          kind: 'STATION',
          stationRole: 'SENSOR',
          shipClassName: 'Sensorphalanx',
          dockCapacity: 2,
          dockedShips: [],
        });
      }
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Sensorphalanx')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Angedockte Schiffe/ })).toBeTruthy();
    expect(screen.getByText('Keine Schiffe angedockt')).toBeTruthy();
    expect(screen.getByText(/Lagerraum 0\/20/)).toBeTruthy();
    expect(screen.queryByText('Navigation')).toBeNull();
    expect(screen.getByRole('region', { name: 'Langstreckensensoren' })).toBeTruthy();
    expect(screen.getByText('Feld anklicken für einen Sensorscan (15 Energie).')).toBeTruthy();
    // Like STU only admins manage wormhole rules (admin page), not the station operator.
    expect(screen.queryByRole('heading', { name: 'Wurmloch-Zugangsregeln' })).toBeNull();
    expect(apiMocks.get).not.toHaveBeenCalledWith('/spacecraft/2/wormhole-restrictions');
  });

  it('refreshes the ship and opens its confirmed cross-layer arrival on the map', async () => {
    apiMocks.get.mockClear();
    apiMocks.post.mockClear();
    locationProbe.current = '';
    const arrivedShip = {
      ...ship,
      location: { scope: 'GALAXY' as const, layerId: 8, x: 12, y: 14 },
    };
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2')
        return Promise.resolve(
          apiMocks.get.mock.calls.filter(([requested]) => requested === '/spacecraft/2').length > 1
            ? arrivedShip
            : ship,
        );
      if (path === '/spacecraft/2/local-map') return Promise.resolve(map);
      if (path === '/spacecraft/2/field-context') {
        return Promise.resolve({
          coordinates: { x: 5, y: 5 },
          region: null,
          adminRegion: null,
          information: {},
          colony: null,
          actions: {},
          wormholePassages: [
            { id: 21, name: 'Tor', targetLayer: { id: 8, name: 'Outer Rim' } },
          ],
        });
      }
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.resolve([]);
    });
    apiMocks.post.mockResolvedValue({
      wormholeId: 21,
      direction: 'EXIT',
      shipIds: [2],
      locationId: 900,
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <CurrentLocation />
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
          <Route path="/starmap" element={<p>Karte geöffnet</p>} />
        </Routes>
      </MemoryRouter>,
    );

    const enterButton = await screen.findByRole('button', {
      name: 'Wurmloch betreten',
    });
    await waitFor(() => expect(enterButton.hasAttribute('disabled')).toBe(false));
    fireEvent.click(enterButton);

    await waitFor(() =>
      expect(apiMocks.post).toHaveBeenCalledWith(
        '/spacecraft/2/wormhole/enter',
        { wormholeId: 21 },
      ),
    );
    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith('/spacecraft/2', {
        cache: 'no-store',
      }),
    );
    await waitFor(() =>
      expect(locationProbe.current).toBe('/starmap?layer=8&x=12&y=14'),
    );
  });

  it('keeps post-passage position feedback visible when destination context cannot load', async () => {
    apiMocks.get.mockClear();
    apiMocks.post.mockClear();
    locationProbe.current = '';
    let shipReads = 0;
    let destinationContextReads = 0;
    apiMocks.get.mockImplementation((path: string, options?: { cache?: string }) => {
      if (path === '/spacecraft/2') {
        shipReads += 1;
        if (options?.cache === 'no-store') {
          return Promise.reject(new Error('canonical ship read unavailable'));
        }
        return Promise.resolve(
          shipReads === 1
            ? { ...ship, tractor: null }
            : {
                ...ship,
                tractor: null,
                location: { scope: 'GALAXY', layerId: 8, x: 12, y: 14 },
              },
        );
      }
      if (path === '/spacecraft/2/field-context') {
        destinationContextReads += 1;
        if (shipReads <= 1) {
          return Promise.resolve({
            coordinates: { x: 5, y: 5 },
            region: null,
            adminRegion: null,
            information: {},
            colony: null,
            actions: {},
            wormholePassages: [
              { id: 21, name: 'Tor', targetLayer: { id: 8, name: 'Outer Rim' } },
            ],
          });
        }
        return Promise.reject(new Error('destination context unavailable'));
      }
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.resolve([]);
    });
    apiMocks.post.mockResolvedValue({
      wormholeId: 21,
      direction: 'EXIT',
      shipIds: [2],
      locationId: 900,
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <CurrentLocation />
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
          <Route path="/starmap" element={<p>Karte geöffnet</p>} />
        </Routes>
      </MemoryRouter>,
    );

    const enterButton = await screen.findByRole('button', {
      name: 'Wurmloch betreten',
    });
    await waitFor(() => expect(enterButton.hasAttribute('disabled')).toBe(false));
    fireEvent.click(enterButton);
    await waitFor(() => expect(apiMocks.post).toHaveBeenCalledWith(
      '/spacecraft/2/wormhole/enter',
      { wormholeId: 21 },
    ));
    await waitFor(() => expect(shipReads).toBeGreaterThanOrEqual(3));
    await waitFor(() => expect(destinationContextReads).toBeGreaterThanOrEqual(2));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Passage abgeschlossen, aber die bestätigte Schiffsposition konnte nicht geladen werden',
    );
    expect(alert.textContent).not.toContain('Passage fehlgeschlagen');
    await waitFor(() => expect(shipReads).toBeGreaterThanOrEqual(3));
    expect(destinationContextReads).toBeGreaterThanOrEqual(2);
    expect(apiMocks.post).toHaveBeenCalledWith('/spacecraft/2/wormhole/enter', {
      wormholeId: 21,
    });
    expect(locationProbe.current).toBe('/spacecraft/2');
  });

  it('uses canonical galaxy location coordinates in the ship header', async () => {
    apiMocks.get.mockImplementation((path: string) => {
      if (path === '/spacecraft/2') {
        return Promise.resolve({
          ...ship,
          location: { scope: 'GALAXY', layerId: 3, x: 8, y: 9 },
        });
      }
      if (path === '/spacecraft/2/modules' || path === '/spacecraft/2/cargo')
        return Promise.resolve([]);
      if (path === '/spacecraft/2/torpedoes') return Promise.resolve(null);
      if (path === '/colonies') return Promise.resolve([]);
      return Promise.reject(new Error(`unexpected ${path}`));
    });
    render(
      <MemoryRouter initialEntries={['/spacecraft/2']}>
        <Routes>
          <Route path="/spacecraft/:id" element={<SpacecraftDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await screen.findAllByText('8|9')).length).toBeGreaterThan(0);
  });
});
