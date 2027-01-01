import { assertNoLandedShipTaken, type LandedShip, newHulls, pickLandedShip, takeSurplusShips } from './landed-ship';

const ship = (key: string): LandedShip => ({ key, name: `Schiff ${key}`, fit: [], crewRequired: 1, buildPlanId: null, torpedoes: [] });

describe('landed ships among the hulls of a storage', () => {
  it('takes the chosen ship, else a new hull, else the first landed ship', () => {
    const row = { amount: 3, landedShips: [ship('a'), ship('b')] };
    expect(newHulls(row)).toBe(1);
    expect(pickLandedShip(row, 'b')?.key).toBe('b');
    expect(pickLandedShip(row)).toBeNull();
    expect(pickLandedShip({ ...row, amount: 2 })?.key).toBe('a');
    expect(pickLandedShip({ amount: 1 })).toBeNull();
    expect(() => pickLandedShip(row, 'weg')).toThrow('steht nicht mehr im Hangar');
  });

  it('keeps a ship in the hangar while a shipyard refits it', () => {
    const refitting = { ...ship('a'), refitting: true };
    expect(() => pickLandedShip({ amount: 1, landedShips: [refitting] })).toThrow('Schiff a wird gerade umgerüstet');
    expect(() => pickLandedShip({ amount: 2, landedShips: [refitting, ship('b')] }, 'a')).toThrow('umgerüstet');
    expect(pickLandedShip({ amount: 2, landedShips: [refitting, ship('b')] })?.key).toBe('b');
    expect(() => takeSurplusShips({ amount: 0, landedShips: [refitting] })).toThrow('umgerüstet');
  });

  it('lets new hulls leave first', () => {
    const row = { amount: 2, landedShips: [ship('a'), ship('b')] };
    expect(takeSurplusShips(row)).toEqual([]);
    expect(() => assertNoLandedShipTaken(row)).not.toThrow();
    row.amount = 1;
    expect(() => assertNoLandedShipTaken(row)).toThrow('Schiff b ist ein gelandetes Schiff');
    expect(takeSurplusShips(row).map(({ key }) => key)).toEqual(['b']);
    expect(row.landedShips.map(({ key }) => key)).toEqual(['a']);
  });
});
