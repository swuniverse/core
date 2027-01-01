import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { ColoniesPage } from './colonies/ColoniesPage';
import { useAuthStore } from '../stores/auth.store';
import { api } from '../services/api';
import type {
  BuildingDef,
  Colony,
  ColonyDetailV2,
  CommodityDef,
  ShipClassDef,
  TerraformingDef,
} from './colonies/types';

// Thin triggers: the tests cover how ColoniesPage presents the action results.
vi.mock('./colonies/components/PanelOrbit', () => ({
  PanelOrbit: ({ onTransferShuttles }: { onTransferShuttles: (shipId: number, items: unknown[]) => void }) => (
    <button type="button" onClick={() => onTransferShuttles(7, [{ commodityId: 1, amount: 2 }])}>Shuttles umladen</button>
  ),
}));
vi.mock('./colonies/components/PanelFabrication', () => ({
  PanelFabrication: ({ onStartFabrication }: { onStartFabrication: (...args: unknown[]) => void }) => (
    <button type="button" onClick={() => onStartFabrication('module.x', 'MODULE', 10, 2)}>Fertigung starten</button>
  ),
}));
vi.mock('./colonies/components/ColonySandboxPanel', () => ({ ColonySandboxPanel: () => <div>Sandboxen zur Planung</div> }));

const colonyApiMocks = vi.hoisted(() => ({
  fetchCommodities: vi.fn(),
  fetchAvailableBuildings: vi.fn(),
  fetchAllBuildings: vi.fn(),
  fetchTerraforming: vi.fn(),
  fetchFieldCategories: vi.fn(),
  fetchShipClasses: vi.fn(),
  fetchColonies: vi.fn(),
  fetchColonyDetail: vi.fn(),
  fetchEnvironmentScan: vi.fn(),
  fetchBuildingRepairPreview: vi.fn(),
  fetchBuildingPreview: vi.fn(),
  repairBuilding: vi.fn(),
  repairDamagedBuildings: vi.fn(),
}));

const socketHandlers = vi.hoisted(
  () => new Map<string, (payload: unknown) => void>(),
);

vi.mock('./colonies/api', () => ({
  colonyApi: colonyApiMocks,
}));

vi.mock('../hooks/use-socket', () => ({
  useSocket: (event?: string, handler?: (payload: unknown) => void) => {
    if (event && handler) socketHandlers.set(event, handler);
  },
}));

const toastMock = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));

vi.mock('../components/Toast', () => ({
  useToast: () => toastMock,
}));

const commodities = [
  { id: 1, name: 'Erz', nameShort: 'ERZ', isSaveable: true },
  { id: 1001, name: 'Ausbildungsgrad', nameShort: 'AUS', isSaveable: false },
] as CommodityDef[];
const availableBuildings = [
  {
    id: 101,
    name: 'Solarkollektor',
    description: 'Energie fuer die Kolonie.',
    category: 'ENERGY',
    costs: { buildTime: 60 },
    allowedFieldTypes: [1],
    isUnique: false,
    production: [],
    bonuses: { energy: 0, population: 0, storage: 0 },
  },
] as BuildingDef[];
const airfieldBuilding = {
  ...availableBuildings[0],
  id: 102,
  name: 'Raumhafen',
  functions: [800400025],
} as BuildingDef;
const fabricationBuilding = {
  ...availableBuildings[0],
  id: 103,
  name: 'Fabrik',
  functions: [800400002],
} as BuildingDef;
const allBuildings: BuildingDef[] = [...availableBuildings, airfieldBuilding, fabricationBuilding];
const terraformingDefs: TerraformingDef[] = [];
const shipClasses: ShipClassDef[] = [];

function createDetail(
  energyCurrent: number,
  populationCurrent: number,
): ColonyDetailV2 {
  return {
    featureAccess: {
      tabs: {
        info: { visible: true },
        build: { visible: true },
        crew: { visible: false },
        buildingManagement: { visible: false },
        shipyard: { visible: false },
        fabrication: { visible: false },
        defense: { visible: false },
        hangar: { visible: false },
        events: { visible: false },
        settings: { visible: false },
      },
      functions: { present: [], active: [], groups: {} },
    },
    energy: { current: energyCurrent, max: 20, delta: 0 },
    storage: { current: 2, max: 10, delta: 0 },
    options: {
      name: 'Alpha',
      colonyMessage: null,
      populationLimit: 0,
      immigrationEnabled: true,
    },
    population: {
      current: populationCurrent,
      max: 30,
      growth: 0,
      workers: 0,
      available: 0,
      housing: 30,
      populationLimit: 0,
      immigrationEnabled: true,
    },
    inventory: [],
    productionDeltas: [],
    effects: [],
    research: { pointsPerTick: 0 },
    activeBuildJobs: [],
    orbitShips: [],
    social: {
      local: {
        primaryEffect: { commodityId: 1, name: 'A', value: 0 },
        secondaryEffect: { commodityId: 2, name: 'B', value: 0 },
        negativeEffect: 0,
        populationEffect: 0,
        misery: 0,
        miseryBreakdown: {
          workers: 0,
          fromWorkers: 0,
          fromUpgrades: 0,
          fromHousing: 0,
          total: 0,
        },
        miseryActive: false,
        lifeStandard: {
          commodityId: 3,
          name: 'C',
          value: 0,
          absolute: 0,
          percent: 0,
        },
        accountLifeStandard: {
          absolute: 0,
          population: 0,
          workers: 0,
          percent: 0,
        },
        generatedCrew: 0,
        workers: 0,
        population: 0,
      },
      global: {
        globalCrewLimit: 0,
        crewOnShips: 0,
        availableCrewOnColony: 0,
        inTraining: 0,
        trainableRemaining: 0,
      },
      calculatorDefaults: {
        primaryEffect: 0,
        secondaryEffect: 0,
        negativeEffect: 0,
        misery: 0,
        workers: 0,
        lifeStandardAbsolute: 0,
        accountPopulation: 0,
        population: 0,
        generatedCrew: 0,
      },
    },
    crew: {
      available: 0,
      assignedToColony: 0,
      inTraining: 0,
      localLimit: 0,
      globalLimit: 0,
      remainingGlobal: 0,
      trainableNow: 0,
      trainingQueue: [],
    },
    shipBuildQueue: [],
    shipyardQueue: [],
    availableShipModules: [],
    buildplans: [],
    activeFabricationFunctionIds: [],
    fabricationCatalog: [],
    fabricationQueue: [],
    shipyard: {
      unlocked: false,
      completed: false,
      inProgress: false,
      buildingId: 0,
      buildingName: '',
      fighterPresentFunctionIds: [],
      fighterActiveFunctionIds: [],
      presentFunctionIds: [],
      activeFunctionIds: [],
      repairPresentFunctionIds: [],
      repairActiveFunctionIds: [],
      shipClassLayouts: [],
    },
  };
}

function createColony(
  id: number,
  name: string,
  energy: number,
  population: number,
): Colony {
  return {
    id,
    name,
    energy,
    energyMax: 20,
    population,
    populationMax: 30,
    storageUsed: 2,
    storageMax: 10,
    locationLabel: `${name} System`,
    fields: [],
    storage: [],
    detailV2: createDetail(energy, population),
    celestialObject: { name, description: null, classId: 1 },
  };
}

function emitSocket(event: string, payload: unknown) {
  socketHandlers.get(event)?.(payload);
}

function createAirfieldColony(active: boolean): Colony {
  const colony = createColony(1, 'Alpha', 5, 10);
  colony.fields = [
    {
      id: 1,
      fieldIndex: 1,
      fieldType: 1,
      terrainTileId: null,
      layer: 'SURFACE',
      buildingId: airfieldBuilding.id,
      isBuilding: false,
      isActive: active,
      buildProgress: 100,
      buildFinishesAt: null,
      availableUpgrades: [],
    },
  ];
  const detail = colony.detailV2;
  if (!detail?.featureAccess) throw new Error('feature access fixture missing');
  detail.featureAccess.functions.groups.airfield = {
    presentFunctionIds: [4],
    activeFunctionIds: active ? [4] : [],
  };
  detail.hangar = {
    hasAirfield: active,
    hasFighterShipyard: false,
    inventory: [],
    buildable: [],
    startable: [],
    landableOrbitShips: [],
  };
  return colony;
}

function createFabricationColony(): Colony {
  const colony = createColony(1, 'Alpha', 5, 10);
  colony.fields = [
    {
      id: 1,
      fieldIndex: 1,
      fieldType: 1,
      terrainTileId: null,
      layer: 'SURFACE',
      buildingId: fabricationBuilding.id,
      isBuilding: false,
      isActive: true,
      buildProgress: 100,
      buildFinishesAt: null,
      availableUpgrades: [],
    },
  ];
  colony.detailV2!.featureAccess!.functions.groups.fabrication = {
    presentFunctionIds: [10],
    activeFunctionIds: [10],
  };
  return colony;
}

function createDamagedAirfieldColony(integrity: number, energy: number, stock: number): Colony {
  const colony = createAirfieldColony(false);
  const field = colony.fields![0];
  field.fieldIndex = 9;
  field.id = 9;
  field.integrity = integrity;
  field.maxIntegrity = 100;
  colony.fields = [field];
  colony.energy = energy;
  colony.detailV2!.energy.current = energy;
  colony.storage = [{ id: 1, commodityId: 1, amount: stock }];
  return colony;
}

describe('ColoniesPage socket refresh', () => {
  beforeEach(() => {
    socketHandlers.clear();
    for (const mock of Object.values(colonyApiMocks)) {
      mock.mockReset();
    }

    colonyApiMocks.fetchCommodities.mockResolvedValue(commodities);
    colonyApiMocks.fetchAvailableBuildings.mockResolvedValue(
      availableBuildings,
    );
    colonyApiMocks.fetchAllBuildings.mockResolvedValue(allBuildings);
    colonyApiMocks.fetchTerraforming.mockResolvedValue(terraformingDefs);
    colonyApiMocks.fetchFieldCategories.mockResolvedValue({
      tiles: {},
      anyCategories: [],
    });
    colonyApiMocks.fetchShipClasses.mockResolvedValue(shipClasses);
    colonyApiMocks.fetchEnvironmentScan.mockResolvedValue(null);
    colonyApiMocks.fetchBuildingRepairPreview.mockResolvedValue({
      fields: [],
      totalEnergyCost: 0,
      totalCosts: [],
    });
    colonyApiMocks.repairBuilding.mockResolvedValue({});
    colonyApiMocks.repairDamagedBuildings.mockResolvedValue({
      action: 'REPAIR',
      repaired: [],
      skipped: [],
      totalEnergyCost: 0,
      totalCosts: [],
      previewAfter: { fields: [], totalEnergyCost: 0, totalCosts: [] },
    });
  });

  describe('compact build workspace', () => {
    const preview = {
      limits: {colony: null, account: null},
      energy: {current: 4, preview: 10}, housing: {current: 30, preview: 30},
      workers: {current: 3, preview: 6}, commodities: [],
    };
    const buildings = [
      {...availableBuildings[0], bmCol: 4, allowedFieldTypes: [1, 10001], fieldAlternatives: [{fieldtype: 10001, alternateBuildingId: 105}]},
      {...availableBuildings[0], id: 104, bmCol: 4, name: 'Fusionsreaktor'},
    ];
    const bonusBuilding = {...buildings[0], id: 105, name: 'Bonus-Solarkollektor'};
    beforeEach(() => {
      useAuthStore.setState({user: {isAdmin: false, permissions: []} as never});
      const colony = createColony(1, 'Alpha', 100, 10);
      colony.fields = [
        {id: 1, fieldIndex: 1, fieldType: 1, terrainTileId: null, layer: 'SURFACE', buildingId: null, isBuilding: false, isActive: false, buildProgress: 0, buildFinishesAt: null},
        {id: 2, fieldIndex: 2, fieldType: 10001, terrainTileId: null, layer: 'SURFACE', buildingId: null, isBuilding: false, isActive: false, buildProgress: 0, buildFinishesAt: null},
        {id: 3, fieldIndex: 3, fieldType: 1, terrainTileId: null, layer: 'SURFACE', buildingId: airfieldBuilding.id, isBuilding: false, isActive: true, buildProgress: 0, buildFinishesAt: null},
      ];
      colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
      colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
      colonyApiMocks.fetchAvailableBuildings.mockResolvedValue(buildings);
      colonyApiMocks.fetchAllBuildings.mockResolvedValue([...buildings, bonusBuilding, airfieldBuilding]);
      colonyApiMocks.fetchBuildingPreview.mockResolvedValue(preview);
    });
    afterEach(() => vi.restoreAllMocks());

    const openBuild = async () => {
      render(<MemoryRouter initialEntries={['/colonies?selected=1']}><Routes><Route path="/colonies" element={<ColoniesPage />} /></Routes></MemoryRouter>);
      await screen.findByLabelText('Koloniefelder');
      fireEvent.click(screen.getByRole('button', {name: 'Baumenü'}));
      fireEvent.click(screen.getByRole('button', {name: 'Solarkollektor'}), {detail: 1, clientX: 820, clientY: 320});
    };

    it('opens the details at the chosen building on an ultrawide monitor', async () => {
      const previousWidth = window.innerWidth;
      window.innerWidth = 3440;
      try {
        await openBuild();
        expect(screen.getByRole('dialog').style.left).toBe('832px');
        expect(screen.getByRole('dialog').style.top).toBe('332px');
        expect(screen.queryByRole('tablist', {name: 'Gebäudekategorien'})).toBeNull();
        fireEvent.click(screen.getByRole('button', {name: 'Fusionsreaktor'}), {detail: 1, clientX: 1100, clientY: 400});
        expect(screen.getByRole('dialog').style.left).toBe('1112px');
        expect(screen.getByRole('dialog').style.top).toBe('412px');
      } finally {
        window.innerWidth = previousWidth;
      }
    });

    it('retains the bonus-field preview when the pointer leaves the map', async () => {
      await openBuild();
      const normalField = screen.getByRole('button', { name: 'Feld 1' });
      const bonusField = screen.getByRole('button', { name: 'Feld 2' });
      fireEvent.mouseEnter(normalField);
      expect(within(normalField).getByTestId('field-build-preview').getAttribute('src')).toMatch(/101\.png$/);
      fireEvent.mouseLeave(normalField);
      fireEvent.mouseEnter(bonusField);
      expect(within(bonusField).getByTestId('field-build-preview').getAttribute('src')).toMatch(/105\.png$/);
      await waitFor(() => expect(colonyApiMocks.fetchBuildingPreview).toHaveBeenCalledWith(1, 105, 2));
      fireEvent.mouseLeave(bonusField);
      expect(screen.queryByTestId('field-build-preview')).toBeNull();
      expect(within(screen.getByRole('dialog')).getByText('Bonus-Solarkollektor')).toBeTruthy();
      expect(screen.getByText('Vorschau für Feld 2')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', {name: 'Fusionsreaktor'}));
      expect(screen.queryByText('Vorschau für Feld 2')).toBeNull();
      fireEvent.mouseEnter(bonusField);
      expect(screen.queryByTestId('field-build-preview')).toBeNull();
      fireEvent.keyDown(window, {key: 'Escape'});
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByText('Baumodus')).toBeNull();
    });

    it('ignores a late response from a previous building selection', async () => {
      let resolveFirst: (value: typeof preview) => void = () => { throw new Error('Request not started'); };
      colonyApiMocks.fetchBuildingPreview.mockImplementationOnce(() => new Promise<typeof preview>((resolve) => {resolveFirst = resolve;}));
      await openBuild();
      await waitFor(() => expect(colonyApiMocks.fetchBuildingPreview).toHaveBeenCalledWith(1, 101, undefined));
      fireEvent.click(screen.getByRole('button', {name: 'Fusionsreaktor'}));
      await waitFor(() => expect(screen.queryByText('Vorschau wird geladen…')).toBeNull());
      await act(async () => resolveFirst({...preview, energy: {current: 0, preview: 999}}));
      expect(screen.queryByText('+999')).toBeNull();
      expect(within(screen.getByRole('region', {name: 'Vorschau Koloniebilanz'})).getByText('+10')).toBeTruthy();
    });

    it('shows a preview error while keeping placement available', async () => {
      colonyApiMocks.fetchBuildingPreview.mockRejectedValue(new Error('offline'));
      await openBuild();
      expect(await screen.findByText('Vorschau konnte nicht geladen werden.')).toBeTruthy();
      expect(screen.getByRole('button', {name: 'Feld 1'})).toBeTruthy();
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('preserves demolition confirmation, activation choice, and repeated placement', async () => {
      const post = vi.spyOn(api, 'post').mockResolvedValue({});
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
      await openBuild();
      fireEvent.click(screen.getByRole('checkbox', {name: 'Nach Fertigstellung deaktivieren'}));
      fireEvent.click(screen.getByRole('button', {name: 'Feld 3: Raumhafen'}));
      expect(post).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', {name: 'Feld 3: Raumhafen'}));
      await waitFor(() => expect(post).toHaveBeenCalledWith('/colonies/1/build', {fieldIndex: 3, buildingId: 101, activateAfterBuild: false}));
      expect(confirm).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole('button', {name: 'Feld 1'}));
      await waitFor(() => expect(post).toHaveBeenCalledWith('/colonies/1/build', {fieldIndex: 1, buildingId: 101, activateAfterBuild: false}));
      expect(screen.getByRole('dialog')).toBeTruthy();
    });
  });

  it('hides the sandbox switch without the COLONY_SANDBOX grant', async () => {
    useAuthStore.setState({ user: { isAdmin: false, permissions: [] } as never });
    colonyApiMocks.fetchColonies.mockResolvedValue([createColony(1, 'Alpha', 5, 10)]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(createColony(1, 'Alpha', 5, 10));
    render(<MemoryRouter initialEntries={['/colonies?selected=1']}><Routes><Route path="/colonies" element={<ColoniesPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByLabelText('Koloniefelder')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sandbox' })).toBeNull();
  });

  it('renders the page header with breadcrumb and title for the selected colony', async () => {
    useAuthStore.setState({ user: { isAdmin: false, permissions: [] } as never });
    colonyApiMocks.fetchColonies.mockResolvedValue([createColony(1, 'Alpha', 5, 10)]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(createColony(1, 'Alpha', 5, 10));
    render(<MemoryRouter initialEntries={['/colonies?selected=1']}><Routes><Route path="/colonies" element={<ColoniesPage />} /></Routes></MemoryRouter>);

    expect(await screen.findByLabelText('Koloniefelder')).toBeTruthy();
    const header = screen.getByRole('link', { name: 'Kolonien' }).closest('header') as HTMLElement;
    expect(header.textContent).toContain('Kolonien / Alpha');
    expect(document.title).toBe('Alpha · Star Wars Universe');
  });

  describe('action results (sh-AUD-09a)', () => {
    const renderPage = () =>
      render(<MemoryRouter initialEntries={['/colonies?selected=1']}><Routes><Route path="/colonies" element={<ColoniesPage />} /></Routes></MemoryRouter>);
    const box = () => screen.getByRole('heading', { name: 'Meldung' }).closest('section') as HTMLElement;
    beforeEach(() => {
      useAuthStore.setState({ user: { isAdmin: false, permissions: [] } as never });
      toastMock.info.mockReset();
    });
    afterEach(() => vi.restoreAllMocks());

    it('shows every line of a multi-line fabrication result in the Meldungsbox', async () => {
      const colony = createFabricationColony();
      colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
      colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
      const post = vi.spyOn(api, 'post').mockResolvedValue({ message: 'Zeile eins\nZeile zwei\nZeile drei' });
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'Feld 1: Fabrik' }));
      fireEvent.click(screen.getByRole('button', { name: 'Modulherstellung' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fertigung starten' }));

      expect(await screen.findByText('Zeile zwei')).toBeTruthy();
      expect(box().textContent).toContain('Zeile eins');
      expect(box().textContent).toContain('Zeile drei');
      expect(post).toHaveBeenCalledWith('/colonies/1/fabrication-queue', expect.objectContaining({ itemKey: 'module.x', amount: 2 }));
      expect(toastMock.info).not.toHaveBeenCalled();
    });

    it('keeps a single-line fabrication confirmation as a toast', async () => {
      const colony = createFabricationColony();
      colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
      colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
      vi.spyOn(api, 'post').mockResolvedValue({ message: 'Fertigung gestartet' });
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'Feld 1: Fabrik' }));
      fireEvent.click(screen.getByRole('button', { name: 'Modulherstellung' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fertigung starten' }));

      await waitFor(() => expect(toastMock.info).toHaveBeenCalledWith('Fertigung gestartet'));
    });

    it.each([
      ['a multi-line', 'Zeile eins\nZeile zwei'],
      ['even a single-line', 'Zeile zwei'],
    ])('shows %s shuttle transfer result in the Meldungsbox', async (_label, message) => {
      const colony = createColony(1, 'Alpha', 5, 10);
      colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
      colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
      const post = vi.spyOn(api, 'post').mockResolvedValue({ message });
      renderPage();

      fireEvent.click(await screen.findByRole('button', { name: 'Shuttles umladen' }));

      expect(await screen.findByText('Zeile zwei')).toBeTruthy();
      for (const line of message.split('\n')) expect(box().textContent).toContain(line);
      expect(post).toHaveBeenCalledWith('/colonies/1/orbit/ships/7/shuttles', { items: [{ commodityId: 1, amount: 2 }] });
      expect(toastMock.info).not.toHaveBeenCalled();
    });
  });

  it('switches from the live colony to the sandbox and back', async () => {
    useAuthStore.setState({ user: { isAdmin: false, permissions: ['COLONY_SANDBOX'] } as never });
    colonyApiMocks.fetchColonies.mockResolvedValue([createColony(1, 'Alpha', 5, 10)]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(createColony(1, 'Alpha', 5, 10));
    render(<MemoryRouter initialEntries={['/colonies?selected=1']}><Routes><Route path="/colonies" element={<ColoniesPage />} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Sandbox' }));
    expect(screen.getByText('Sandboxen zur Planung')).toBeTruthy();
    expect(screen.queryByLabelText('Koloniefelder')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Kolonie' }));
    expect(screen.getByLabelText('Koloniefelder')).toBeTruthy();
    expect(screen.queryByText('Sandboxen zur Planung')).toBeNull();
  });

  it('refreshes overview and selected detail for matching COLONY_UPDATED', async () => {
    colonyApiMocks.fetchColonies
      .mockResolvedValueOnce([createColony(1, 'Alpha', 5, 10)])
      .mockResolvedValueOnce([createColony(1, 'Alpha', 8, 12)]);
    colonyApiMocks.fetchColonyDetail
      .mockResolvedValueOnce(createColony(1, 'Alpha', 5, 10))
      .mockResolvedValueOnce(createColony(1, 'Alpha', 8, 12));

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energie')).toBeTruthy();
    expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(1);

    emitSocket('COLONY_UPDATED', { colonyId: 1 });

    await waitFor(() => {
      expect(colonyApiMocks.fetchColonies).toHaveBeenCalledTimes(2);
      expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps the pending environment scan when a background reload arrives first', async () => {
    let failScan: (reason: Error) => void = () => undefined;
    colonyApiMocks.fetchColonies.mockResolvedValue([createColony(1, 'Alpha', 5, 10)]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(createColony(1, 'Alpha', 5, 10));
    colonyApiMocks.fetchEnvironmentScan.mockReturnValueOnce(
      new Promise((_resolve, reject) => (failScan = reject)),
    );
    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Energie')).toBeTruthy();

    emitSocket('COLONY_UPDATED', { colonyId: 1 });
    await waitFor(() =>
      expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(2),
    );
    failScan(new Error('Scan gestört'));

    expect(await screen.findByText(/Scan gestört/)).toBeTruthy();
    expect(colonyApiMocks.fetchEnvironmentScan).toHaveBeenCalledTimes(1);
  });

  it('repairs a selected field and refreshes the list and dialog details in place', async () => {
    const before = createDamagedAirfieldColony(70, 5, 5);
    const after = createDamagedAirfieldColony(100, 3, 3);
    const preview = {
      fields: [
        {
          fieldIndex: 9,
          buildingId: airfieldBuilding.id,
          buildingName: airfieldBuilding.name,
          integrity: 70,
          maxIntegrity: 100,
          damageRatio: 0.3,
          energyCost: 2,
          costs: [{ commodityId: 1, amount: 2 }],
          repairable: true,
        },
      ],
      totalEnergyCost: 2,
      totalCosts: [{ commodityId: 1, amount: 2 }],
    };
    colonyApiMocks.fetchColonies
      .mockResolvedValueOnce([before])
      .mockResolvedValueOnce([after]);
    colonyApiMocks.fetchColonyDetail
      .mockResolvedValueOnce(before)
      .mockResolvedValueOnce(after);
    colonyApiMocks.fetchBuildingRepairPreview.mockResolvedValue(preview);
    colonyApiMocks.repairBuilding.mockResolvedValue(after.fields![0]);

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Feld 9: Raumhafen (deaktiviert) (beschädigt)',
      }),
    );
    expect(await screen.findByRole('button', { name: 'Reparieren' })).toBeTruthy();
    expect(screen.getByText('5/20')).toBeTruthy();
    expect(
      screen.getByRole('listitem', { name: 'Erz Lagerbestand' }).textContent,
    ).toContain('5');
    expect(colonyApiMocks.fetchBuildingRepairPreview).toHaveBeenCalledWith(
      1,
      [9],
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reparieren' }));

    await waitFor(() => {
      expect(colonyApiMocks.repairBuilding).toHaveBeenCalledWith(1, 9);
      expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(2);
      expect(colonyApiMocks.fetchColonies).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.getByRole('dialog', { name: 'Feld 9 - Informationen' }),
    ).toBeTruthy();
    expect(await screen.findByText('Integrität: 100/100')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reparieren' })).toBeNull();
    expect(await screen.findByText('3/20')).toBeTruthy();
    await waitFor(() => {
      expect(
        screen.getByRole('listitem', { name: 'Erz Lagerbestand' }).textContent,
      ).toContain('3');
    });
  });

  it('does not navigate back to a colony when repair finishes after leaving it', async () => {
    const colony = createDamagedAirfieldColony(70, 5, 5);
    let resolveRepair!: (value: unknown) => void;
    const pendingRepair = new Promise<unknown>((resolve) => {
      resolveRepair = resolve;
    });
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
    colonyApiMocks.fetchBuildingRepairPreview.mockResolvedValue({
      fields: [
        {
          fieldIndex: 9,
          buildingId: airfieldBuilding.id,
          buildingName: airfieldBuilding.name,
          integrity: 70,
          maxIntegrity: 100,
          damageRatio: 0.3,
          energyCost: 2,
          costs: [{ commodityId: 1, amount: 2 }],
          repairable: true,
        },
      ],
      totalEnergyCost: 2,
      totalCosts: [{ commodityId: 1, amount: 2 }],
    });
    colonyApiMocks.repairBuilding.mockReturnValueOnce(pendingRepair);

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Feld 9: Raumhafen (deaktiviert) (beschädigt)',
      }),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Reparieren' }));
    expect(colonyApiMocks.repairBuilding).toHaveBeenCalledWith(1, 9);

    fireEvent.click(screen.getByRole('button', { name: 'Dialog schließen' }));
    fireEvent.click(screen.getByRole('button', { name: '← Kolonien' }));
    expect(await screen.findByText('Kolonien')).toBeTruthy();

    await act(async () => resolveRepair(colony.fields![0]));
    await waitFor(() => {
      expect(colonyApiMocks.fetchColonies).toHaveBeenCalledTimes(2);
    });
    expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Koloniefelder')).toBeNull();
    expect(screen.getByText('Kolonien')).toBeTruthy();
  });

  it('refreshes only overview for foreign COLONY_UPDATED ids', async () => {
    colonyApiMocks.fetchColonies
      .mockResolvedValueOnce([
        createColony(1, 'Alpha', 5, 10),
        createColony(2, 'Beta', 7, 9),
      ])
      .mockResolvedValueOnce([
        createColony(1, 'Alpha', 5, 10),
        createColony(2, 'Beta', 9, 11),
      ]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(
      createColony(1, 'Alpha', 5, 10),
    );

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Energie')).toBeTruthy();
    expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(1);

    emitSocket('COLONY_UPDATED', { colonyId: 2 });

    await waitFor(() => {
      expect(colonyApiMocks.fetchColonies).toHaveBeenCalledTimes(2);
    });
    expect(colonyApiMocks.fetchColonyDetail).toHaveBeenCalledTimes(1);
  });

  it('closes hangar context when a socket refresh removes active access', async () => {
    const activeColony = createAirfieldColony(true);
    const inactiveColony = createAirfieldColony(false);
    colonyApiMocks.fetchColonies.mockResolvedValue([activeColony]);
    colonyApiMocks.fetchColonyDetail
      .mockResolvedValueOnce(activeColony)
      .mockResolvedValueOnce(inactiveColony);

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(
      await screen.findByRole('button', { name: 'Feld 1: Raumhafen' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Hangar öffnen' }));
    expect(screen.getByText('Jäger-Hangar')).toBeTruthy();

    emitSocket('COLONY_UPDATED', { colonyId: 1 });

    await waitFor(() => expect(screen.queryByText('Jäger-Hangar')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Planet' })).toBeTruthy();
  });

  it('leads from a spaceport through hull building and launching back to the same yard overview', async () => {
    const AIRFIELD = 800400025;
    const FIGHTER_YARD = 800400026;
    const CORVETTE_YARD = 800400027;
    const colony = createAirfieldColony(true);
    const detail = colony.detailV2!;
    const group = (ids: number[]) => ({ presentFunctionIds: ids, activeFunctionIds: ids });
    Object.assign(detail.featureAccess!.functions.groups, {
      airfield: group([AIRFIELD]), fighterShipyards: group([FIGHTER_YARD]), shipyards: group([CORVETTE_YARD]),
    });
    detail.shipyard = {
      ...detail.shipyard, ...group([CORVETTE_YARD]),
      fighterPresentFunctionIds: [FIGHTER_YARD], fighterActiveFunctionIds: [FIGHTER_YARD],
    } as typeof detail.shipyard;
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
    const functions = airfieldBuilding.functions;
    airfieldBuilding.functions = [AIRFIELD, FIGHTER_YARD];
    try {
      render(
        <MemoryRouter initialEntries={['/colonies?selected=1']}>
          <Routes>
            <Route path="/colonies" element={<ColoniesPage />} />
          </Routes>
        </MemoryRouter>,
      );
      const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
      const inFighterYard = () => {
        expect(screen.getByText('Jäger-Hangar')).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Schiffdemontage/ })).toBeTruthy();
      };
      fireEvent.click(await screen.findByRole('button', { name: 'Feld 1: Raumhafen' }));
      expect(screen.queryByRole('button', { name: 'Hangar öffnen' })).toBeNull();
      click('Werft öffnen');
      inFighterYard();
      for (const action of [/^Rumpfbau/, /^Starten/]) {
        click(action);
        click('← Jäger-Hangar');
        inFighterYard();
      }
      click('← Werften');
      expect(screen.getByText('Jäger-Hangar')).toBeTruthy();
      expect(screen.getByText('Korvetten-Werft')).toBeTruthy();
      expect(screen.queryByText(/Werft #/)).toBeNull();
    } finally {
      airfieldBuilding.functions = functions;
    }
  });

  it('leads from a landing pad hangar to the yard overview and back', async () => {
    const colony = createAirfieldColony(true);
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Feld 1: Raumhafen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hangar öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: '← Werften' }));
    expect(screen.queryByText(/Werft #/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hangar öffnen' }));
    expect(screen.getByRole('button', { name: /^Starten/ })).toBeTruthy();
  });

  it('shows zero-stock production resources but not effects', async () => {
    const colony = createColony(1, 'Alpha', 5, 10);
    colony.detailV2!.productionDeltas = [
      { commodityId: 1, name: 'Erz', nameShort: 'ERZ', amount: 15 },
      {
        commodityId: 1001,
        name: 'Ausbildungsgrad',
        nameShort: 'AUS',
        amount: 1,
      },
    ];
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Lagerraum')).toBeTruthy();
    const storageRow = screen.getByRole('listitem', {
      name: 'Erz Lagerbestand',
    });
    expect(storageRow.textContent).toContain('0');
    expect(storageRow.textContent).toContain('+15');
    expect(screen.queryByTitle('Ausbildungsgrad')).toBeNull();
  });

  it('keeps colony detail visible when the environment scan fails', async () => {
    const colony = createColony(1, 'Alpha', 5, 10);
    colony.starSystem = {
      id: 7,
      name: 'Testsystem',
      systemTypeId: 1,
      systemTypeName: 'Gelber Stern',
      maxX: 4,
      maxY: 4,
    };
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
    colonyApiMocks.fetchEnvironmentScan.mockRejectedValue(
      new Error('Umgebungsscan nicht verfügbar'),
    );

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Lagerraum')).toBeTruthy();
    expect(screen.getByText('Bevölkerung')).toBeTruthy();
    expect(screen.getByText('Umgebungsscan nicht verfügbar')).toBeTruthy();
  });

  it('does not block colony detail while the environment scan is pending', async () => {
    const colony = createColony(1, 'Alpha', 5, 10);
    colony.starSystem = {
      id: 7,
      name: 'Testsystem',
      systemTypeId: 1,
      systemTypeName: 'Gelber Stern',
      maxX: 4,
      maxY: 4,
    };
    colonyApiMocks.fetchColonies.mockResolvedValue([colony]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(colony);
    colonyApiMocks.fetchEnvironmentScan.mockReturnValue(
      new Promise(() => undefined),
    );

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Lagerraum')).toBeTruthy();
    expect(screen.getByText('Bevölkerung')).toBeTruthy();
  });

  it('removes shield strength after a socket refresh removes shield functions', async () => {
    const shielded = createColony(1, 'Alpha', 5, 10);
    shielded.detailV2!.defense = {
      shields: { current: 25, max: 100, frequency: null },
      activeFunctionIds: [],
      energyPhalanx: false,
      particlePhalanx: false,
      antiParticle: false,
      torpedoTypeId: null,
    };
    shielded.detailV2!.featureAccess!.functions.present = [
      {
        id: 800400016,
        key: 'SHIELD_GENERATOR',
        name: 'Schildgenerator',
        buildingIds: [1],
      },
    ];
    const unshielded = createColony(1, 'Alpha', 5, 10);
    unshielded.detailV2!.defense = shielded.detailV2!.defense;
    colonyApiMocks.fetchColonies.mockResolvedValue([shielded]);
    colonyApiMocks.fetchColonyDetail
      .mockResolvedValueOnce(shielded)
      .mockResolvedValueOnce(unshielded);

    render(
      <MemoryRouter initialEntries={['/colonies?selected=1']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('progressbar', { name: 'Schildstärke' }),
    ).toBeTruthy();
    emitSocket('COLONY_UPDATED', { colonyId: 1 });

    await waitFor(() =>
      expect(
        screen.queryByRole('progressbar', { name: 'Schildstärke' }),
      ).toBeNull(),
    );
    expect(screen.getByText('Lagerraum')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Informationen' })).toBeTruthy();
  });

  it('reloads available buildings on TICK only', async () => {
    colonyApiMocks.fetchColonies.mockResolvedValue([
      createColony(1, 'Alpha', 5, 10),
    ]);
    colonyApiMocks.fetchColonyDetail.mockResolvedValue(
      createColony(1, 'Alpha', 5, 10),
    );

    render(
      <MemoryRouter initialEntries={['/colonies']}>
        <Routes>
          <Route path="/colonies" element={<ColoniesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Alpha')).toBeTruthy();
    const initialBuildingCalls =
      colonyApiMocks.fetchAvailableBuildings.mock.calls.length;

    emitSocket('TICK', { tick: 42 });

    await waitFor(() => {
      expect(
        colonyApiMocks.fetchAvailableBuildings.mock.calls.length,
      ).toBeGreaterThan(initialBuildingCalls);
    });
    expect(colonyApiMocks.fetchColonyDetail).not.toHaveBeenCalled();
  });
});
