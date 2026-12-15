import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type {
  AdminGameDataReferences,
  CatalogEditorSchema,
} from '@swuniverse/shared';
import { api } from '../services/api';
import { AdminGameDataPage } from './admin-game-data';

vi.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {},
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const xWing = {
  key: 'REBEL_FIGHTER_X_WING',
  name: 'X-Wing',
  category: 'FIGHTER',
  role: 'FIGHTER',
  buildMode: 'HULL',
  sizeClass: 1,
  factionKey: 'REBEL_ALLIANCE',
  unlockTechId: null,
  buildTimeTicks: 30,
  cargoCapacity: 50,
  crewMin: 1,
  crewMax: 2,
  hullBase: 120,
  shieldBase: 25,
  epsBase: 15,
  batteryBase: 10,
  reactorBase: 35,
  warpdriveBase: 2,
  evadeBase: 15,
  hitChanceBase: 80,
  sensorRangeBase: 4,
  torpedoStorageBase: 10,
  flightEnergyCost: 0,
  starterAllowed: true,
  isNpc: false,
  buildCosts: [],
  crewFromClass: true,
};
const bWing = {
  ...xWing,
  key: 'REBEL_FIGHTER_B_WING',
  name: 'B-Wing',
  crewMin: 1,
  crewMax: 2,
  hullBase: 200,
};
const layout = {
  shipClassKey: xWing.key,
  layoutKey: 'fighter-layout',
  imageKey: 'fighter-layout',
  slots: [
    {
      slotId: 'hull',
      moduleCategory: 'HULL',
      label: 'Hülle',
      anchorX: 50,
      anchorY: 50,
      calloutSide: 'top',
      order: 0,
    },
    {
      slotId: 'shields',
      moduleCategory: 'SHIELDS',
      label: 'Schilde',
      anchorX: 30,
      anchorY: 30,
      calloutSide: 'left',
      order: 1,
    },
  ],
};
const hangar = {
  shipClassKey: xWing.key,
  crewRequired: 1,
  hangarCommodityId: 901,
  displayName: 'X-Wing-Rumpf',
  airfieldFunctionId: 4,
  startEnergyCost: 10,
  startCosts: [],
  buildEnergyCost: 90,
  buildCosts: [],
  defaultModuleCommodityIds: [801, 801],
  defaultTorpedoCommodityId: null,
  defaultTorpedoAmount: 0,
};
const module = {
  name: 'Laser',
  description: 'Laser module',
  category: 'WEAPONS',
  maxLevel: 3,
  public: { baseSpeed: 5 },
  secret: { tibannaConsumption: 0 },
  costs: {
    credits: 1,
    durastahl: 2,
    kyberKristalle: 3,
    tibannaGas: 4,
    beskar: 5,
    kristallinesSilizium: 6,
    energiemodule: 7,
    buildTime: 8,
  },
  research: { name: 'Empire Tech', level: 2 },
};
const item = {
  itemKey: 'item.laser',
  queueType: 'MODULE',
  displayName: 'Laser output',
  outputCommodityId: 801,
  outputAmount: 1,
  moduleType: 'Laser',
  moduleCategory: 'WEAPONS',
  shipyardType: 'SPECIAL',
  shipyardGroup: 'CORE_SYSTEMS',
  moduleLevel: 2,
  faction: 'GALACTIC_EMPIRE',
  researchId: 700,
  buildingFunctionIds: [],
  durationSeconds: 0,
  costs: [],
  commodityName: 'Laser output',
  stuModuleId: 88,
  stuName: 'Old name',
  stuSourceCommodityId: 89,
  stuSourceTechId: 90,
  stuRawName: 'Legacy',
  source: 'legacy',
  costSource: 'legacy costs',
  durationSource: 'legacy time',
};
const stats = {
  outputCommodityId: 801,
  level: 2,
  shipyardType: 'SPECIAL',
  shipyardGroup: 'CORE_SYSTEMS',
  upgradeFactor: 1,
  downgradeFactor: 1,
  crew: 0,
  energyCost: 0,
  defaultFactor: 1,
  factionId: null,
  systemType: null,
  npcCommodity: false,
  bound: false,
};

const references: AdminGameDataReferences = {
  commodities: [
    { id: 801, name: 'Laser output' },
    { id: 802, name: 'Ion output' },
    { id: 901, name: 'X-Wing hull' },
    { id: 902, name: 'Durasteel' },
  ],
  shipClasses: [
    { key: xWing.key, name: 'X-Wing' },
    { key: bWing.key, name: 'B-Wing' },
    { key: 'REBEL_CONSTRUCTION', name: 'Konstrukt' },
  ],
  modules: [{ name: 'Laser' }, { name: 'Ion Cannon' }],
  moduleOutputs: [
    {
      commodityId: 801,
      name: 'Laser output',
      shipyardType: 'SPECIAL',
      moduleLevel: 2,
    },
    {
      commodityId: 802,
      name: 'Ion output',
      shipyardType: 'ENERGY_WEAPON',
      moduleLevel: 1,
    },
  ],
  technologies: [
    { id: 700, name: 'Empire Tech', faction: 'GALACTIC_EMPIRE' },
    { id: 700, name: 'Shared Tech', faction: 'SHARED' },
    { id: 700, name: 'Rebel Tech', faction: 'REBEL_ALLIANCE' },
    { id: 701, name: 'Empire Next', faction: 'GALACTIC_EMPIRE' },
  ],
  buildingFunctions: [
    { id: 4, name: 'Flugfeld' },
    { id: 5, name: 'Werft' },
  ],
  buildings: [{ id: 10, name: 'Koloniezentrum' }],
  factions: [
    { id: 1, key: 'GALACTIC_EMPIRE', name: 'Galaktisches Imperium' },
    { id: 2, key: 'REBEL_ALLIANCE', name: 'Rebellenallianz' },
  ],
  torpedoCommodities: [{ commodityId: 990, name: 'Protonentorpedo' }],
};

type Datasets = {
  ship?: Partial<{
    rumps: Record<string, unknown>[];
    classes: Record<string, unknown>[];
    layouts: Record<string, unknown>[];
    hangar: Record<string, unknown>[];
  }>;
  fabrication?: Partial<{
    modules: Record<string, unknown>[];
    items: Record<string, unknown>[];
    stats: Record<string, unknown>[];
  }>;
  references?: AdminGameDataReferences;
};

function renderEditor(overrides: Datasets = {}) {
  const ship = {
    rumps: [
      {
        shipClassKey: 'REBEL_CONSTRUCTION',
        positions: { COMMAND: 1 },
        moduleRules: {},
        fullyLoadedStart: false,
      },
    ],
    classes: [xWing, bWing],
    layouts: [layout],
    hangar: [hangar],
    ...overrides.ship,
  };
  const fabrication = {
    modules: [module],
    items: [item],
    stats: [stats],
    ...overrides.fabrication,
  };
  const refs = overrides.references ?? references;
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path.endsWith('/references')) return Promise.resolve(refs) as never;
    if (path.endsWith('/fabrication'))
      return Promise.resolve(fabrication) as never;
    return Promise.resolve(ship) as never;
  });
  vi.mocked(api.post).mockResolvedValue({} as never);
  vi.mocked(api.put).mockResolvedValue({} as never);
  vi.mocked(api.delete).mockResolvedValue({} as never);
  return render(
    <MemoryRouter>
      <AdminGameDataPage />
    </MemoryRouter>,
  );
}

function tab(label: string) {
  return screen.getByRole('button', { name: label });
}

function entryButton(label: string) {
  return within(screen.getByLabelText('Einträge')).getByRole('button', {
    name: label,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe('AdminGameDataPage', () => {
  it('loads references once, lazy-loads fabrication and searches SWU keys', async () => {
    renderEditor();
    expect(
      await screen.findByRole('button', { name: 'REBEL_CONSTRUCTION' }),
    ).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/admin/game-data/ship-building');
    expect(api.get).toHaveBeenCalledWith('/admin/game-data/references');
    expect(api.get).not.toHaveBeenCalledWith('/admin/game-data/fabrication');

    fireEvent.change(screen.getByLabelText('Einträge suchen'), {
      target: { value: 'REBEL_CONSTRUCTION' },
    });
    expect(entryButton('REBEL_CONSTRUCTION')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'REBEL_FIGHTER_X_WING' }),
    ).toBeNull();
    fireEvent.click(tab('Module'));
    expect(await screen.findByRole('button', { name: 'Laser' })).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/admin/game-data/fabrication');
    expect(
      vi
        .mocked(api.get)
        .mock.calls.filter(([path]) => path.endsWith('/references')),
    ).toHaveLength(1);
  });

  it('preserves a partial rump on save and offers no record deletion', async () => {
    const partial = {
      shipClassKey: 'REBEL_CONSTRUCTION',
      positions: { COMMAND: 1 },
      moduleRules: {},
      fullyLoadedStart: false,
    };
    renderEditor({ ship: { rumps: [partial] } });
    fireEvent.click(
      await screen.findByRole('button', { name: 'REBEL_CONSTRUCTION' }),
    );
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/rumps/REBEL_CONSTRUCTION',
        partial,
      ),
    );
  });

  it('saves structured crew positions and module rules without adding rump base values', async () => {
    renderEditor();
    fireEvent.click(
      await screen.findByRole('button', { name: 'REBEL_CONSTRUCTION' }),
    );
    fireEvent.change(screen.getByLabelText('Crewposten hinzufügen'), {
      target: { value: 'CAPTAIN' },
    });
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Crewposten' })).getByRole(
        'button',
        { name: 'Hinzufügen' },
      ),
    );
    fireEvent.change(screen.getByLabelText('CAPTAIN Plätze'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText('Modulregel hinzufügen'), {
      target: { value: 'HULL' },
    });
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Modulregeln' })).getByRole(
        'button',
        { name: 'Hinzufügen' },
      ),
    );
    fireEvent.change(screen.getByLabelText('HULL Modulstufe'), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText('HULL Pflichtanzahl'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('HULL Maximum'), {
      target: { value: '2' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/rumps/REBEL_CONSTRUCTION',
        {
          shipClassKey: 'REBEL_CONSTRUCTION',
          positions: { COMMAND: 1, CAPTAIN: 2 },
          moduleRules: { HULL: { level: 2, mandatory: 1, min: 0, max: 2 } },
          fullyLoadedStart: false,
        },
      ),
    );
  });

  it('saves X-Wing crew 1/5 without changing the B-Wing record', async () => {
    renderEditor();
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.click(await screen.findByRole('button', { name: 'X-Wing' }));
    fireEvent.change(screen.getByLabelText('Mindestcrew'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Maximalcrew'), {
      target: { value: '5' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    const expectedPayload = Object.fromEntries(
      Object.entries(xWing).filter(([field]) => field !== 'crewFromClass'),
    ) as Record<string, unknown>;
    expectedPayload.crewMax = 5;
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        `/admin/game-data/classes/${xWing.key}`,
        expectedPayload,
      ),
    );
    expect(api.put).not.toHaveBeenCalledWith(
      `/admin/game-data/classes/${bWing.key}`,
      expect.anything(),
    );
    const body = vi.mocked(api.put).mock.calls[0][1];
    expect(body).not.toHaveProperty('crewFromClass');
    fireEvent.click(await screen.findByRole('button', { name: 'B-Wing' }));
    expect(
      (screen.getByLabelText('Mindestcrew') as HTMLInputElement).value,
    ).toBe('1');
    expect(
      (screen.getByLabelText('Maximalcrew') as HTMLInputElement).value,
    ).toBe('2');
  });

  it('rejects blank crew and inverted crew limits before sending a request', async () => {
    renderEditor();
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.click(await screen.findByRole('button', { name: 'X-Wing' }));
    fireEvent.change(screen.getByLabelText('Mindestcrew'), {
      target: { value: '' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Mindestcrew',
    );
    expect(api.put).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Mindestcrew'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText('Maximalcrew'), {
      target: { value: '1' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Maximalcrew muss mindestens',
    );
    expect(api.put).not.toHaveBeenCalled();
  });

  it('keeps zero values and empty cost rows in a new class payload', async () => {
    renderEditor();
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.click(screen.getByRole('button', { name: 'Neu anlegen' }));
    fireEvent.change(screen.getByLabelText('Schlüssel'), {
      target: { value: 'REBEL_NEW_FIGHTER' },
    });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New fighter' },
    });
    fireEvent.change(screen.getByLabelText('Rolle'), {
      target: { value: 'FIGHTER' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/game-data/classes',
        expect.objectContaining({
          key: 'REBEL_NEW_FIGHTER',
          crewMin: 0,
          crewMax: 0,
          buildCosts: [],
        }),
      ),
    );
    expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty('station');
  });

  it('adds, removes and reorders layout slots while retaining drafts after server errors', async () => {
    renderEditor();
    fireEvent.click(tab('Slots'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'fighter-layout' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Slot 2 nach oben' }));
    fireEvent.click(screen.getByRole('button', { name: 'Slot hinzufügen' }));
    fireEvent.change(screen.getByLabelText('Slot 3 Schlüssel'), {
      target: { value: 'extra' },
    });
    fireEvent.change(screen.getByLabelText('Slot 3 Beschriftung'), {
      target: { value: 'Extra' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Slot 3 entfernen' }));
    vi.mocked(api.put).mockRejectedValueOnce(new Error('layout failed'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(
      (screen.getByLabelText('Layoutschlüssel') as HTMLInputElement).value,
    ).toBe('fighter-layout');
    expect(api.put).toHaveBeenCalledWith(
      `/admin/game-data/layouts/${xWing.key}`,
      expect.objectContaining({
        slots: [
          expect.objectContaining({ slotId: 'hull', order: 1 }),
          expect.objectContaining({ slotId: 'shields', order: 0 }),
        ],
      }),
    );
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull();
  });

  it('preserves an empty layout slot list', async () => {
    renderEditor({ ship: { layouts: [{ ...layout, slots: [] }] } });
    fireEvent.click(tab('Slots'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'fighter-layout' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        `/admin/game-data/layouts/${xWing.key}`,
        expect.objectContaining({ slots: [] }),
      ),
    );
  });

  it('preserves empty hangar costs and repeated ordered standard modules', async () => {
    renderEditor();
    fireEvent.click(tab('Hangar'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'X-Wing-Rumpf' }),
    );
    expect(screen.queryByRole('button', { name: 'Löschen' })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        `/admin/game-data/hangar/${xWing.key}`,
        expect.objectContaining({
          startCosts: [],
          buildCosts: [],
          defaultModuleCommodityIds: [801, 801],
        }),
      ),
    );
  });

  it('allows repeated standard modules when editing a hangar row', async () => {
    renderEditor({
      ship: { hangar: [{ ...hangar, defaultModuleCommodityIds: [801, 802] }] },
    });
    fireEvent.click(tab('Hangar'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'X-Wing-Rumpf' }),
    );
    const secondModule = screen.getByLabelText('Standardmodule 2');
    expect(
      within(secondModule).getByRole('option', { name: 'Laser output (801)' }),
    ).toBeTruthy();
    fireEvent.change(secondModule, { target: { value: '801' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        `/admin/game-data/hangar/${xWing.key}`,
        hangar,
      ),
    );
  });

  it('shows construction station fields and edits its ordered unique special-module list', async () => {
    const construction = {
      ...xWing,
      key: 'REBEL_CONSTRUCTION',
      name: 'Konstrukt',
      category: 'STATION',
      role: 'CONSTRUCTION',
      station: {
        location: 'EVERYWHERE',
        buildLimit: 0,
        requiredWorkbees: 4,
        dockCapacity: 10,
        specialModuleCommodityIds: [],
      },
    };
    renderEditor({ ship: { classes: [construction] } });
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.click(await screen.findByRole('button', { name: 'Konstrukt' }));
    expect(screen.getByLabelText('Andockkapazität')).toBeTruthy();
    expect(screen.queryByLabelText('Bauart')).toBeNull();
    fireEvent.change(
      screen.getByLabelText('Spezialmodule der Station hinzufügen'),
      { target: { value: '801' } },
    );
    fireEvent.click(
      within(
        screen.getByRole('region', { name: 'Spezialmodule der Station' }),
      ).getByRole('button', { name: 'Hinzufügen' }),
    );
    fireEvent.change(screen.getByLabelText('Andockkapazität'), {
      target: { value: '12' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/classes/REBEL_CONSTRUCTION',
        expect.objectContaining({
          station: expect.objectContaining({
            dockCapacity: 12,
            specialModuleCommodityIds: [801],
          }),
        }),
      ),
    );
  });

  it('keeps class category switches explicit and allows adding a new station definition', async () => {
    renderEditor();
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.click(screen.getByRole('button', { name: 'Neu anlegen' }));
    fireEvent.change(screen.getByLabelText('Kategorie'), {
      target: { value: 'STATION' },
    });
    expect(screen.queryByLabelText('Bauart')).toBeNull();
    expect(screen.queryByLabelText('Größenklasse')).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: 'Stationsmerkmale hinzufügen' }),
    );
    fireEvent.change(screen.getByLabelText('Schlüssel'), {
      target: { value: 'REBEL_NEW_STATION' },
    });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New station' },
    });
    fireEvent.change(screen.getByLabelText('Rolle'), {
      target: { value: 'DEPOT' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/game-data/classes',
        expect.objectContaining({
          category: 'STATION',
          station: expect.objectContaining({ specialModuleCommodityIds: [] }),
        }),
      ),
    );
    expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty(
      'buildMode',
    );
    expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty(
      'sizeClass',
    );
  });

  it('clears station validation when switching back to a ship and requires an explicit size', async () => {
    renderEditor();
    fireEvent.click(tab('Schiffsklassen'));
    fireEvent.change(screen.getByLabelText('Schlüssel'), {
      target: { value: 'REBEL_NEW_SHIP' },
    });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New ship' },
    });
    fireEvent.change(screen.getByLabelText('Rolle'), {
      target: { value: 'FREIGHTER' },
    });
    fireEvent.change(screen.getByLabelText('Kategorie'), {
      target: { value: 'STATION' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Stationsmerkmale hinzufügen' }),
    );
    fireEvent.change(screen.getByLabelText('Benötigte Arbeitsdroiden'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByLabelText('Kategorie'), {
      target: { value: 'FREIGHTER' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Größenklasse',
    );
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Größenklasse'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Bauart'), {
      target: { value: 'HULL' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/game-data/classes',
        expect.objectContaining({
          key: 'REBEL_NEW_SHIP',
          category: 'FREIGHTER',
          buildMode: 'HULL',
          sizeClass: 1,
        }),
      ),
    );
    expect(vi.mocked(api.post).mock.calls[0][1]).not.toHaveProperty('station');
  });

  it('renders public and secret module values separately and validates rare JSON before save', async () => {
    renderEditor();
    fireEvent.click(tab('Module'));
    fireEvent.click(await screen.findByRole('button', { name: 'Laser' }));
    expect(
      screen.getByRole('region', { name: 'Öffentliche Werte' }),
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Geheime Werte' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Geheimes Merkmal hinzufügen'), {
      target: { value: 'projectileResistances' },
    });
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Geheime Werte' })).getByRole(
        'button',
        { name: 'Hinzufügen' },
      ),
    );
    fireEvent.change(screen.getByLabelText('Projektilresistenzen (JSON)'), {
      target: { value: '{"UNKNOWN": 2}' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Unbekannter Projektiltyp',
    );
    expect(api.put).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Projektilresistenzen (JSON)'), {
      target: { value: '{"PROTON": 20}' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/fabrication/modules/Laser',
        expect.objectContaining({
          secret: {
            tibannaConsumption: 0,
            projectileResistances: { PROTON: 20 },
          },
          costs: module.costs,
          research: module.research,
        }),
      ),
    );
  });

  it('locks item output identity, filters duplicate research IDs by faction, and omits source metadata', async () => {
    renderEditor();
    fireEvent.click(tab('Fertigungsposten'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Laser output' }),
    );
    expect(
      (screen.getByLabelText('Ausgabeware') as HTMLSelectElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('Slottyp'), {
      target: { value: 'SPECIAL' },
    });
    fireEvent.change(screen.getByLabelText('Slotgruppe'), {
      target: { value: 'DEFENSE_SYSTEMS' },
    });
    fireEvent.change(screen.getByLabelText('Fraktion'), {
      target: { value: 'GALACTIC_EMPIRE' },
    });
    const research = screen.getByLabelText('Forschung') as HTMLSelectElement;
    const id700 = within(research).getByRole('option', {
      name: /Empire Tech.*GALACTIC_EMPIRE.*Shared Tech.*SHARED.*\[700\]/,
    });
    expect(id700).toBeTruthy();
    expect(
      within(research).queryByRole('option', { name: /Rebel Tech/ }),
    ).toBeNull();
    fireEvent.change(research, { target: { value: '700' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/fabrication/items/item.laser',
        expect.objectContaining({
          outputCommodityId: 801,
          shipyardType: 'SPECIAL',
          shipyardGroup: 'DEFENSE_SYSTEMS',
          faction: 'GALACTIC_EMPIRE',
          researchId: 700,
        }),
      ),
    );
    const body = vi.mocked(api.put).mock.calls[0][1];
    for (const field of [
      'commodityName',
      'stuModuleId',
      'stuName',
      'stuSourceCommodityId',
      'stuSourceTechId',
      'stuRawName',
      'source',
      'costSource',
      'durationSource',
    ]) {
      expect(body).not.toHaveProperty(field);
    }
  });

  it('preserves and edits faction-specific fabrication research gates', async () => {
    const gatedItem = {
      ...item,
      researchId: null,
      researchRequired: 'Descriptive module label',
      researchRequirements: [
        { faction: 'GALACTIC_EMPIRE', techId: 700 },
        { faction: 'REBEL_ALLIANCE', techId: 702 },
      ],
    };
    renderEditor({
      fabrication: { items: [gatedItem] },
      references: {
        ...references,
        technologies: [
          ...references.technologies,
          { id: 702, name: 'Rebel Advanced', faction: 'REBEL_ALLIANCE' },
        ],
      },
    });
    fireEvent.click(tab('Fertigungsposten'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Laser output' }),
    );

    const empireGate = screen.getByLabelText(
      'Forschung Fraktion GALACTIC_EMPIRE',
    ) as HTMLSelectElement;
    expect(empireGate.value).toBe('700');
    expect(
      within(empireGate).getByRole('option', { name: 'Empire Next (701)' }),
    ).toBeTruthy();
    fireEvent.change(empireGate, { target: { value: '701' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/fabrication/items/item.laser',
        expect.objectContaining({
          researchId: null,
          researchRequired: 'Descriptive module label',
          researchRequirements: [
            { faction: 'GALACTIC_EMPIRE', techId: 701 },
            { faction: 'REBEL_ALLIANCE', techId: 702 },
          ],
        }),
      ),
    );
  });

  it('creates a noninstallable fabrication good with absent optional module fields', async () => {
    renderEditor();
    fireEvent.click(tab('Fertigungsposten'));
    await within(screen.getByLabelText('Ausgabeware')).findByRole('option', {
      name: 'Durasteel (902)',
    });
    fireEvent.change(screen.getByLabelText('Schlüssel'), {
      target: { value: 'item.good' },
    });
    fireEvent.change(screen.getByLabelText('Anzeigename'), {
      target: { value: 'Durasteel output' },
    });
    fireEvent.change(screen.getByLabelText('Ausgabeware'), {
      target: { value: '902' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/game-data/fabrication/items',
        {
          itemKey: 'item.good',
          queueType: 'MODULE',
          displayName: 'Durasteel output',
          outputCommodityId: 902,
          outputAmount: 1,
          shipyardType: null,
          shipyardGroup: null,
          moduleLevel: null,
          buildingFunctionIds: [],
          durationSeconds: 0,
          energyCost: 0,
          costs: [],
        },
      ),
    );
  });

  it('saves partial module stats without adding optional flags or sending source metadata', async () => {
    const partial = {
      outputCommodityId: 801,
      level: 2,
      shipyardType: 'SPECIAL',
      shipyardGroup: 'CORE_SYSTEMS',
      upgradeFactor: 1,
      downgradeFactor: 1,
      crew: 0,
      energyCost: 0,
      defaultFactor: 1,
      factionId: null,
      systemType: null,
    };
    renderEditor({
      fabrication: {
        stats: [
          { ...partial, type: 17, stuName: 'Legacy stats', source: 'legacy' },
        ],
      },
    });
    fireEvent.click(tab('Modulwerte'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Laser output (801)' }),
    );
    expect(
      (screen.getByLabelText('Ausgabeware') as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(screen.queryByText('Legacy stats')).toBeNull();
    fireEvent.change(screen.getByLabelText('Energiekosten'), {
      target: { value: '1' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/fabrication/stats/801',
        { ...partial, energyCost: 1 },
      ),
    );
  });

  it('requires confirmation for supported deletion and retains the module list when rejected', async () => {
    vi.mocked(api.delete).mockRejectedValueOnce(new Error('delete failed'));
    renderEditor();
    fireEvent.click(tab('Module'));
    fireEvent.click(await screen.findByRole('button', { name: 'Laser' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(window.confirm).toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'Laser');
    expect(api.delete).toHaveBeenCalledWith(
      '/admin/game-data/fabrication/modules/Laser',
    );
  });
});

const catalogSchema: CatalogEditorSchema = {
  domains: [
    {
      key: 'commodities',
      label: 'Waren',
      collections: [
        {
          key: 'commodities',
          label: 'Waren',
          keyFields: ['id'],
          fields: [
            { key: 'id', label: 'ID', type: 'number', required: true },
            { key: 'name', label: 'Name', type: 'text', required: true },
            { key: 'density', label: 'Dichte', type: 'number', required: true },
            { key: 'active', label: 'Aktiv', type: 'boolean', required: true },
            {
              key: 'description',
              label: 'Beschreibung',
              type: 'text',
              required: false,
            },
            {
              key: 'surfaceTypeId',
              label: 'Oberflächentyp',
              type: 'number',
              required: true,
              reference: 'surfaceTypes',
            },
            {
              key: 'densityOverride',
              label: 'Dichte Zusatz',
              type: 'number',
              required: true,
              nullable: true,
            },
            {
              key: 'tags',
              label: 'Tags',
              type: 'list',
              required: true,
              item: { key: 'tags', label: 'Tag', type: 'text', required: true },
            },
            {
              key: 'stockBySector',
              label: 'Lagerbestand',
              type: 'map',
              required: true,
              item: {
                key: 'stockBySector',
                label: 'Menge',
                type: 'number',
                required: true,
              },
            },
          ],
        },
        {
          key: 'functions',
          label: 'Funktionen',
          keyFields: ['id'],
          fields: [
            { key: 'id', label: 'ID', type: 'number', required: true },
            { key: 'name', label: 'Name', type: 'text', required: true },
          ],
        },
        {
          key: 'surfaceTypes',
          label: 'Numerische Feldtypen',
          keyFields: ['_position'],
          fields: [
            { key: 'value', label: 'Wert', type: 'number', required: true },
          ],
        },
      ],
    },
  ],
  references: {
    surfaceTypes: [
      { value: 1, label: 'Wüste' },
      { value: 2, label: 'Ozean' },
    ],
  },
};

const catalogRows = [
  {
    id: 801,
    name: 'Laser output',
    density: 0,
    active: false,
    surfaceTypeId: 1,
    densityOverride: null,
    tags: ['first', 'second'],
    stockBySector: { '01': 0, '02': 3 },
  },
];

function renderCatalogEditor() {
  renderEditor();
  vi.mocked(api.get).mockImplementation((path: string) => {
    if (path === '/admin/game-data/catalog/schema')
      return Promise.resolve(catalogSchema) as never;
    if (path === '/admin/game-data/catalog/commodities/commodities')
      return Promise.resolve(catalogRows) as never;
    if (path === '/admin/game-data/catalog/commodities/functions')
      return Promise.resolve([
        { id: 1, name: 'Function one' },
        { id: 2, name: 'Function two' },
      ]) as never;
    if (path === '/admin/game-data/catalog/commodities/surfaceTypes')
      return Promise.resolve([
        { _position: 0, value: 1 },
        { _position: 1, value: 2 },
      ]) as never;
    return Promise.resolve([]) as never;
  });
  fireEvent.click(screen.getByRole('button', { name: 'Datenbankkatalog' }));
}

describe('CatalogEditor', () => {
  it('shows all fifteen combat modifiers as a matrix and saves the selected cell without changing its identities', async () => {
    renderEditor();
    const weapons = ['LASER', 'ION', 'PROTON', 'PLASMA', 'QUANTUM'];
    const shields = ['STANDARD', 'DEFLECTOR', 'RAY'];
    let rows = weapons.flatMap((weaponFamily, weaponIndex) =>
      shields.map((shieldFamily, shieldIndex) => ({
        weaponFamily,
        shieldFamily,
        modifier: weaponIndex * 10 + shieldIndex,
      })),
    );
    const schema: CatalogEditorSchema = {
      domains: [
        {
          key: 'combat',
          label: 'Kampf',
          collections: [
            {
              key: 'modifiers',
              label: 'Modifikatoren',
              keyFields: ['weaponFamily', 'shieldFamily'],
              orderable: false,
              fields: [
                {
                  key: 'weaponFamily',
                  label: 'Waffenfamilie',
                  type: 'text',
                  required: true,
                },
                {
                  key: 'shieldFamily',
                  label: 'Schildfamilie',
                  type: 'text',
                  required: true,
                },
                {
                  key: 'modifier',
                  label: 'Modifikator',
                  type: 'number',
                  required: true,
                },
              ],
            },
          ],
        },
      ],
      references: {},
    };
    vi.mocked(api.get).mockImplementation(
      (path: string) =>
        Promise.resolve(path.endsWith('/schema') ? schema : rows) as never,
    );
    vi.mocked(api.put).mockImplementation((_path, payload) => {
      const updated = payload as (typeof rows)[number];
      rows = rows.map((row) =>
        row.weaponFamily === updated.weaponFamily &&
        row.shieldFamily === updated.shieldFamily
          ? updated
          : row,
      );
      return Promise.resolve(undefined) as never;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Datenbankkatalog' }));
    await screen.findByRole('button', { name: 'LASER gegen STANDARD: 0%' });
    const table = await screen.findByRole('table', {
      name: 'Waffen- und Schildmodifikatoren (%)',
    });
    expect(within(table).getAllByRole('button')).toHaveLength(15);
    expect(
      within(table).getByRole('button', { name: 'LASER gegen STANDARD: 0%' }),
    ).toBeTruthy();
    fireEvent.click(
      within(table).getByRole('button', { name: 'ION gegen RAY: 12%' }),
    );
    expect(
      (screen.getByLabelText('Waffenfamilie') as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText('Modifikator'), {
      target: { value: '175' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen speichern' }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        `/admin/game-data/catalog/combat/modifiers/${encodeURIComponent(JSON.stringify(['ION', 'RAY']))}`,
        { weaponFamily: 'ION', shieldFamily: 'RAY', modifier: 175 },
      ),
    );
    expect(
      await within(table).findByRole('button', { name: 'ION gegen RAY: 175%' }),
    ).toBeTruthy();
    expect(
      within(table).getByRole('button', { name: 'QUANTUM gegen RAY: 42%' }),
    ).toBeTruthy();
  });

  it('loads only the selected collection, searches it, and resolves references by label', async () => {
    renderCatalogEditor();
    expect(
      await screen.findByRole('button', { name: 'Laser output (801)' }),
    ).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/admin/game-data/catalog/schema');
    expect(api.get).toHaveBeenCalledWith(
      '/admin/game-data/catalog/commodities/commodities',
    );
    expect(api.get).not.toHaveBeenCalledWith(
      '/admin/game-data/catalog/commodities/functions',
    );

    fireEvent.change(screen.getByLabelText('Katalogeinträge suchen'), {
      target: { value: 'laser output' },
    });
    expect(
      screen.getByRole('button', { name: 'Laser output (801)' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Katalogeinträge suchen'), {
      target: { value: 'Wüste' },
    });
    expect(
      screen.getByRole('button', { name: 'Laser output (801)' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Katalogsammlung'), {
      target: { value: 'functions' },
    });
    expect(
      await screen.findByRole('button', { name: 'Function one (1)' }),
    ).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith(
      '/admin/game-data/catalog/commodities/functions',
    );
  });

  it('keeps missing, null, false and zero distinct while editing structured rows and retains drafts on save errors', async () => {
    renderCatalogEditor();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Laser output (801)' }),
    );
    expect(
      (screen.getByLabelText('Beschreibung Status') as HTMLSelectElement).value,
    ).toBe('unset');
    expect(
      (screen.getByLabelText('Dichte Zusatz Status') as HTMLSelectElement)
        .value,
    ).toBe('null');
    expect((screen.getByLabelText('Dichte') as HTMLInputElement).value).toBe(
      '0',
    );
    expect((screen.getByLabelText('Aktiv') as HTMLInputElement).checked).toBe(
      false,
    );
    expect(
      within(screen.getByLabelText('Oberflächentyp')).getByRole('option', {
        name: 'Wüste',
      }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'Tags Zeile 2 nach oben' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Lagerbestand Zeile 2 nach oben' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tags hinzufügen' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Tags Zeile 3 entfernen' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Lagerbestand hinzufügen' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Lagerbestand Zeile 3 entfernen' }),
    );
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Changed output' },
    });
    vi.mocked(api.put).mockRejectedValueOnce(new Error('validation failed'));
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Name')).toHaveProperty(
      'value',
      'Changed output',
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/catalog/commodities/commodities/%5B801%5D',
        expect.objectContaining({
          id: 801,
          name: 'Changed output',
          density: 0,
          active: false,
          densityOverride: null,
          tags: ['second', 'first'],
          stockBySector: { '02': 3, '01': 0 },
        }),
      ),
    );
    const saved = vi.mocked(api.put).mock.calls.at(-1)?.[1] as Record<
      string,
      unknown
    >;
    expect(Object.hasOwn(saved, 'description')).toBe(false);
  });

  it('creates rows and sends ordered collection keys to the reorder endpoint', async () => {
    renderCatalogEditor();
    await screen.findByRole('button', { name: 'Laser output (801)' });
    fireEvent.change(screen.getByLabelText('Katalogsammlung'), {
      target: { value: 'functions' },
    });
    await screen.findByRole('button', { name: 'Function two (2)' });
    fireEvent.click(
      screen.getByRole('button', { name: 'Function two (2) nach oben' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/catalog/commodities/functions/order',
        { keys: ['[2]', '[1]'] },
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Neu anlegen' }));
    fireEvent.change(screen.getByLabelText('ID'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Function three' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Anlegen' }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        '/admin/game-data/catalog/commodities/functions',
        { id: 3, name: 'Function three' },
      ),
    );
  });

  it('encodes positional _position keys and preserves them in collection CRUD', async () => {
    renderCatalogEditor();
    await screen.findByRole('button', { name: 'Laser output (801)' });
    fireEvent.change(screen.getByLabelText('Katalogsammlung'), {
      target: { value: 'surfaceTypes' },
    });
    fireEvent.click(await screen.findByRole('button', { name: '1 (0)' }));
    fireEvent.change(screen.getByLabelText('Wert'), { target: { value: '4' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Änderungen speichern' }),
    );
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/catalog/commodities/surfaceTypes/%5B0%5D',
        { _position: 0, value: 4 },
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: '2 (1) nach oben' }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        '/admin/game-data/catalog/commodities/surfaceTypes/order',
        { keys: ['[1]', '[0]'] },
      ),
    );
  });
});
