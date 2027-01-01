import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PanelHangar } from './PanelHangar';

describe('PanelHangar STU costs', () => {
  it('shows resource costs without exposing fixed start modules', () => {
    render(
      <PanelHangar
        initialView="build"
        hangar={{
          hasAirfield: true,
          hasFighterShipyard: false,
          inventory: [],
          buildable: [
            {
              shipClassId: 1,
              shipClassKey: 'REBEL_COLONIZER_ICARUS',
              shipClassName: 'I-TS Klasse Kolonieschiff',
              hangarCommodityId: 21501,
              displayName: 'I-TS Klasse Kolonieschiff Rumpf',
              buildEnergyCost: 90,
              startEnergyCost: 125,
              buildCosts: [
                { commodityId: 2, amount: 30 },
                { commodityId: 21, amount: 12 },
              ],
              defaultModules: [
                { commodityId: 10101, name: 'Matrix-Panzerung' },
              ],
              maxBuildable: 1,
              crewRequired: 0,
            },
          ],
          startable: [
            {
              shipClassId: 1,
              shipClassKey: 'REBEL_COLONIZER_ICARUS',
              shipClassName: 'I-TS Klasse Kolonieschiff',
              hangarCommodityId: 21501,
              displayName: 'I-TS Klasse Kolonieschiff Rumpf',
              amount: 1,
              startEnergyCost: 125,
              crewRequired: 0,
              defaultModules: [
                { commodityId: 10101, name: 'Matrix-Panzerung' },
              ],
            },
          ],
          landableOrbitShips: [],
        }}
        commodityMap={{
          2: { id: 2, name: 'Duranium', nameShort: 'DUR' },
          21: { id: 21, name: 'Transparentstahl', nameShort: 'TRA' },
        }}
        onBuildAirfieldRump={vi.fn()}
        onStartHangarShip={vi.fn()}
      />,
    );

    expect(screen.getByText(/30 Duranium, 12 Transparentstahl/)).toBeTruthy();
    expect(screen.queryByText(/Matrix-Panzerung/)).toBeNull();
    expect(screen.queryByText(/Defaultmodule/)).toBeNull();
    expect(screen.queryByText(/Startet mit/)).toBeNull();
  });

  it('shows the real values of a mass-produced fighter and builds a batch', async () => {
    const build = vi.fn();
    render(
      <PanelHangar
        initialView="build"
        yard="fighterYard"
        shipClasses={[{ id: 1, key: 'EMPIRE_FIGHTER_TIE_LN', name: 'TIE', category: 'FIGHTER', role: 'PULSE', hullBase: 140, shieldBase: 40, cargoCapacity: 5 } as never]}
        hangar={{
          hasAirfield: false,
          hasFighterShipyard: true,
          inventory: [],
          buildable: [{
            shipClassId: 1, shipClassKey: 'EMPIRE_FIGHTER_TIE_LN', shipClassName: 'TIE', hangarCommodityId: 2, displayName: 'TIE Rumpf',
            buildEnergyCost: 45, startEnergyCost: 10, buildCosts: [], defaultModules: [], maxBuildable: 50, crewRequired: 1,
            massProduced: true, hull: 140, shields: 0,
          }],
          startable: [],
          landableOrbitShips: [],
        }}
        commodityMap={{}}
        onBuildAirfieldRump={build}
        onStartHangarShip={vi.fn()}
      />,
    );
    expect(screen.getByText(/Hülle 140 · Schilde 0/)).toBeTruthy();
    expect(screen.getByText(/Serienbau: feste Ausrüstung/)).toBeTruthy();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Bauen' }));
    await waitFor(() => expect(build).toHaveBeenCalledWith(1, 12));
  });

  it('allows fighter construction with a fighter shipyard and no airfield', () => {
    render(
      <PanelHangar
        initialView="build"
        hangar={{
          hasAirfield: false,
          hasFighterShipyard: true,
          inventory: [],
          buildable: [
            {
              shipClassId: 1,
              shipClassKey: 'REBEL_SHUTTLE_LAAT',
              shipClassName: 'LAAT Shuttle',
              hangarCommodityId: 21401,
              displayName: 'LAAT Shuttle Rumpf',
              buildEnergyCost: 90,
              startEnergyCost: 90,
              buildCosts: [{ commodityId: 2, amount: 10 }],
              defaultModules: [],
              maxBuildable: 1,
              crewRequired: 5,
            },
          ],
          startable: [],
          landableOrbitShips: [],
        }}
        commodityMap={{
          2: { id: 2, name: 'Duranium', nameShort: 'DUR' },
        }}
        onBuildAirfieldRump={vi.fn()}
        onStartHangarShip={vi.fn()}
      />,
    );

    expect(screen.queryByText('Aktiver Raumhafen erforderlich.')).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Bauen' }).disabled,
    ).toBe(false);
  });

  const colonizer = (startLockReason: string | null) => ({
    shipClassId: 1,
    shipClassKey: 'REBEL_COLONIZER_ICARUS',
    shipClassName: 'I-TS Klasse Kolonieschiff',
    hangarCommodityId: 21501,
    displayName: 'I-TS Klasse Kolonieschiff Rumpf',
    buildEnergyCost: 90,
    startEnergyCost: 125,
    buildCosts: [{ commodityId: 2, amount: 30 }],
    defaultModules: [],
    maxBuildable: 4,
    crewRequired: 0,
    amount: 1,
    startLockReason,
  });

  it('shows the server message after a partial hull build', async () => {
    const onBuild = vi.fn(async () => 'Es wurden daher nur 2 Stück gebaut');
    render(
      <PanelHangar
        initialView="build"
        hangar={{
          hasAirfield: true,
          hasFighterShipyard: false,
          inventory: [],
          buildable: [colonizer(null)],
          startable: [],
          landableOrbitShips: [],
        }}
        commodityMap={{ 2: { id: 2, name: 'Duranium', nameShort: 'DUR' } }}
        onBuildAirfieldRump={onBuild}
        onStartHangarShip={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bauen' }));
    expect(await screen.findByText(/nur 2 Stück gebaut/)).toBeTruthy();
    await waitFor(() => expect(onBuild).toHaveBeenCalledWith(1, 1));
  });

  it('locks starting a colony ship and shows the reason', () => {
    const reason = 'Es kann nur ein Schiff mit Kolonisierungsfunktion genutzt werden';
    render(
      <PanelHangar
        initialView="start"
        hangar={{
          hasAirfield: true,
          hasFighterShipyard: false,
          inventory: [],
          buildable: [],
          startable: [colonizer(reason)],
          landableOrbitShips: [],
        }}
        commodityMap={{}}
        onBuildAirfieldRump={vi.fn()}
        onStartHangarShip={vi.fn()}
      />,
    );
    expect(screen.getByText(reason)).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Starten' })
        .disabled,
    ).toBe(true);
  });
  it('lists landed ships apart from new hulls and starts the chosen one', async () => {
    const start = vi.fn();
    const landed = { key: 'k1', name: 'Rot 5', modules: [{ name: 'Matrixsensoren', level: 3 }], crewRequired: 1, startLockReason: null };
    render(
      <PanelHangar
        initialView="start"
        hangar={{
          hasAirfield: true, hasFighterShipyard: false, inventory: [], buildable: [], landableOrbitShips: [],
          startable: [{ ...colonizer(null), amount: 3, landedShips: [landed] }],
        }}
        commodityMap={{}}
        onBuildAirfieldRump={vi.fn()}
        onStartHangarShip={start}
      />,
    );
    expect(screen.getByText(/^Rot 5 \(/)).toBeTruthy();
    expect(screen.getByText('Module: Matrixsensoren 3')).toBeTruthy();
    expect(screen.getByText(/×2$/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Starten' })[0]);
    await waitFor(() => expect(start).toHaveBeenCalledWith(1, undefined, 'k1'));
  });
  it('starts every stored hull at the Landefeld but only fighters and shuttles at a Jägerwerft alone (STU StartAirfieldShip)', () => {
    const shuttle = { ...colonizer(null), shipClassId: 2, shipClassKey: 'EMPIRE_SHUTTLE_LAMBDA', shipClassName: 'T-4a Lambda-Klasse Personenfähre' };
    const freighter = { ...colonizer(null), shipClassId: 3, shipClassKey: 'REBEL_FREIGHTER_HAWK', shipClassName: 'HWK-260 Hawk Frachtfähre' };
    const shipClasses = [
      { id: 2, category: 'FIGHTER', role: 'SHUTTLE' },
      { id: 3, category: 'FREIGHTER', role: 'FREIGHTER' },
    ] as never;
    const panel = (yard: 'airfield' | 'fighterYard', hasAirfield = true) => (
      <PanelHangar
        initialView="start"
        yard={yard}
        shipClasses={shipClasses}
        hangar={{ hasAirfield, hasFighterShipyard: true, inventory: [], buildable: [], startable: [shuttle, freighter], landableOrbitShips: [] }}
        commodityMap={{}}
        onBuildAirfieldRump={vi.fn()}
        onStartHangarShip={vi.fn()}
      />
    );
    const { rerender } = render(panel('airfield'));
    expect(screen.getByText(/T-4a Lambda-Klasse Personenfähre ×1/)).toBeTruthy();
    expect(screen.getByText(/HWK-260 Hawk Frachtfähre ×1/)).toBeTruthy();
    // A spaceport is both, so its yard starts freighters as well.
    rerender(panel('fighterYard'));
    expect(screen.getByText(/HWK-260 Hawk Frachtfähre ×1/)).toBeTruthy();
    rerender(panel('fighterYard', false));
    expect(screen.getByText(/T-4a Lambda-Klasse Personenfähre ×1/)).toBeTruthy();
    expect(screen.queryByText(/HWK-260 Hawk Frachtfähre ×1/)).toBeNull();
  });
});
