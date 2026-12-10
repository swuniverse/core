import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { AdminLiveMapDto } from '@swuniverse/shared';
import { AdminLiveMapPage } from './admin-live-map';
import { LiveMapSidebar } from '../components/admin-live-map/LiveMapSidebar';
import { FieldTooltip } from '../components/admin-live-map/LiveMapEntities';
import { DEFAULT_VIEW, buildIndex, type LiveMapFilter } from '../lib/admin-live-map';
import { shipImage } from '../lib/assets';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../services/api', () => ({ api: apiMocks }));

const NOW = Date.now();
const owner = { shipClassId: 21, shipClassKey: null, userId: 3, userName: 'Tarkin', allianceId: 4, allianceName: '[b]Imperium[/b]' };
const liveMap: AdminLiveMapDto = {
  generatedAt: NOW,
  layer: { id: 1, name: 'Tullamore Trench', width: 4, height: 4 },
  spacecraft: [
    { id: 11, name: '[i]Schatten[/i]', kind: 'SHIP', className: 'TIE Phantom', cx: 2, cy: 2, inSystem: false, systemName: null, cloaked: true, rpgHidden: false, ...owner },
    { id: 12, name: 'Szene', kind: 'SHIP', className: 'Frachter', cx: 2, cy: 2, inSystem: true, systemName: 'Tatoo', cloaked: false, rpgHidden: true, shipClassId: 22, shipClassKey: null, userId: 5, userName: 'Jabba', allianceId: null, allianceName: null },
  ],
  flightSignatures: [
    { id: 1, spacecraftId: 11, spacecraftName: 'Schatten', className: 'TIE Phantom', cx: 2, cy: 2, time: NOW - 60_000, fromDirection: 'WEST', toDirection: null, inSystem: false, systemName: null, cloaked: true, ...owner },
  ],
  selectedShipSignatures: [],
  signatureLimit: 10000,
  maxSignatureAge: 960,
  anomalies: [
    { id: 7, type: 'ION_STORM', typeName: 'Ionensturm', cx: 2, cy: 2, remainingTicks: 12, rootId: 6, movement: { directionInDegrees: 90, velocity: 2, movementType: 'STATIC' } },
  ],
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); disconnect = vi.fn(); });
  apiMocks.get.mockReset().mockImplementation(async (url: string) => {
    if (url === '/starmap/layers') return [{ id: 1, name: 'Tullamore Trench', width: 4, height: 4, isDefault: true }];
    if (url === '/starmap/layers/1/fields') return [];
    if (url.startsWith('/starmap/admin/layers/1/live-map')) return liveMap;
    throw new Error(`unexpected ${url}`);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AdminLiveMapPage', () => {
  it('loads the default layer, shows the STU status line and reloads with a new trace limit', async () => {
    render(<MemoryRouter><AdminLiveMapPage /></MemoryRouter>);

    expect((await screen.findByRole('combobox', { name: 'Ebene' }) as HTMLSelectElement).value).toBe('1');
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toContain('Kontakte 2'));
    expect(status.textContent).toContain('Anomalien 1');
    expect(status.textContent).toContain('Spuren 1 sichtbar / 1 geladen auf 1 Feldern');
    expect(status.textContent).toContain('Refresh 4s');
    expect(status.textContent).toMatch(/Request ok \d\d:\d\d:\d\d/);
    expect(apiMocks.get).toHaveBeenCalledWith('/starmap/admin/layers/1/live-map?maxSignatureAge=900&signatureLimit=10000');

    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '999999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Limit laden' }));
    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith('/starmap/admin/layers/1/live-map?maxSignatureAge=900&signatureLimit=250000'),
    );

    const users = screen.getByRole('heading', { name: 'User' }).closest('section') as HTMLElement;
    expect(within(users).getByText('Jabba (5)')).toBeTruthy();
    expect(within(users).getByText('Tarkin (3)').nextElementSibling?.textContent).toBe('Kontakte 1 | Spuren 1');
    fireEvent.click(within(users).getByRole('checkbox', { name: /Tarkin/ }));
    await waitFor(() => expect(status.textContent).toContain('Kontakte 1'));
    expect(screen.getByText('Filter: 1 User, 0 Allianzen')).toBeTruthy();
  });
});

describe('AdminLiveMapPage reloads', () => {
  it('reloads at once when the trace age slider moves and reports a hit trace limit', async () => {
    apiMocks.get.mockImplementation(async (url: string) => {
      if (url === '/starmap/layers') return [{ id: 1, name: 'Tullamore Trench', width: 4, height: 4, isDefault: true }];
      if (url === '/starmap/layers/1/fields') return [];
      return { ...liveMap, signatureLimit: 1 };
    });
    render(<MemoryRouter><AdminLiveMapPage /></MemoryRouter>);
    const status = await screen.findByRole('status');
    await waitFor(() => expect(status.textContent).toContain('1 geladen (Limit 1 erreicht) auf'));

    fireEvent.change(screen.getByRole('slider', { name: 'Spur-Alter' }), { target: { value: '3600' } });
    await waitFor(() =>
      expect(apiMocks.get).toHaveBeenCalledWith('/starmap/admin/layers/1/live-map?maxSignatureAge=3600&signatureLimit=10000'),
    );
  });
});

describe('LiveMapSidebar field panel', () => {
  const filter: LiveMapFilter = {
    maxSignatureAge: 900, signatureSince: 0, contactMovementSince: 0, userIds: new Set(), allianceIds: new Set(),
  };

  function renderSidebar(onSelectShip = vi.fn(), selectedShipId: number | null = null) {
    render(
      <LiveMapSidebar
        data={liveMap}
        index={buildIndex(liveMap, filter, NOW)}
        fields={[]}
        view={DEFAULT_VIEW}
        onView={vi.fn()}
        filter={filter}
        onFilter={vi.fn()}
        colorMode="age"
        onColorMode={vi.fn()}
        limitInput="10000"
        onLimitInput={vi.fn()}
        onApplyLimit={vi.fn()}
        follow={false}
        onFollow={vi.fn()}
        selectedShipId={selectedShipId}
        selectedField={{ cx: 2, cy: 2 }}
        onSelectShip={onSelectShip}
        onClearSelection={vi.fn()}
      />,
    );
    return onSelectShip;
  }

  it('lists contacts like STU: hull image, BBCode name with marks, class, kind and owner', () => {
    const onSelectShip = renderSidebar();
    const panel = screen.getByRole('heading', { name: 'Feld' }).closest('section') as HTMLElement;
    expect(within(panel).getByText('Feld 2 | 2')).toBeTruthy();
    expect(within(panel).getByText('Kontakte 2')).toBeTruthy();
    const rows = within(panel).getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual([
      'Schatten [getarnt]TIE Phantom | Schiff | Tarkin (3) · Imperium',
      'Szene [RPG verborgen]Frachter | Schiff | Jabba (5) | Tatoo',
      'Schatten [getarnt]TIE Phantom | Tarkin (3) · Imperium | 1m | Richtung Ost',
    ]);
    // BBCode is rendered, never shown as literal tags.
    expect(rows[0].querySelector('em')?.textContent).toBe('Schatten');
    expect(rows[0].querySelector('strong')?.textContent).toBe('Imperium');
    expect(rows[0].querySelector('img')?.getAttribute('src')).toBe(shipImage(21, null));
    expect(rows[1].querySelector('img')?.getAttribute('src')).toBe(shipImage(22, null));
    expect(within(panel).getByText('Ionensturm | Restticks 12 | statisch 90° v2')).toBeTruthy();

    fireEvent.click(rows[1]);
    expect(onSelectShip).toHaveBeenCalledWith(12);
  });

  it('renders the selected ship name with BBCode in the selection label', () => {
    renderSidebar(vi.fn(), 11);
    const selection = screen.getByRole('heading', { name: 'Auswahl' }).closest('section') as HTMLElement;
    expect(selection.textContent).toContain('Schatten | Position 2|2 | Kurspunkte 1 | Follow aus | Update 4s');
    expect(selection.textContent).not.toContain('[i]');
    expect(selection.querySelector('em')?.textContent).toBe('Schatten');
  });

  it('renders the same rows in the map tooltip', () => {
    const { container } = render(
      <FieldTooltip cell={{ cx: 2, cy: 2 }} index={buildIndex(liveMap, filter, NOW)} fields={[]} view={DEFAULT_VIEW} now={NOW} />,
    );
    expect(screen.getByText('Kontakte: 2')).toBeTruthy();
    expect(container.querySelectorAll('img')).toHaveLength(3);
    expect(container.textContent).not.toContain('[i]');
    expect(container.textContent).toContain('Szene [RPG verborgen]Frachter | Schiff | Jabba (5) | Tatoo');
  });
});
