import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PanelShipyard } from './PanelShipyard';

const noop = vi.fn();

describe('PanelShipyard passive repair', () => {
  it('explains per-step material use instead of upfront costs', () => {
    render(
      <PanelShipyard
        shipyard={{
          unlocked: true,
          completed: true,
          inProgress: false,
          buildingId: 85130100,
          buildingName: 'Korvettenwerft',
          presentFunctionIds: [800400027],
          activeFunctionIds: [800400027],
          repairPresentFunctionIds: [800400014],
          repairActiveFunctionIds: [800400014],
          shipClassLayouts: [],
        }}
        shipClasses={[]}
        queue={[]}
        availableModules={[]}
        availableCrew={0}
        commodityMap={{}}
        orbitShips={[]}
        buildplans={[]}
        onBuildShip={noop}
        onDisassembleShip={noop}
        onQueueShipRepair={noop}
        onQueueShipRetrofit={noop}
        onCancelShipyardQueue={noop}
        onReactivateShipyardQueue={noop}
        onCreateBuildplan={noop}
        onRenameBuildplan={noop}
        onDeleteBuildplan={noop}
        onBuildFromBuildplan={noop}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffsreparatur/ }));

    expect(
      screen.getByText(/Material wird je Reparaturschritt verbraucht/),
    ).toBeTruthy();
    expect(screen.getByText(/fehlende Ersatzteile pausieren/)).toBeTruthy();
  });
});

describe('PanelShipyard EPS cost and function occupation', () => {
  const shipClass = {
    id: 1,
    key: 'TEST_CORVETTE',
    name: 'Test Corvette',
    category: 'CORVETTE',
    unlocked: true,
    crewMin: 0,
    crewMax: 2,
    hullBase: 10,
    shieldBase: 5,
    cargoCapacity: 1,
    allowedBuildingFunctionIds: [800400027],
  };
  const shipyard = {
    unlocked: true,
    completed: true,
    inProgress: false,
    buildingId: 85130100,
    buildingName: 'Korvettenwerft',
    presentFunctionIds: [800400027],
    activeFunctionIds: [800400027],
    repairPresentFunctionIds: [],
    repairActiveFunctionIds: [],
    shipClassLayouts: [
      {
        shipClassId: 1,
        inUseCount: 3,
        buildplanCount: 2,
        imageKey: 'x',
        layoutKey: 'x',
        slots: [],
        resourceOnly: false,
        baseStats: {
          moduleLevel: 3,
          baseCrew: 1,
          reactorLimit: 100,
          baseEvadeChance: 0,
          baseHull: 10,
          baseShield: 0,
          baseDamage: 0,
          baseSensorRange: 0,
          baseWarpdrive: 0,
          baseEps: 10,
          baseReactor: 10,
          epsCost: 50,
        },
      },
    ],
  };
  const queueJob = (overrides: Record<string, unknown>) => ({
    id: 3,
    shipClassId: 1,
    name: 'Bauauftrag',
    mode: 'BUILD',
    buildingFunctionId: 800400027,
    buildPlanName: null,
    moduleSelections: [],
    moduleTypes: [],
    finishesAt: '2026-10-30T12:00:00.000Z',
    status: 'QUEUED',
    ...overrides,
  });
  const renderPanel = (
    queue: unknown[],
    onBuildShip = vi.fn(),
    availableEnergy = 20,
    orbitShips: unknown[] = [],
    onDisassembleShip = noop,
    yard: Record<string, unknown> = shipyard,
    classes: unknown[] = [shipClass],
    modules: unknown[] = [],
  ) =>
    render(
      <PanelShipyard
        shipyard={yard as never}
        shipClasses={classes as never}
        queue={queue as never}
        availableModules={modules as never}
        availableCrew={0}
        availableEnergy={availableEnergy}
        commodityMap={{}}
        orbitShips={orbitShips as never}
        buildplans={[]}
        onBuildShip={onBuildShip}
        onDisassembleShip={onDisassembleShip}
        onQueueShipRepair={noop}
        onQueueShipRetrofit={noop}
        onCancelShipyardQueue={noop}
        onReactivateShipyardQueue={noop}
        onCreateBuildplan={noop}
        onRenameBuildplan={noop}
        onDeleteBuildplan={noop}
        onBuildFromBuildplan={noop}
      />,
    );
  const openDesigner = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
    fireEvent.click(screen.getByRole('button', { name: /Test Corvette/ }));
  };

  const openShipDesigner = (shipClassName: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(shipClassName) }),
    );
  };

  describe('fighter yard', () => {
    const fighterYard = 800400026;
    const fighter = (id: number, name: string, role: string, extra = {}) => ({
      ...shipClass, id, key: name, name, category: 'FIGHTER', role, allowedBuildingFunctionIds: [fighterYard], ...extra,
    });
    const classes = [fighter(1, 'X-Wing', 'PULSE'), fighter(2, 'U-Wing', 'SHUTTLE'), fighter(3, 'TIE', 'PULSE')];
    // The TIE has no layout: it is built in series.
    const yard = {
      ...shipyard,
      presentFunctionIds: [fighterYard],
      activeFunctionIds: [fighterYard],
      shipClassLayouts: [1, 2].map((shipClassId) => ({ ...shipyard.shipClassLayouts[0], shipClassId })),
    };
    const orbit = (canRepair: boolean) =>
      [1, 2, 3].map((shipClassId) => ({ id: shipClassId, name: `Schiff ${shipClassId}`, shipClassId, canRetrofit: true, canRepair, crew: 1 }));

    it('designs, refits and repairs combat fighters besides building hulls', () => {
      renderPanel([], vi.fn(), 50, orbit(true), noop, yard, classes);
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      expect(screen.getByRole('button', { name: /Rumpfbau/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Schiffsreparatur/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Schiffsumrüstung.*1 passendes Schiff/ })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
      expect(screen.getByRole('button', { name: /X-Wing/ })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /U-Wing|TIE/ })).toBeNull();
    });

    it('says why nothing can be refitted when only shuttles are in orbit', () => {
      renderPanel([], vi.fn(), 50, [orbit(false)[1]], noop, yard, classes);
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      expect(screen.getByRole('button', { name: /Schiffsumrüstung.*Kein umrüstbarer Jäger im Hangar oder Orbit/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Schiffsreparatur.*0 beschädigte/ })).toBeTruthy();
    });

    it('refits landed fighters and new hulls like ships in orbit', async () => {
      const refit = vi.fn();
      const modules = [{ slotId: 'weapon', commodityId: 1 }];
      const hangarShips = [
        { key: 'a', name: 'Rot 5', amount: 1, shipClassId: 1, shipClassName: 'X-Wing', modules },
        { key: null, name: 'X-Wing', amount: 2, shipClassId: 1, shipClassName: 'X-Wing', modules },
        { key: 'b', name: 'Fähre', amount: 1, shipClassId: 2, shipClassName: 'U-Wing', modules },
      ];
      const { rerender } = renderPanel([], vi.fn(), 50, [], noop, yard, classes);
      rerender(
        <PanelShipyard
          shipyard={yard as never} shipClasses={classes as never} queue={[]} availableModules={[]} availableCrew={0}
          commodityMap={{}} orbitShips={[]} buildplans={[]} hangarShips={hangarShips} onQueueLandedRetrofit={refit}
          onBuildShip={noop} onDisassembleShip={noop} onQueueShipRepair={noop} onQueueShipRetrofit={noop}
          onCancelShipyardQueue={noop} onReactivateShipyardQueue={noop} onCreateBuildplan={noop}
          onRenameBuildplan={noop} onDeleteBuildplan={noop} onBuildFromBuildplan={noop}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      fireEvent.click(screen.getByRole('button', { name: /Schiffsumrüstung.*2 passende Schiffe/ }));
      expect(screen.getByText('X-Wing · gelandet')).toBeTruthy();
      expect(screen.getByText('Neuer Rumpf mit Standardausrüstung ×2')).toBeTruthy();
      fireEvent.click(screen.getAllByRole('button', { name: 'Umrüsten' })[0]);
      fireEvent.click(screen.getByRole('button', { name: 'Umrüstung starten' }));
      await vi.waitFor(() => expect(refit).toHaveBeenCalledWith(hangarShips[0], modules, 'Rot 5 Umrüstung', fighterYard));
    });

    it('offers only hulls when no fighter can be designed', () => {
      renderPanel([], vi.fn(), 50, [], noop, yard, [classes[1], classes[2]]);
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      expect(screen.getByRole('button', { name: /Rumpfbau/ })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Schiffbau|Schiffsumrüstung|Schiffsreparatur/ })).toBeNull();
    });
  });

  it('previews recovered supplies and confirms before disassembly', () => {
    const disassemble = vi.fn();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPanel(
      [],
      vi.fn(),
      50,
      [
        {
          id: 8,
          name: 'Alpha',
          shipClassId: 1,
          canDisassemble: true,
          crew: 1,
          crewMax: 2,
          disassemblyReturns: {
            reactorFuel: [{ commodityId: 5, amount: 2 }],
            torpedoes: [{ commodityId: 81, amount: 3 }],
          },
        },
      ],
      disassemble,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffdemontage/ }));
    expect(screen.getByText(/einige eingebaute Module/i)).toBeTruthy();
    expect(screen.getByText(/Reaktorladung: 2/)).toBeTruthy();
    expect(screen.getByText(/Torpedos: 3/)).toBeTruthy();
    expect(screen.getByText(/freien Lagerplatz/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Demontieren' }));
    expect(disassemble).not.toHaveBeenCalled();
    expect(confirm.mock.calls[0][0]).toContain('Reaktorladung: 2');
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Demontieren' }));
    expect(disassemble).toHaveBeenCalledWith(8);
    confirm.mockRestore();
  });

  describe('disassembly like STU (col-AUD-14)', () => {
    const alpha = (lostCargo: unknown[]) => ({
      id: 8,
      name: 'Alpha',
      shipClassId: 1,
      canDisassemble: true,
      crew: 1,
      crewMax: 2,
      disassemblyReturns: { reactorFuel: [], torpedoes: [], lostCargo },
    });

    it('warns that the cargo is destroyed and repeats it in the confirmation', () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
      renderPanel([], vi.fn(), 50, [alpha([{ commodityId: 2, amount: 4 }])]);
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      fireEvent.click(screen.getByRole('button', { name: /Schiffdemontage/ }));
      expect(screen.getByRole('alert').textContent).toContain(
        'Die Fracht des Schiffs (4 Einheiten) geht bei der Demontage verloren: 4 Ware #2',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Demontieren' }));
      expect(confirm.mock.calls[0][0]).toContain('(4 Einheiten) geht bei der Demontage verloren');
      confirm.mockRestore();
    });

    it('shows no cargo warning for an empty hold', () => {
      renderPanel([], vi.fn(), 50, [alpha([])]);
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      fireEvent.click(screen.getByRole('button', { name: /Schiffdemontage/ }));
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('opens a deactivated shipyard for disassembly only', () => {
      renderPanel([], vi.fn(), 50, [alpha([])], noop, {
        ...shipyard,
        activeFunctionIds: [],
      });
      fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
      const disabled = (name: RegExp) =>
        (screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
      expect(disabled(/Schiffbau/)).toBe(true);
      expect(disabled(/Schiffsreparatur/)).toBe(true);
      expect(disabled(/Schiffsumrüstung/)).toBe(true);
      expect(disabled(/Schiffdemontage/)).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: /Schiffdemontage/ }));
      expect(screen.getByRole('button', { name: 'Demontieren' })).toBeTruthy();
    });
  });

  it('shows EPS cost against available energy and sends the selected function', () => {
    const onBuildShip = vi.fn();
    renderPanel([], onBuildShip);

    openDesigner();

    expect(screen.getByText(/Energiekosten 50 \(vorhanden 20\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Schiff bauen' }));
    expect(onBuildShip).toHaveBeenCalledWith(
      1,
      'Test Corvette',
      expect.anything(),
      expect.anything(),
      800400027,
    );
  });

  it('shows edited X-Wing crew limits and keeps the B-Wing crew values independent', () => {
    const xWing = {
      ...shipClass,
      id: 1,
      key: 'REBEL_FIGHTER_X_WING',
      name: 'X-Wing',
      category: 'FIGHTER',
      role: 'PULSE',
      crewMin: 1,
      crewMax: 5,
    };
    const bWing = {
      ...shipClass,
      id: 2,
      key: 'REBEL_FIGHTER_B_WING',
      name: 'B-Wing',
      category: 'FIGHTER',
      role: 'TORPEDO',
      crewMin: 1,
      crewMax: 2,
    };
    const layout = (shipClassId: number, baseCrew: number) => ({
      ...shipyard.shipClassLayouts[0],
      shipClassId,
      slots: [],
      baseStats: {
        ...shipyard.shipClassLayouts[0].baseStats,
        baseCrew,
      },
    });
    renderPanel(
      [],
      vi.fn(),
      0,
      [],
      noop,
      {
        ...shipyard,
        presentFunctionIds: [800400027],
        activeFunctionIds: [800400027],
        shipClassLayouts: [layout(1, 1), layout(2, 1)],
      },
      [xWing, bWing],
    );

    openShipDesigner('X-Wing');
    expect(
      screen.getByText((_, element) => element?.textContent === 'Crew: 1/5'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    fireEvent.click(screen.getByRole('button', { name: /B-Wing/ }));
    expect(
      screen.getByText((_, element) => element?.textContent === 'Crew: 1/2'),
    ).toBeTruthy();
  });

  it('shows zero fixed crew and preserves empty hull slots without fallback modules', () => {
    const freighter = {
      ...shipClass,
      category: 'FREIGHTER',
      role: 'COLONIZER',
      crewMin: 0,
      crewMax: 0,
    };
    renderPanel(
      [],
      vi.fn(),
      0,
      [],
      noop,
      {
        ...shipyard,
        shipClassLayouts: [
          {
            ...shipyard.shipClassLayouts[0],
            slots: [],
            baseStats: {
              ...shipyard.shipClassLayouts[0].baseStats,
              baseCrew: 0,
            },
          },
        ],
      },
      [freighter],
    );

    openShipDesigner('Test Corvette');

    expect(
      screen.getByText((_, element) => element?.textContent === 'Crew: 0/0'),
    ).toBeTruthy();
    expect(
      screen.getByText((_, element) => element?.textContent === 'Module: 0/0'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Computer' })).toBeNull();
    expect(screen.queryByText('Keine Module verfügbar')).toBeNull();
  });

  it('adds computer automation after clamping the selected module crew to the standard baseline', () => {
    const modules = [
      {
        commodityId: 101,
        amount: 3,
        moduleType: 'Astromechdroide',
        moduleCategory: 'COMPUTER',
        shipyardGroup: 'COMPUTER',
        shipyardType: 'COMPUTER',
        moduleLevel: 2,
        moduleClass: 1,
        researchRequired: null,
        faction: null,
        displayName: 'Astromechdroide II',
        reactorLoad: 5,
        effects: [],
        shipyardModuleStats: null,
        compatibleShipClassIds: [1],
      },
      {
        commodityId: 102,
        amount: 3,
        moduleType: 'Astromechdroide',
        moduleCategory: 'COMPUTER',
        shipyardGroup: 'COMPUTER',
        shipyardType: 'COMPUTER',
        moduleLevel: 1,
        moduleClass: 1,
        researchRequired: null,
        faction: null,
        displayName: 'Astromechdroide I',
        reactorLoad: 98,
        effects: [],
        shipyardModuleStats: null,
        compatibleShipClassIds: [1],
      },
    ];
    renderPanel(
      [],
      vi.fn(),
      0,
      [],
      noop,
      {
        ...shipyard,
        shipClassLayouts: [
          {
            ...shipyard.shipClassLayouts[0],
            slots: [
              {
                slotId: 'computer_1',
                moduleCategory: 'COMPUTER',
                label: 'Computer',
                anchorX: 0,
                anchorY: 0,
                calloutSide: 'left',
                order: 0,
              },
            ],
            baseStats: {
              ...shipyard.shipClassLayouts[0].baseStats,
              baseCrew: 1,
              reactorLimit: 100,
              standardLevel: 2,
            },
          },
        ],
      },
      [{ ...shipClass, crewMax: 5 }],
      modules,
    );

    openDesigner();
    fireEvent.click(screen.getByRole('button', { name: /Computer/ }));
    fireEvent.click(
      screen.getByRole('button', {
        name: /^Astromechdroide I Reaktorlast 101 %/,
      }),
    );

    expect(
      screen.getByText((_, element) => element?.textContent === 'Crew: 1/5'),
    ).toBeTruthy();
    expect(screen.getByText('benötigt 1 / maximal 5')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Reaktorlast' }).getAttribute('aria-valuetext')).toBe('101 von 100 %');
    expect(screen.getByRole('alert').textContent).toContain('Der Reaktor ist überlastet');
    expect((screen.getByRole('button', { name: 'Schiff bauen' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows type, counters and labels without a broken portrait for an unmapped hull', () => {
    renderPanel([]);
    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));

    const tile = screen.getByRole('button', { name: /Test Corvette/ });
    expect(tile.querySelector('img')?.getAttribute('src')).toBeNull();
    const text = tile.textContent ?? '';
    expect(text).toContain('Typ: Korvette');
    expect(text).toContain('Hülle 10');
    expect(text).toContain('Schilde 5');
    expect(text).toContain('Laderaum 1');
    expect(text).toContain('Im Einsatz: 3');
    expect(text).toContain('Baupläne: 2');
    expect(text).not.toMatch(/Hull|Shields|Cargo/);
  });

  it('marks a function with an active build or retrofit job as occupied', () => {
    renderPanel([queueJob({ mode: 'RETROFIT', name: 'Umrüstung: Alpha' })]);

    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));

    expect(screen.getByText(/Belegt: Umrüstung/)).toBeTruthy();
  });

  it('ignores repair jobs and unbound legacy jobs for the occupation', () => {
    renderPanel([
      queueJob({ mode: 'REPAIR', id: 4 }),
      queueJob({ buildingFunctionId: null, id: 5 }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));

    expect(screen.getByText(/Frei: ein Bau- oder Umrüstauftrag/)).toBeTruthy();
  });
});

describe('PanelShipyard buildplan list and rename', () => {
  const shipClass = {
    id: 1,
    key: 'TEST_CORVETTE',
    name: 'Test Corvette',
    category: 'CORVETTE',
    unlocked: true,
    crewMin: 0,
    crewMax: 2,
    hullBase: 10,
    shieldBase: 5,
    cargoCapacity: 1,
    allowedBuildingFunctionIds: [800400027],
  };
  const shipyard = {
    unlocked: true,
    completed: true,
    inProgress: false,
    buildingId: 85130100,
    buildingName: 'Korvettenwerft',
    presentFunctionIds: [800400027],
    activeFunctionIds: [800400027],
    repairPresentFunctionIds: [],
    repairActiveFunctionIds: [],
    shipClassLayouts: [
      {
        shipClassId: 1,
        inUseCount: 0,
        buildplanCount: 1,
        imageKey: 'x',
        layoutKey: 'x',
        slots: [],
        resourceOnly: false,
        baseStats: {
          moduleLevel: 3,
          baseCrew: 1,
          reactorLimit: 100,
          baseEvadeChance: 0,
          baseHull: 10,
          baseShield: 0,
          baseDamage: 0,
          baseSensorRange: 0,
          baseWarpdrive: 0,
          baseEps: 10,
          baseReactor: 10,
          epsCost: 50,
        },
      },
    ],
  };
  const plan = (overrides: Record<string, unknown>) => ({
    id: 1,
    shipClassId: 1,
    name: 'Alpha-Plan',
    signature: 's',
    moduleSelections: [{ slotId: 'weapon_1', commodityId: 50 }],
    moduleCommodityIds: [50],
    moduleTypes: ['PHASER'],
    moduleNames: ['Phaser Mk1'],
    shipCount: 4,
    buildSeconds: 4500,
    crewRequired: 7,
    canDelete: true,
    ...overrides,
  });
  const renderPlans = (
    buildplans: unknown[],
    onRenameBuildplan: (
      id: number,
      name: string,
    ) => Promise<void> | void = noop,
  ) => {
    render(
      <PanelShipyard
        shipyard={shipyard as never}
        shipClasses={[shipClass as never]}
        queue={[]}
        availableModules={[]}
        availableCrew={0}
        commodityMap={{}}
        orbitShips={[]}
        buildplans={buildplans as never}
        onBuildShip={noop}
        onDisassembleShip={noop}
        onQueueShipRepair={noop}
        onQueueShipRetrofit={noop}
        onCancelShipyardQueue={noop}
        onReactivateShipyardQueue={noop}
        onCreateBuildplan={noop}
        onRenameBuildplan={onRenameBuildplan}
        onDeleteBuildplan={noop}
        onBuildFromBuildplan={noop}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Werft öffnen' }));
    fireEvent.click(screen.getByRole('button', { name: /Schiffbau/ }));
  };

  it('shows ship count, build time, crew and module per slot', () => {
    renderPlans([plan({})]);

    const text = screen.getByText('Alpha-Plan').closest('div')
      ?.parentElement?.textContent;
    expect(text).toContain('Test Corvette');
    expect(text).toContain('4 Schiffe');
    expect(text).toContain('Bauzeit 1h 15m');
    expect(text).toContain('Crew 7');
    expect(text).toContain('Phaser Mk1');
    expect(screen.getByTitle(/^weapon_1 · Lager \d+$/).textContent).toContain('Phaser Mk1');
  });

  it('locks delete for a plan in use and keeps it for an unused plan', () => {
    renderPlans([
      plan({ canDelete: false }),
      plan({ id: 2, name: 'Beta-Plan', signature: 't' }),
    ]);

    expect(
      (
        screen.getByRole('button', {
          name: 'Bauplan Alpha-Plan löschen',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole('button', {
          name: 'Bauplan Beta-Plan löschen',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it('renames a plan in the list and cancels without saving', async () => {
    const rename = vi.fn().mockResolvedValue(undefined);
    renderPlans([plan({})], rename);

    fireEvent.click(
      screen.getByRole('button', { name: 'Bauplan Alpha-Plan umbenennen' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
    expect(rename).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Neuer Bauplanname')).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Bauplan Alpha-Plan umbenennen' }),
    );
    fireEvent.change(screen.getByLabelText('Neuer Bauplanname'), {
      target: { value: '  Neuer Name ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(rename).toHaveBeenCalledWith(1, 'Neuer Name'));
    await waitFor(() =>
      expect(screen.queryByLabelText('Neuer Bauplanname')).toBeNull(),
    );
  });

  it('shows the server error and keeps the form open when renaming fails', async () => {
    const rename = vi
      .fn()
      .mockRejectedValue(
        new Error('Ein Bauplan mit diesem Namen existiert bereits.'),
      );
    renderPlans([plan({})], rename);

    fireEvent.click(
      screen.getByRole('button', { name: 'Bauplan Alpha-Plan umbenennen' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    expect(
      await screen.findByText(
        'Ein Bauplan mit diesem Namen existiert bereits.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Neuer Bauplanname')).toBeTruthy();
  });

  it('renames from the editor of a saved plan', async () => {
    const rename = vi.fn().mockResolvedValue(undefined);
    renderPlans([plan({})], rename);

    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten & Bauen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Name ändern' }));
    fireEvent.change(screen.getByLabelText('Neuer Bauplanname'), {
      target: { value: 'Editor-Name' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(rename).toHaveBeenCalledWith(1, 'Editor-Name'));
    expect(
      ((await screen.findByDisplayValue('Editor-Name')) as HTMLInputElement)
        .value,
    ).toBe('Editor-Name');
  });
});
