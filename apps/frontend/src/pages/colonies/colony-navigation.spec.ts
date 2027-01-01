import {
  COLONY_MAIN_VIEWS,
  getBuildingContextActions,
} from './colony-navigation';

describe('colony navigation', () => {
  it('defines exactly the five approved main views', () => {
    expect(COLONY_MAIN_VIEWS.map((view) => view.label)).toEqual([
      'Informationen',
      'Baumenü',
      'Soziales',
      'Gebäudeschaltung',
      'Einstellungen',
    ]);
  });

  it('maps field functions to enabled context actions', () => {
    expect(
      getBuildingContextActions([800400025, 800400027, 800400002, 800400016], true).map((action) => [
        action.view,
        action.enabled,
      ]),
    ).toEqual([
      ['hangar', true],
      ['shipyard', true],
      ['fabrication', true],
      ['defense', true],
    ]);
  });

  it('shows the telescope context action only for function 31', () => {
    expect(getBuildingContextActions([800400023], false)).toEqual([
      {
        view: 'telescope',
        label: 'Hyperraum-Teleskop',
        enabled: true,
        functionId: 800400023,
      },
    ]);
    expect(getBuildingContextActions([800400022], true)).not.toContainEqual(
      expect.objectContaining({ view: 'telescope' }),
    );
  });

  it('keeps an inactive function visible with a reason', () => {
    expect(getBuildingContextActions([800400025], false)).toEqual([
      {
        view: 'hangar',
        label: 'Hangar öffnen',
        enabled: false,
        functionId: 800400025,
        reason: 'Gebäude ist deaktiviert',
      },
    ]);
  });

  it('opens a deactivated shipyard like STU, for disassembly', () => {
    expect(getBuildingContextActions([800400027], false)).toEqual([
      { view: 'shipyard', label: 'Werft öffnen', enabled: true, functionId: 800400027 },
    ]);
  });

  it('maps warehouse function 23 to server-controlled waste availability', () => {
    expect(
      getBuildingContextActions([800400015], true, {
        waste: { enabled: true },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: true,
        functionId: 800400015,
      },
    ]);
    expect(
      getBuildingContextActions([800400015], false, {
        waste: { enabled: true },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: true,
        functionId: 800400015,
      },
    ]);
    expect(
      getBuildingContextActions([800400015], true, {
        waste: { enabled: false, reason: 'Lager blockiert' },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: false,
        functionId: 800400015,
        reason: 'Lager blockiert',
      },
    ]);
  });

  // The fighter yard (5) opens through the shipyard; the hangar entry belongs to the airfield (4) only.
  it('recognizes every canonical function group boundary', () => {
    expect(
      getBuildingContextActions(
        [800400026, 800400027, 800400028, 800400029, 800400013, 800400030, 800400010, 800400021, 800400022, 800400016, 800400020],
        true,
      ).map((action) => action.view),
    ).toEqual([
      'shipyard',
      'fabrication',
      'fabrication',
      'fabrication',
      'defense',
    ]);
  });

  it('opens module, component and torpedo fabs as separate STU menus with the clicked function', () => {
    expect(getBuildingContextActions([800400003], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Modulherstellung',
        enabled: true,
        functionId: 800400003,
      },
    ]);
    expect(getBuildingContextActions([800400021], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Komponentenherstellung',
        enabled: true,
        functionId: 800400021,
      },
    ]);
    expect(getBuildingContextActions([800400030], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Torpedoherstellung',
        enabled: true,
        functionId: 800400030,
      },
    ]);
  });

  it('opens a spaceport through its fighter yard only, a landing pad through the hangar', () => {
    const views = (functionIds: number[]) => getBuildingContextActions(functionIds, true).map(({ view }) => view);
    expect(views([800400025, 800400026, 800400024])).toEqual(['shipyard']);
    expect(views([800400025])).toEqual(['hangar']);
  });

  it('deduplicates functions belonging to the same context view', () => {
    expect(
      getBuildingContextActions([800400026, 800400027, 800400002, 800400003, 800400016, 800400017], true).map(
        (action) => action.view,
      ),
    ).toEqual(['shipyard', 'fabrication', 'defense']);
  });

  it('ignores empty and unsupported function IDs', () => {
    expect(getBuildingContextActions([], true)).toEqual([]);
    expect(getBuildingContextActions([0, 19, 999], true)).toEqual([]);
  });
});
