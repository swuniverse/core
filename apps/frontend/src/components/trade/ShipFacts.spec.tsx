import { render, screen, within } from '@testing-library/react';
import type { TradeDealBuildplanDto } from '@swuniverse/shared';
import { ShipFacts } from './ShipFacts';

const plan: TradeDealBuildplanDto = {
  id: 1, name: 'Standard Defender', shipClassId: 2, shipClassKey: 'REBEL_CORVETTE_DEFENDER', shipClassName: 'Defender',
  crew: 2, crewMax: 8, cargo: 1200, flightCost: 3, warpdrive: 80, eps: 182,
  hull: 387, shield: 340, weaponDamage: 75, sensorRange: 4, torpedo: { level: 3, damage: 210 }, evadeChance: 10, modules: [],
};

describe('ShipFacts', () => {
  it('shows the fighting values and the capacities', () => {
    render(<ShipFacts plan={plan} />);

    const facts = screen.getByLabelText('Schiffswerte');
    for (const line of [
      'Hüllenstärke: 387', 'Schildstärke: 340', 'Waffenschaden: 75', 'Torpedolevel: 3 (Schaden 210)', 'Sensorreichweite: 4', 'Ausweichchance: 10 %',
      'Crew: min. 2 / max. 8', 'Frachtkapazität: 1.200', 'Flugkosten: 3 Energie/Feld', 'Hyperantrieb-Kapazität: 80', 'Energiekapazität: 182',
    ]) {
      expect(within(facts).getByText(line)).toBeTruthy();
    }
  });

  it('puts the fighting values and the capacities in two columns that become one on a narrow screen', () => {
    render(<ShipFacts plan={plan} />);

    const facts = screen.getByLabelText('Schiffswerte');
    expect(facts.className).toContain('sm:grid-cols-2');
    expect(facts.className).not.toMatch(/(^|\s)grid-cols-2/);
    expect(facts.children).toHaveLength(2);
    expect(facts.children[0].textContent).toContain('Hüllenstärke');
    expect(facts.children[1].textContent).toContain('Crew');
  });
});
