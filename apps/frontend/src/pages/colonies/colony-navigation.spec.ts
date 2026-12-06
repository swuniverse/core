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
      getBuildingContextActions([4, 6, 10, 24], true).map((action) => [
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
    expect(getBuildingContextActions([31], false)).toEqual([
      {
        view: 'telescope',
        label: 'Subraumteleskop',
        enabled: true,
        functionId: 31,
      },
    ]);
    expect(getBuildingContextActions([30], true)).not.toContainEqual(
      expect.objectContaining({ view: 'telescope' }),
    );
  });

  it('keeps an inactive function visible with a reason', () => {
    expect(getBuildingContextActions([4], false)).toEqual([
      {
        view: 'hangar',
        label: 'Hangar öffnen',
        enabled: false,
        functionId: 4,
        reason: 'Gebäude ist deaktiviert',
      },
    ]);
  });

  it('opens a deactivated shipyard like STU, for disassembly', () => {
    expect(getBuildingContextActions([6], false)).toEqual([
      { view: 'shipyard', label: 'Werft öffnen', enabled: true, functionId: 6 },
    ]);
  });

  it('maps warehouse function 23 to server-controlled waste availability', () => {
    expect(
      getBuildingContextActions([23], true, {
        waste: { enabled: true },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: true,
        functionId: 23,
      },
    ]);
    expect(
      getBuildingContextActions([23], false, {
        waste: { enabled: true },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: true,
        functionId: 23,
      },
    ]);
    expect(
      getBuildingContextActions([23], true, {
        waste: { enabled: false, reason: 'Lager blockiert' },
      }),
    ).toEqual([
      {
        view: 'waste',
        label: 'Müllverbrennung',
        enabled: false,
        functionId: 23,
        reason: 'Lager blockiert',
      },
    ]);
  });

  // The fighter yard (5) opens through the shipyard; the hangar entry belongs to the airfield (4) only.
  it('recognizes every canonical function group boundary', () => {
    expect(
      getBuildingContextActions(
        [5, 6, 7, 8, 21, 9, 18, 29, 30, 24, 28],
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
    expect(getBuildingContextActions([11], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Modulherstellung',
        enabled: true,
        functionId: 11,
      },
    ]);
    expect(getBuildingContextActions([29], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Komponentenherstellung',
        enabled: true,
        functionId: 29,
      },
    ]);
    expect(getBuildingContextActions([9], true)).toEqual([
      {
        view: 'fabrication',
        label: 'Torpedoherstellung',
        enabled: true,
        functionId: 9,
      },
    ]);
  });

  it('deduplicates functions belonging to the same context view', () => {
    expect(
      getBuildingContextActions([5, 6, 10, 11, 24, 25], true).map(
        (action) => action.view,
      ),
    ).toEqual(['shipyard', 'fabrication', 'defense']);
  });

  it('ignores empty and unsupported function IDs', () => {
    expect(getBuildingContextActions([], true)).toEqual([]);
    expect(getBuildingContextActions([0, 19, 999], true)).toEqual([]);
  });
});
