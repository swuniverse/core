import { fireEvent, render, screen } from '@testing-library/react';
import type { ColonyDetailV2 } from '../types';
import { CrewSocialSection } from './CrewSocialSection';

const effect = (name: string, value: number) => ({ commodityId: 1, name, value });

const social: NonNullable<ColonyDetailV2['social']> = {
  local: {
    primaryEffect: effect('Ordnung', 100),
    secondaryEffect: effect('Moral', 20),
    negativeEffect: 5,
    populationEffect: 5,
    misery: 0,
    miseryBreakdown: { workers: 0, fromWorkers: 0, fromUpgrades: 0, fromHousing: 0, total: 0 },
    miseryActive: false,
    lifeStandard: { commodityId: 2, name: 'Grundversorgung', value: 300, absolute: 300, percent: 100 },
    accountLifeStandard: { absolute: 300, population: 300, workers: 50, percent: 100 },
    generatedCrew: 20,
    workers: 50,
    population: 300,
  },
  global: { globalCrewLimit: 20, crewOnShips: 0, availableCrewOnColony: 0, inTraining: 0, trainableRemaining: 20 },
  calculatorDefaults: {
    primaryEffect: 100,
    secondaryEffect: 20,
    negativeEffect: 5,
    misery: 0,
    workers: 50,
    lifeStandardAbsolute: 300,
    accountPopulation: 300,
    population: 300,
    generatedCrew: 20,
  },
};

const calculated = () => screen.getByText('Errechnete Crew:').querySelector('span')?.textContent;

describe('CrewSocialSection', () => {
  it('starts the calculator at the crew the backend generated', () => {
    render(<CrewSocialSection social={social} />);
    expect(calculated()).toBe('20');
  });

  it('treats negative life standard like the backend (0 %, base crew 10)', () => {
    render(<CrewSocialSection social={social} />);
    const input = screen.getByText('Grundversorgung (Account, absolut)').parentElement?.querySelector('input');
    if (!input) throw new Error('Eingabefeld fehlt');
    fireEvent.change(input, { target: { value: '-50' } });
    expect(calculated()).toBe('10');
  });
});
