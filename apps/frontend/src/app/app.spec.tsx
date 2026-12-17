import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { ColonyDetail } from '../pages/colonies/ColoniesPage';
import { PanelShipyard } from '../pages/colonies/components/PanelShipyard';
import type {
  BuildingDef,
  Colony,
  ColonyDetailV2,
  ShipClassDef,
  ShipModuleSelection,
} from '../pages/colonies/types';
import { api } from '../services/api';
import App from './app';

function createDetail(): ColonyDetailV2 {
  return {
    featureAccess: {
      tabs: {
        info: { visible: true },
        build: { visible: true },
        crew: { visible: true },
        buildingManagement: { visible: true },
        shipyard: { visible: true },
        fabrication: { visible: false },
        defense: { visible: false },
        hangar: { visible: true },
        events: { visible: true },
        settings: { visible: true },
      },
      functions: { present: [], active: [], groups: {} },
    },
    energy: { current: 0, max: 0, delta: 0 },
    storage: { current: 0, max: 0, delta: 0 },
    options: {
      name: 'Testkolonie',
      colonyMessage: null,
      populationLimit: 0,
      immigrationEnabled: false,
    },
    population: {
      current: 0,
      max: 0,
      growth: 0,
      workers: 0,
      available: 0,
      housing: 0,
      populationLimit: 0,
      immigrationEnabled: false,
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
      unlocked: true,
      completed: true,
      inProgress: false,
      buildingId: 1,
      buildingName: 'Werfthub',
      fighterPresentFunctionIds: [800400026],
      fighterActiveFunctionIds: [800400026],
      presentFunctionIds: [800400028],
      activeFunctionIds: [800400028],
      repairPresentFunctionIds: [800400014],
      repairActiveFunctionIds: [800400014],
      shipClassLayouts: [],
    },
  };
}

function createColony(detail: ColonyDetailV2): Colony {
  return {
    id: 1,
    name: 'Testkolonie',
    energy: 0,
    energyMax: 0,
    storageUsed: 0,
    storageMax: 0,
    population: 0,
    populationMax: 0,
    fields: [],
    storage: [],
    locationLabel: 'Testsystem',
    detailV2: detail,
    celestialObject: { name: 'Testwelt', description: null, classId: 1 },
  };
}

function createShipyardLayout(): NonNullable<
  NonNullable<ColonyDetailV2['shipyard']['shipClassLayouts']>
>[number] {
  return {
    shipClassId: 101,
    imageKey: 'frigate-layout',
    layoutKey: 'frigate-layout',
    baseStats: {
      moduleLevel: 2,
      baseCrew: 4,
      baseModuleCrew: 0,
      fixedCrew: null,
      baseEvadeChance: 0,
      baseHull: 410,
      baseShield: 410,
      baseDamage: 40,
      baseSensorRange: 3,
      baseWarpdrive: 70,
      baseEps: 140,
      baseReactor: 70,
    },
    slots: [
      {
        slotId: 'frigate-energy-weapon-1',
        moduleCategory: 'ENERGY_WEAPON',
        label: 'Energiewaffe',
        anchorX: 30,
        anchorY: 24,
        calloutSide: 'left',
        order: 0,
        required: false,
      },
      {
        slotId: 'frigate-shield-1',
        moduleCategory: 'SHIELDS',
        label: 'Schilde',
        anchorX: 28,
        anchorY: 36,
        calloutSide: 'right',
        order: 1,
        required: false,
      },
      {
        slotId: 'frigate-torpedo-bank-1',
        moduleCategory: 'TORPEDO_BANK',
        label: 'Torpedobank',
        anchorX: 70,
        anchorY: 24,
        calloutSide: 'right',
        order: 2,
        required: false,
      },
      {
        slotId: 'frigate-special-1',
        moduleCategory: 'SPECIAL',
        label: 'Spezialslot I',
        anchorX: 45,
        anchorY: 62,
        calloutSide: 'bottom',
        order: 3,
        required: false,
      },
      {
        slotId: 'frigate-special-2',
        moduleCategory: 'SPECIAL',
        label: 'Spezialslot II',
        anchorX: 55,
        anchorY: 62,
        calloutSide: 'bottom',
        order: 4,
        required: false,
      },
    ],
  };
}

function createShipyardSelections(): ShipModuleSelection[] {
  return [
    { slotId: 'frigate-energy-weapon-1', commodityId: 9001 },
    { slotId: 'frigate-shield-1', commodityId: 9002 },
    { slotId: 'frigate-torpedo-bank-1', commodityId: 9003 },
  ];
}

const shipClassFixture: ShipClassDef = {
  allowedBuildingFunctionIds: [800400028],
  id: 101,
  key: 'NEBULON_B',
  name: 'Nebulon-B',
  category: 'FRIGATE',
  role: 'PHASER',
  hullBase: 410,
  shieldBase: 410,
  cargoCapacity: 80,
  crewMin: 4,
  crewMax: 8,
  warpBase: 4,
  starterAllowed: false,
  unlocked: true,
  buildCosts: [],
};

const mineBuilding: BuildingDef = {
  id: 5001,
  name: 'Dilithium-Mine',
  description: 'Fördert Erz.',
  category: 'PRODUCTION',
  costs: { buildTime: 60 },
  resourceCosts: [],
  allowedFieldTypes: [101],
  isUnique: false,
  production: [],
  bonuses: { energy: 0, population: 0, storage: 0 },
  bmCol: 1,
  epsCost: 2,
  epsProc: 0,
  bevUse: 1,
  bevPro: 0,
};

const fz1Building: BuildingDef = {
  id: 72010100,
  name: 'Forschungszentrum Stufe I',
  description: 'Ermöglicht Forschung.',
  category: 'RESEARCH',
  costs: { buildTime: 120 },
  resourceCosts: [],
  allowedFieldTypes: [101],
  isUnique: false,
  production: [],
  bonuses: { energy: 0, population: 0, storage: 0 },
  bmCol: 2,
  epsCost: 5,
  epsProc: 3,
  bevUse: 2,
  bevPro: 0,
};

const fz2Building: BuildingDef = {
  id: 73010100,
  name: 'Forschungszentrum Stufe II',
  description: 'Verbesserte Forschung.',
  category: 'RESEARCH',
  costs: { buildTime: 180 },
  resourceCosts: [],
  allowedFieldTypes: [],
  isUnique: false,
  production: [],
  bonuses: { energy: 0, population: 0, storage: 0 },
  bmCol: 2,
  epsCost: 8,
  epsProc: 6,
  bevUse: 3,
  bevPro: 0,
};

/** The yard overview also lists the Jäger-Hangar card; open the regular shipyard card. */
function openShipyardCard() {
  const button = screen
    .getAllByRole('button', { name: 'Werft öffnen' })
    .find(
      (entry) =>
        !entry.closest('div.rounded')?.textContent?.includes('Jäger-Hangar'),
    );
  if (!button) throw new Error('no shipyard card');
  fireEvent.click(button);
}

const contextPanelFixtures = [
  {
    functionId: 800400025,
    action: 'Hangar öffnen',
    content: 'Jäger-Hangar',
    view: 'hangar',
  },
  {
    functionId: 800400027,
    action: 'Werft öffnen',
    // A field action opens the yard of that building directly.
    content: 'Korvetten-Werft',
    view: 'shipyards',
  },
  {
    functionId: 800400002,
    action: 'Modulherstellung',
    content: 'Modulbaumenü',
    view: 'fabrication',
  },
  {
    functionId: 800400016,
    action: 'Verteidigung öffnen',
    content: 'Kolonieschilde',
    view: 'defense',
  },
] as const;

function addContextPanelData(
  detail: ColonyDetailV2,
  view: (typeof contextPanelFixtures)[number]['view'],
  functionId: number,
) {
  const group = view === 'hangar' ? 'airfield' : view;
  if (!detail.featureAccess) throw new Error('feature access fixture missing');
  detail.featureAccess.functions.groups[group] = {
    presentFunctionIds: [functionId],
    activeFunctionIds: [functionId],
  };
  if (view === 'hangar') {
    detail.hangar = {
      hasAirfield: true,
      hasFighterShipyard: false,
      inventory: [],
      buildable: [],
      startable: [],
      landableOrbitShips: [],
    };
  }
  if (view === 'defense') {
    detail.defense = {
      shields: { current: 0, max: 100, frequency: null },
      activeFunctionIds: [functionId],
      energyPhalanx: false,
      particlePhalanx: false,
      antiParticle: false,
      torpedoTypeId: null,
    };
  }
}

const noop = vi.fn();
const noopPromise = vi.fn().mockResolvedValue(undefined);
const noopEvents = vi.fn().mockResolvedValue([]);

vi.mock('pixi.js', () => ({
  Application: vi.fn(),
  Container: vi.fn(),
  Sprite: vi.fn(),
  Graphics: vi.fn(),
  Assets: { load: vi.fn() },
  Texture: { from: vi.fn() },
}));

describe('App', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/');
  });

  it.each([
    ['/impressum', 'Impressum'],
    ['/datenschutz', 'Datenschutzerklärung'],
    ['/hilfe', 'Hilfe'],
  ])('keeps the public route %s reachable without login', (path, heading) => {
    window.history.pushState({}, '', path);

    render(<App />);

    expect(
      screen.getByRole('heading', { name: heading, level: 1 }),
    ).toBeTruthy();
  });

  it('marks operator placeholders on the privacy page', () => {
    window.history.pushState({}, '', '/datenschutz');

    render(<App />);

    expect(
      screen
        .getByText('[[BETREIBER: Löschfrist Rohdaten]]')
        .getAttribute('data-operator-placeholder'),
    ).toBe('true');
  });

  it('shows the fan-project and copyright notes and links the privacy policy from the imprint', () => {
    window.history.pushState({}, '', '/impressum');

    render(<App />);

    for (const heading of ['Angaben gemäß § 5 DDG', 'Hinweis', 'Copyright und Markenhinweise']) {
      expect(screen.getByRole('heading', { name: heading, level: 2 })).toBeTruthy();
    }
    expect(
      screen.getByRole('link', { name: 'Datenschutzerklärung' }).getAttribute('href'),
    ).toBe('/datenschutz');
  });

  it('lets visitors opt out of Matomo on the privacy page', () => {
    window.history.pushState({}, '', '/datenschutz');
    localStorage.removeItem('swu-analytics-opt-out');

    render(<App />);
    expect(screen.getByRole('heading', { name: '6. Webanalyse mit Matomo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Statistik deaktivieren' }));

    expect(localStorage.getItem('swu-analytics-opt-out')).toBe('1');
    expect(screen.getByRole('button', { name: 'Statistik aktivieren' })).toBeTruthy();
    localStorage.removeItem('swu-analytics-opt-out');
  });

  it('should render successfully', () => {
    const { baseElement } = render(<App />);
    expect(baseElement).toBeTruthy();
  });

  it('should have the app title', () => {
    const { getAllByText } = render(<App />);
    expect(getAllByText('Star Wars Universe').length).toBeGreaterThan(0);
  });
});

function renderColonyDetail(
  detail: ColonyDetailV2,
  overrides: Partial<React.ComponentProps<typeof ColonyDetail>> = {},
) {
  const colony = createColony(detail);
  const props = {
    colony,
    commodities: [],
    buildingDefs: [],
    allBuildingDefs: [],
    shipClasses: [],
    fieldCategories: { tiles: {}, anyCategories: [] },
    terraformingDefs: [],
    environmentScan: null,
    environmentScanError: null,
    onBack: noop,
    onBuild: noop,
    onUpgradeBuilding: noop,
    onDemolish: noop,
    onToggle: noop,
    onTerraform: noopPromise,
    onBuildShip: noopPromise,
    onStartFabrication: noopPromise,
    onCancelFabrication: noopPromise,
    onQueueCrewTraining: noopPromise,
    onCrewTransferred: () => undefined,
    onDisassembleShip: noopPromise,
    onDefendOrbitShip: noopPromise,
    onBlockadeOrbitShip: noopPromise,
    onClearOrbitOrder: noopPromise,
    onTransferOrbitShipShuttles: noopPromise,
    onQueueShipRepair: noopPromise,
    onQueueShipRetrofit: noopPromise,
    onCancelShipyardQueue: noopPromise,
    onReactivateShipyardQueue: noopPromise,
    onCreateBuildplan: noopPromise,
    onRenameBuildplan: noopPromise,
    onDeleteBuildplan: noopPromise,
    onBuildFromBuildplan: noopPromise,
    onBuildAirfieldRump: noopPromise,
    onStartHangarShip: noopPromise,
    onLoadColonyShields: noopPromise,
    onSetShieldFrequency: noopPromise,
    onSetDefenseTorpedoType: noopPromise,
    onLoadColonyEvents: noopEvents,
    onMarkColonyEventRead: noopPromise,
    onMarkAllColonyEventsRead: noopPromise,
    onRenameColony: noopPromise,
    onSetPopulationLimit: noopPromise,
    onSetImmigration: noopPromise,
    onSetColonyMessage: noopPromise,
    onGiveUpColony: noopPromise,
    onDiscardStorage: noopPromise,
    onActivateBuildings: noopPromise,
    onDeactivateBuildings: noopPromise,
    actionResult: { messages: [], show: noop, clear: noop },
    ...overrides,
  } as React.ComponentProps<typeof ColonyDetail>;
  const result = render(<ColonyDetail {...props} />, { wrapper: MemoryRouter });
  return {
    ...result,
    rerenderColonyDetail: (
      nextOverrides: Partial<React.ComponentProps<typeof ColonyDetail>>,
    ) => {
      Object.assign(props, nextOverrides);
      result.rerender(<ColonyDetail {...props} />);
    },
  };
}

describe('ColonyDetail', () => {
  it('opens the social view from the colony central academy action', () => {
    const detail = createDetail();
    const colony = {
      ...createColony(detail),
      fields: [
        {
          id: 1,
          fieldIndex: 1,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: 82010100,
          isBuilding: false,
          isActive: true,
          buildProgress: 100,
          buildFinishesAt: null,
          availableUpgrades: [],
        },
      ],
    };
    const central = {
      ...mineBuilding,
      id: 82010100,
      name: 'Koloniezentrale',
      functions: [800400001],
    };

    renderColonyDetail(detail, {
      colony,
      allBuildingDefs: [central],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Feld 1: Koloniezentrale' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Akademie' }));

    expect(screen.getByText('Crew-Übersicht')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    { max: 0, visible: false },
    { max: -1, visible: false },
    { max: 100, visible: true },
  ])(
    'shows shield strength only for a positive maximum ($max)',
    ({ max, visible }) => {
      const detail = createDetail();
      detail.featureAccess!.functions.present = [
        {
          id: 24,
          key: 'SHIELD_GENERATOR',
          name: 'Schildgenerator',
          buildingIds: [1],
        },
      ];
      detail.defense = {
        shields: { current: 25, max, frequency: null },
        activeFunctionIds: [],
        energyPhalanx: false,
        particlePhalanx: false,
        antiParticle: false,
        torpedoTypeId: null,
      };

      renderColonyDetail(detail);

      expect(
        screen.queryByRole('progressbar', { name: 'Schildstärke' }) !== null,
      ).toBe(visible);
    },
  );

  it('routes every work area through the single colony section navigation', () => {
    const detail = createDetail();
    detail.buildingManagement = {
      counts: { active: 2, inactive: 3, damaged: 1, building: 4 },
      fields: [],
      usableCommodities: [],
    };
    renderColonyDetail(detail);

    const colonySectionNavs = screen.getAllByRole('navigation', {
      name: 'Koloniebereiche',
    });
    expect(colonySectionNavs).toHaveLength(1);
    const primaryNav = colonySectionNavs[0];
    const labels = within(primaryNav)
      .getAllByRole('button')
      .map((button) => button.textContent);

    expect(labels).toEqual([
      'Informationen',
      'Baumenü',
      'Soziales',
      'Gebäudeschaltung',
      'Einstellungen',
    ]);
    for (const legacyWorkMode of [
      'Übersicht',
      'Bauen',
      'Produktion',
      'Flotte',
      'Sicherheit',
      'Verwaltung',
    ]) {
      expect(screen.queryByRole('button', { name: legacyWorkMode })).toBeNull();
    }
    for (const specialty of [
      'Hangar',
      'Werft',
      'Fabrikation',
      'Verteidigung',
      'Müllverbrennung',
      'Orbitalmanagement',
    ]) {
      expect(
        within(primaryNav).queryByRole('button', { name: specialty }),
      ).toBeNull();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    expect(
      screen.getByText('Gebäude auswählen und auf der Karte platzieren'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Soziales' }));
    expect(screen.getByText('Globale Crewübersicht')).toBeTruthy();
    expect(screen.getByText('Lokaler Crewrechner')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Gebäudeschaltung' }));
    expect(screen.getByText('0 ausgewählt')).toBeTruthy();
    expect(screen.getByText('Beschädigt:')).toBeTruthy();
    expect(screen.getByText('Im Bau:')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen' }));
    expect(screen.getByText('Kolonieoptionen')).toBeTruthy();
    expect(screen.getAllByText(/Kolonie aufgeben/).length).toBeGreaterThan(0);

    expect(screen.getByText('Lagerraum')).toBeTruthy();
    expect(screen.getByLabelText('Koloniefelder')).toBeTruthy();
  });

  it('clears field and build selections when switching primary views', () => {
    const detail = createDetail();
    const field = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
      availableUpgrades: [],
    };

    renderColonyDetail(detail, {
      colony: { ...createColony(detail), fields: [field] },
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding],
    });

    const fieldButton = screen.getByRole('button', { name: 'Feld 1' });
    fireEvent.click(fieldButton);
    expect(fieldButton.className).toContain('ring-swu-accent');

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    expect(screen.getByText('Baumodus')).toBeTruthy();
    expect(
      screen.getByText('Markiertes Feld zum Bauen anklicken.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Soziales' }));

    expect(screen.queryByText('Baumodus')).toBeNull();
    expect(
      screen.queryByText('Markiertes Feld zum Bauen anklicken.'),
    ).toBeNull();
    expect(fieldButton.className).not.toContain('ring-swu-accent');
    expect(
      screen.queryByRole('checkbox', {
        name: 'Nach Fertigstellung deaktivieren',
      }),
    ).toBeNull();
  });

  it('keeps the selected building active for consecutive placements', () => {
    const detail = createDetail();
    detail.surface = {
      width: 2,
      rotationFactor: null,
      layers: ['SURFACE'],
      hasUnderground: false,
    };
    const onBuild = vi.fn();
    const fieldOne = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
      availableUpgrades: [],
    };
    const fieldTwo = {
      ...fieldOne,
      id: 2,
      fieldIndex: 2,
    };
    const colony = {
      ...createColony(detail),
      fields: [fieldOne, fieldTwo],
    };

    renderColonyDetail(detail, {
      colony,
      buildingDefs: [mineBuilding, fz1Building],
      allBuildingDefs: [mineBuilding, fz1Building, fz2Building],
      onBuild,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    expect(screen.queryByText(mineBuilding.description)).toBeNull();
    expect(
      (
        screen.getByRole('checkbox', {
          name: 'Nach Fertigstellung deaktivieren',
        }) as HTMLInputElement
      ).checked,
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Feld 1' }));

    expect(onBuild).toHaveBeenNthCalledWith(1, 1, mineBuilding.id, true);
    expect(
      screen.getByText('Markiertes Feld zum Bauen anklicken.'),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Nach Fertigstellung deaktivieren',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Feld 2' }));

    expect(onBuild).toHaveBeenNthCalledWith(2, 2, mineBuilding.id, false);
  });

  it('confirms and replaces a compatible occupied field with one build request', () => {
    const detail = createDetail();
    detail.surface = {
      width: 1,
      rotationFactor: null,
      layers: ['SURFACE'],
      hasUnderground: false,
    };
    const onBuild = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const colony = {
      ...createColony(detail),
      fields: [
        {
          id: 1,
          fieldIndex: 1,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: fz1Building.id,
          isBuilding: true,
          isActive: false,
          buildProgress: 20,
          buildFinishesAt: new Date().toISOString(),
          availableUpgrades: [],
        },
      ],
    };

    renderColonyDetail(detail, {
      colony,
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding, fz1Building],
      onBuild,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    const field = screen.getByRole('button', {
      name: `Feld 1: ${fz1Building.name} (im Bau)`,
    });
    expect(field.title).toContain(`Ersetzt: ${fz1Building.name}`);
    fireEvent.click(field);

    expect(confirm).toHaveBeenCalledWith(
      `Soll das Gebäude "${fz1Building.name}" auf diesem Feld abgerissen werden?`,
    );
    expect(onBuild).toHaveBeenCalledOnce();
    expect(onBuild).toHaveBeenCalledWith(1, mineBuilding.id, true);
    confirm.mockRestore();
  });

  it('keeps an occupied field unchanged when replacement is cancelled', () => {
    const detail = createDetail();
    const onBuild = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const colony = {
      ...createColony(detail),
      fields: [
        {
          id: 1,
          fieldIndex: 1,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: fz1Building.id,
          isBuilding: false,
          isActive: true,
          buildProgress: 100,
          buildFinishesAt: null,
          availableUpgrades: [],
        },
      ],
    };

    renderColonyDetail(detail, {
      colony,
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding, fz1Building],
      onBuild,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    fireEvent.click(
      screen.getByRole('button', { name: `Feld 1: ${fz1Building.name}` }),
    );

    expect(confirm).toHaveBeenCalledOnce();
    expect(onBuild).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('does not offer headquarters or terraforming fields for replacement', () => {
    const detail = createDetail();
    const onBuild = vi.fn();
    const colony = {
      ...createColony(detail),
      fields: [
        {
          id: 1,
          fieldIndex: 1,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: 82010100,
          isBuilding: false,
          isActive: true,
          buildProgress: 100,
          buildFinishesAt: null,
          availableUpgrades: [],
        },
        {
          id: 2,
          fieldIndex: 2,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: null,
          isBuilding: false,
          isActive: true,
          buildProgress: 0,
          buildFinishesAt: null,
          terraformingId: '101201',
          availableUpgrades: [],
        },
      ],
    };

    renderColonyDetail(detail, {
      colony,
      buildingDefs: [mineBuilding],
      allBuildingDefs: [
        mineBuilding,
        { ...fz1Building, id: 82010100, name: 'Koloniezentrale' },
      ],
      onBuild,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Feld 1: Koloniezentrale' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Feld 2 (Terraforming)' }),
    );

    expect(onBuild).not.toHaveBeenCalled();
  });

  it('renders field upgrades and keeps FZ II out of the build menu', () => {
    const detail = createDetail();
    detail.surface = {
      width: 1,
      rotationFactor: null,
      layers: ['SURFACE'],
      hasUnderground: false,
    };
    const onUpgradeBuilding = vi.fn();
    const colony = {
      ...createColony(detail),
      fields: [
        {
          id: 10,
          fieldIndex: 5,
          fieldType: 101,
          terrainTileId: null,
          layer: 'SURFACE' as const,
          buildingId: fz1Building.id,
          isBuilding: false,
          isActive: true,
          integrity: 100,
          maxIntegrity: 100,
          buildProgress: 100,
          buildFinishesAt: null,
          availableUpgrades: [
            {
              id: 7201010073,
              fromBuildingId: fz1Building.id,
              toBuildingId: fz2Building.id,
              researchId: 200201,
              description: 'Ausbau auf FZ II',
              energyCost: 7,
              costs: [{ commodityId: 1, amount: 4 }],
            },
          ],
        },
      ],
    };

    renderColonyDetail(detail, {
      colony,
      buildingDefs: [mineBuilding, fz1Building],
      allBuildingDefs: [mineBuilding, fz1Building, fz2Building],
      commodities: [{ id: 1, name: 'Erz', nameShort: 'ERZ' }],
      onUpgradeBuilding,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    expect(screen.queryByRole('button', { name: fz2Building.name })).toBeNull();

    fireEvent.click(
      screen.getByRole('button', {
        name: `Feld 5: ${fz1Building.name}`,
      }),
    );

    const upgradeButton = screen.getByRole('button', {
      name: `Upgrade auf ${fz2Building.name}`,
    });
    expect(screen.getByText('Ausbau auf FZ II')).toBeTruthy();

    fireEvent.click(upgradeButton);

    expect(onUpgradeBuilding).toHaveBeenCalledWith(5, 7201010073);
  });

  it('synchronizes an open field dialog by fieldIndex after refreshed props', () => {
    const detail = createDetail();
    const field = {
      id: 10,
      fieldIndex: 5,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: fz1Building.id,
      isBuilding: false,
      isActive: true,
      integrity: 100,
      maxIntegrity: 100,
      buildProgress: 100,
      buildFinishesAt: null,
      availableUpgrades: [],
    };
    const colony = { ...createColony(detail), fields: [field] };
    const { rerenderColonyDetail } = renderColonyDetail(detail, {
      colony,
      allBuildingDefs: [fz1Building],
    });

    fireEvent.click(
      screen.getByRole('button', { name: `Feld 5: ${fz1Building.name}` }),
    );
    expect(screen.getByText('Integrität: 100/100')).toBeTruthy();

    rerenderColonyDetail({
      colony: {
        ...colony,
        fields: [{ ...field, isActive: false, integrity: 40 }],
      },
    });

    expect(screen.getByText('Integrität: 40/100')).toBeTruthy();
    expect(screen.getByText('DEAKTIVIERT')).toBeTruthy();
    expect(
      screen.getByText(
        'Reparaturvorschau fehlgeschlagen: Reparaturvorschau nicht verfügbar',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reparieren' })).toBeNull();
  });

  it('keeps the dialog selected and shows a free field after demolition reload', () => {
    const detail = createDetail();
    const onDemolish = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const field = {
      id: 10,
      fieldIndex: 5,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: fz1Building.id,
      isBuilding: false,
      isActive: true,
      integrity: 100,
      maxIntegrity: 100,
      buildProgress: 100,
      buildFinishesAt: null,
      availableUpgrades: [],
    };
    const colony = { ...createColony(detail), fields: [field] };
    const { rerenderColonyDetail } = renderColonyDetail(detail, {
      colony,
      allBuildingDefs: [fz1Building],
      onDemolish,
    });

    fireEvent.click(
      screen.getByRole('button', { name: `Feld 5: ${fz1Building.name}` }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Demontieren' }));
    expect(onDemolish).toHaveBeenCalledWith(5);
    expect(
      screen.getByRole('dialog', { name: 'Feld 5 - Informationen' }),
    ).toBeTruthy();

    rerenderColonyDetail({
      colony: {
        ...colony,
        fields: [
          {
            ...field,
            buildingId: null,
            integrity: undefined,
            maxIntegrity: undefined,
          },
        ],
      },
    });

    expect(screen.getByText('Dieses Feld ist aktuell unbebaut.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Baumenü öffnen' })).toBeTruthy();
    confirm.mockRestore();
  });

  it('closes a free-field dialog and enters the build menu', () => {
    const detail = createDetail();
    const field = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
      availableUpgrades: [],
    };
    renderColonyDetail(detail, {
      colony: { ...createColony(detail), fields: [field] },
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Feld 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Baumenü öffnen' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Baumenü' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('button', { name: mineBuilding.name }),
    ).toBeTruthy();
  });

  it.each(contextPanelFixtures)(
    'opens $content only from the enabled function $functionId field action',
    ({ functionId, action, content, view }) => {
      const detail = createDetail();
      addContextPanelData(detail, view, functionId);
      const building = { ...fz1Building, functions: [functionId] };
      const field = {
        id: 10,
        fieldIndex: 5,
        fieldType: 101,
        terrainTileId: null,
        layer: 'SURFACE' as const,
        buildingId: building.id,
        isBuilding: false,
        isActive: true,
        buildProgress: 100,
        buildFinishesAt: null,
        availableUpgrades: [],
      };
      renderColonyDetail(detail, {
        colony: { ...createColony(detail), fields: [field] },
        allBuildingDefs: [building],
      });

      fireEvent.click(
        screen.getByRole('button', { name: `Feld 5: ${building.name}` }),
      );
      fireEvent.click(screen.getByRole('button', { name: action }));

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText(content)).toBeTruthy();
      fireEvent.click(
        screen.getByRole('button', { name: 'Zurück zu Informationen' }),
      );
      expect(screen.getByRole('heading', { name: 'Planet' })).toBeTruthy();
    },
  );

  it('restores focus to the triggering field after closing the dialog', () => {
    const detail = createDetail();
    const field = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
      availableUpgrades: [],
    };
    renderColonyDetail(detail, {
      colony: { ...createColony(detail), fields: [field] },
    });
    const fieldButton = screen.getByRole('button', { name: 'Feld 1' });

    fieldButton.focus();
    fireEvent.click(fieldButton);
    fireEvent.click(screen.getByRole('button', { name: 'Dialog schließen' }));

    expect(document.activeElement).toBe(fieldButton);
  });

  it('renders build menu placeholders and building hover titles', () => {
    const detail = createDetail();

    renderColonyDetail(detail, {
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    expect(screen.getByTitle(new RegExp(`^${mineBuilding.name}`))).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Soziales 1' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Industrie 0' })).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Infrastruktur 0' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Energie 0' })).toBeTruthy();
  });

  it('uses detail inventory names when storage definitions are missing', () => {
    const detail = createDetail();
    detail.inventory = [
      {
        id: 5,
        commodityId: 5,
        name: 'Deuterium-Vorrat',
        nameShort: 'DEU',
        amount: 100,
        delta: 0,
      },
    ];

    renderColonyDetail(detail, {
      colony: createColony(detail),
      commodities: [],
    });

    expect(screen.getByText('Lagerraum')).toBeTruthy();
    expect(screen.getByText('Deuterium-Vorrat')).toBeTruthy();
    expect(screen.getAllByTitle('Deuterium-Vorrat')).toHaveLength(1);
  });

  it('hides zero-amount storage rows', () => {
    const detail = createDetail();
    const colony = {
      ...createColony(detail),
      storage: [
        { id: 1, colonyId: 1, commodityId: 100, amount: 5 },
        { id: 2, colonyId: 1, commodityId: 200, amount: 0 },
      ],
    };

    renderColonyDetail(detail, {
      colony,
      commodities: [
        { id: 100, name: 'Visible Ore', nameShort: 'VIS' },
        { id: 200, name: 'Empty Rump', nameShort: 'EMP' },
      ],
    });

    expect(screen.getByText('Lagerraum')).toBeTruthy();
    expect(screen.getByTitle('Visible Ore')).toBeTruthy();
    expect(screen.queryByTitle('Empty Rump')).toBeNull();
  });

  it('shows storage capacity without waste access in storage', () => {
    const detail = createDetail();
    detail.storage = { current: 4, max: 10, delta: -2 };
    detail.waste = { canDiscard: true, requiredFunctionId: 1 };

    renderColonyDetail(detail);

    expect(screen.getByText('4/10')).toBeTruthy();
    expect(screen.getByText('-2')).toBeTruthy();
    expect(screen.getByLabelText('Koloniefelder')).toBeTruthy();
    expect(screen.getByText('Lagerraum')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Müllverbrennung' }),
    ).toBeNull();
  });

  it('does not expose waste from storage while changing build selection', () => {
    const detail = createDetail();
    detail.waste = { canDiscard: true, requiredFunctionId: 1 };
    const onBuild = vi.fn();
    const field = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: null,
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
      availableUpgrades: [],
    };

    renderColonyDetail(detail, {
      colony: { ...createColony(detail), fields: [field] },
      buildingDefs: [mineBuilding],
      allBuildingDefs: [mineBuilding],
      onBuild,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Baumenü' }));
    fireEvent.click(screen.getByRole('button', { name: mineBuilding.name }));
    const fieldButton = screen.getByRole('button', { name: 'Feld 1' });
    fireEvent.mouseEnter(fieldButton);

    expect(fieldButton.className).toContain('ring-swu-accent');
    expect(fieldButton.title).toContain(`Bauen: ${mineBuilding.name}`);
    expect(screen.getByText('Vorschau für Feld 1')).toBeTruthy();
    expect(
      screen.getByRole('checkbox', {
        name: 'Nach Fertigstellung deaktivieren',
      }),
    ).toBeTruthy();

    expect(
      screen.queryByRole('button', { name: 'Müllverbrennung' }),
    ).toBeNull();
    expect(onBuild).not.toHaveBeenCalled();
  });

  it.each([undefined, false])(
    'hides waste access when canDiscard is %s',
    (canDiscard) => {
      const detail = createDetail();
      detail.waste =
        canDiscard === undefined
          ? undefined
          : { canDiscard, requiredFunctionId: 1 };

      renderColonyDetail(detail);

      expect(
        screen.queryByRole('button', { name: 'Müllverbrennung' }),
      ).toBeNull();
    },
  );

  it('opens the full orbital management panel from information', async () => {
    // STU-Kolonie: Oekosystem null, keine Umwandlung angeboten; alles andere sind die Orbit-Daten.
    const orbit = {
        colony: { energy: 40, energyMax: 80, storage: [] },
        ships: [
          {
            id: 7,
            name: 'Icarus',
            shipClassId: 1,
            crew: { current: 3, max: 5, minimum: 2 },
            battery: { current: 20, max: 40 },
            reactor: {
              fuel: { current: 10, max: 30 },
              profile: { label: 'Standard', loadUnits: 1, costs: [] },
            },
            torpedoes: null,
            cargo: { used: 2, max: 20 },
            shieldsActive: true,
            hyperdriveActive: false,
            orbitAssignment: null,
          },
        ],
      };
    const get = vi.spyOn(api, 'get').mockImplementation(async (url: string) =>
      url.endsWith('/ecosystem')
        ? null
        : url.includes('/conversion')
          ? { eligible: false, reason: null, archetype: null, zones: [], preview: null }
          : orbit,
    );
    renderColonyDetail(createDetail());

    fireEvent.click(screen.getByRole('button', { name: 'Orbitalmanagement' }));

    expect(await screen.findByText('Icarus')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Schiff' })).toBeTruthy();
    expect(screen.getByText('Kolonie-EPS 40/80')).toBeTruthy();
    expect(screen.getByLabelText('Koloniefelder')).toBeTruthy();
    expect(screen.getByText('Lagerraum')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Zurück zu Informationen' }),
    );
    expect(screen.getByRole('heading', { name: 'Planet' })).toBeTruthy();
    get.mockRestore();
  });

  it('opens the shipyard flow and submits slot-based module selections', () => {
    const detail = createDetail();
    const layout = createShipyardLayout();
    detail.shipyard.shipClassLayouts = [layout];
    detail.availableShipModules = [
      {
        commodityId: 9001,
        commodityName: 'Laserkanone',
        amount: 2,
        moduleType: 'Laser',
        moduleCategory: 'WEAPONS',
        shipyardGroup: 'OFFENSE_SYSTEMS',
        shipyardType: 'ENERGY_WEAPON',
        moduleLevel: 3,
        moduleClass: 3,
        researchRequired: 'Waffenmodule Stufe II',
        faction: null,
        displayName: 'Turbolaser Mk III',
        crewRequired: 2,
        effects: ['Energiewaffenschaden: +10%'],
        shipyardModuleStats: {
          level: 3,
          upgradeFactor: 20,
          downgradeFactor: 10,
          crew: 2,
          energyCost: 60,
          defaultFactor: 10,
        },
      },
      {
        commodityId: 9002,
        commodityName: 'Schild',
        amount: 1,
        moduleType: 'Shield',
        moduleCategory: 'SHIELDS',
        shipyardGroup: 'DEFENSE_SYSTEMS',
        shipyardType: 'SHIELDS',
        moduleLevel: 2,
        moduleClass: 2,
        researchRequired: 'Schildmodule Stufe I',
        faction: null,
        displayName: 'Particle Shield Mk II',
        crewRequired: 1,
        effects: ['Schildkapazität: +10%'],
        shipyardModuleStats: {
          level: 2,
          upgradeFactor: 20,
          downgradeFactor: 10,
          crew: 1,
          energyCost: 40,
          defaultFactor: 10,
        },
      },
      {
        commodityId: 9003,
        commodityName: 'Torpedobank',
        amount: 1,
        moduleType: 'Torpedo',
        moduleCategory: 'WEAPONS',
        shipyardGroup: 'OFFENSE_SYSTEMS',
        shipyardType: 'TORPEDO_BANK',
        moduleLevel: 1,
        moduleClass: 1,
        researchRequired: 'Waffenmodule Stufe I',
        faction: null,
        displayName: 'Torpedobank Mk I',
        crewRequired: 0,
        effects: ['Torpedoleistung: +0%'],
        shipyardModuleStats: {
          level: 1,
          upgradeFactor: 150,
          downgradeFactor: 100,
          crew: 0,
          energyCost: 20,
          defaultFactor: 0,
        },
      },
      {
        commodityId: 9004,
        commodityName: 'Spezialmodul Alpha',
        amount: 1,
        moduleType: 'Special Alpha',
        moduleCategory: 'SPECIAL',
        shipyardGroup: 'CORE_SYSTEMS',
        shipyardType: 'SPECIAL',
        moduleLevel: 1,
        moduleClass: 1,
        researchRequired: null,
        faction: null,
        displayName: 'Spezialmodul Alpha',
        crewRequired: 0,
        effects: ['Alpha-Effekt'],
        shipyardModuleStats: null,
      },
      {
        commodityId: 9005,
        commodityName: 'Spezialmodul Beta',
        amount: 1,
        moduleType: 'Special Beta',
        moduleCategory: 'SPECIAL',
        shipyardGroup: 'CORE_SYSTEMS',
        shipyardType: 'SPECIAL',
        moduleLevel: 1,
        moduleClass: 1,
        researchRequired: null,
        faction: null,
        displayName: 'Spezialmodul Beta',
        crewRequired: 0,
        effects: ['Beta-Effekt'],
        shipyardModuleStats: null,
      },
    ];
    detail.crew = {
      available: 8,
      assignedToColony: 0,
      inTraining: 0,
      localLimit: 0,
      globalLimit: 0,
      remainingGlobal: 0,
      trainableNow: 0,
      trainingQueue: [],
    };

    const onBuildShip = vi.fn().mockResolvedValue(undefined);
    render(
      <PanelShipyard
        shipyard={detail.shipyard}
        shipClasses={[shipClassFixture]}
        queue={detail.shipBuildQueue ?? []}
        availableModules={detail.availableShipModules ?? []}
        availableCrew={detail.crew?.available ?? 0}
        commodityMap={{}}
        orbitShips={detail.orbitShips}
        buildplans={detail.buildplans ?? []}
        onBuildShip={onBuildShip}
        onDisassembleShip={noopPromise}
        onQueueShipRepair={noopPromise}
        onQueueShipRetrofit={noopPromise}
        onCancelShipyardQueue={noopPromise}
        onReactivateShipyardQueue={noopPromise}
        onCreateBuildplan={noopPromise}
        onRenameBuildplan={noopPromise}
        onDeleteBuildplan={noopPromise}
        onBuildFromBuildplan={noopPromise}
      />,
    );

    openShipyardCard();
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
    expect(screen.getByText('Rumpf auswählen')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Nebulon-B/ }));
    expect(screen.getByText(/Modul-Designer/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Energiewaffe/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Schilde/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Torpedobank/ })).toBeTruthy();
    expect(screen.getByText('Spezialslot I')).toBeTruthy();
    expect(screen.getByText('Spezialslot II')).toBeTruthy();
    expect(screen.queryByText('Hauptsysteme')).toBeNull();
    expect(screen.queryByText('Offensivsysteme')).toBeNull();
    expect(screen.queryByText('Defensivsysteme')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Energiewaffe/ }));
    expect(screen.getByText(/Turbolaser Mk III/)).toBeTruthy();
    expect(screen.getByText(/Crew 2 · Lager/)).toBeTruthy();
    expect(screen.getByText(/Energiewaffenschaden/)).toBeTruthy();
    expect(screen.queryByText(/Torpedobank Mk I/)).toBeNull();
    fireEvent.click(screen.getByText(/Turbolaser Mk III/));

    fireEvent.click(screen.getByRole('button', { name: /Torpedobank/ }));
    expect(screen.getByText(/Torpedobank Mk I/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Torpedobank Mk I/));

    fireEvent.click(screen.getByRole('button', { name: /Schilde/ }));
    expect(screen.getByText(/Particle Shield Mk II/)).toBeTruthy();
    expect(screen.getByText(/Schildkapazität: \+10%/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Particle Shield Mk II/));
    expect(screen.getByText(/benötigt 7 \/ maximal 8/)).toBeTruthy();

    fireEvent.click(screen.getByText('Spezialslot I'));
    expect(screen.getByText(/Spezialmodul Alpha/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Spezialmodul Alpha/));
    fireEvent.click(screen.getByRole('button', { name: /Spezialslot II/ }));
    expect(screen.getByText(/Spezialmodul Beta/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Spezialmodul Beta/));

    fireEvent.change(screen.getByDisplayValue('Nebulon-B'), {
      target: { value: 'Nebulon-B Test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Schiff bauen' }));
    expect(onBuildShip).toHaveBeenCalledWith(
      101,
      'Nebulon-B Test',
      expect.arrayContaining([
        ...createShipyardSelections(),
        { slotId: 'frigate-special-1', commodityId: 9004 },
        { slotId: 'frigate-special-2', commodityId: 9005 },
      ]),
      'Nebulon-B Bauplan',
      800400028,
    );
  });

  it('disables deleting buildplans that are in use', async () => {
    const detail = createDetail();
    detail.buildplans = [
      {
        id: 7,
        shipClassId: 101,
        name: 'Aktiver Bauplan',
        signature: 'signature',
        moduleSelections: [],
        moduleCommodityIds: [],
        moduleTypes: [],
        canDelete: false,
      },
    ];
    const onDeleteBuildplan = vi.fn().mockResolvedValue(undefined);

    render(
      <PanelShipyard
        shipyard={detail.shipyard}
        shipClasses={[shipClassFixture]}
        queue={[]}
        availableModules={[]}
        availableCrew={0}
        commodityMap={{}}
        orbitShips={[]}
        buildplans={detail.buildplans}
        onBuildShip={noopPromise}
        onDisassembleShip={noopPromise}
        onQueueShipRepair={noopPromise}
        onQueueShipRetrofit={noopPromise}
        onCancelShipyardQueue={noopPromise}
        onReactivateShipyardQueue={noopPromise}
        onCreateBuildplan={noopPromise}
        onRenameBuildplan={noopPromise}
        onDeleteBuildplan={onDeleteBuildplan}
        onBuildFromBuildplan={noopPromise}
      />,
    );

    openShipyardCard();
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
    const deleteButton = screen.getByRole('button', {
      name: 'Bauplan Aktiver Bauplan löschen',
    });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.mouseEnter(deleteButton.parentElement!);
    expect(
      await screen.findByText(
        'Der Bauplan wird von einem Auftrag oder Schiff verwendet.',
      ),
    ).toBeTruthy();
    expect(onDeleteBuildplan).not.toHaveBeenCalled();
  });

  it('shows backend build errors in the module designer', async () => {
    const detail = createDetail();
    const layout = createShipyardLayout();
    detail.shipyard.shipClassLayouts = [layout];
    const onBuildShip = vi
      .fn()
      .mockRejectedValue(new Error('Crew maximum exceeded'));

    render(
      <PanelShipyard
        shipyard={detail.shipyard}
        shipClasses={[shipClassFixture]}
        queue={[]}
        availableModules={[]}
        availableCrew={8}
        commodityMap={{}}
        orbitShips={[]}
        buildplans={[]}
        onBuildShip={onBuildShip}
        onDisassembleShip={noopPromise}
        onQueueShipRepair={noopPromise}
        onQueueShipRetrofit={noopPromise}
        onCancelShipyardQueue={noopPromise}
        onReactivateShipyardQueue={noopPromise}
        onCreateBuildplan={noopPromise}
        onRenameBuildplan={noopPromise}
        onDeleteBuildplan={noopPromise}
        onBuildFromBuildplan={noopPromise}
      />,
    );

    openShipyardCard();
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
    fireEvent.click(screen.getByRole('button', { name: /Nebulon-B/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Schiff bauen' }));

    expect(await screen.findByText('Crew maximum exceeded')).toBeTruthy();
    expect(screen.getByText(/Modul-Designer/)).toBeTruthy();
  });

  it('shows only freighters with a stored matching shipyard function', () => {
    const detail = createDetail();
    detail.shipyard.fighterPresentFunctionIds = [];
    detail.shipyard.fighterActiveFunctionIds = [];
    detail.shipyard.presentFunctionIds = [800400028];
    detail.shipyard.activeFunctionIds = [800400028];

    const ytFreighter: ShipClassDef = {
      ...shipClassFixture,
      id: 201,
      key: 'REBEL_FREIGHTER_HAWK',
      name: 'YT-1300 Frachter',
      category: 'FREIGHTER',
      allowedBuildingFunctionIds: [800400026, 800400014],
    };
    const frigateFreighter: ShipClassDef = {
      ...shipClassFixture,
      id: 202,
      key: 'REBEL_FREIGHTER_GR75',
      name: 'GR-75 Frachter',
      category: 'FREIGHTER',
      allowedBuildingFunctionIds: [800400028, 800400014],
    };

    render(
      <PanelShipyard
        shipyard={detail.shipyard}
        shipClasses={[ytFreighter, frigateFreighter]}
        queue={detail.shipBuildQueue ?? []}
        availableModules={detail.availableShipModules ?? []}
        availableCrew={detail.crew?.available ?? 0}
        commodityMap={{}}
        orbitShips={detail.orbitShips}
        buildplans={detail.buildplans ?? []}
        onBuildShip={noopPromise}
        onDisassembleShip={noopPromise}
        onQueueShipRepair={noopPromise}
        onQueueShipRetrofit={noopPromise}
        onCancelShipyardQueue={noopPromise}
        onReactivateShipyardQueue={noopPromise}
        onCreateBuildplan={noopPromise}
        onRenameBuildplan={noopPromise}
        onDeleteBuildplan={noopPromise}
        onBuildFromBuildplan={noopPromise}
      />,
    );

    openShipyardCard();
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));

    expect(screen.getByText('GR-75 Frachter')).toBeTruthy();
    expect(screen.queryByText(/YT-1300 Frachter/)).toBeNull();
  });
});
