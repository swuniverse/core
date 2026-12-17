import { describe, expect, it } from 'vitest';

import { crewNegativeEffect, generatedCrew, lifeStandardPercent } from './crew-formula.js';

describe('crew formula', () => {
  it.each([
    // Bevölkerung, Grundversorgung, Prozent (STU getLifeStandardPercentage)
    [100, 0, 0],
    [100, -20, 0],
    [100, 50, 50],
    [100, 100, 100],
    [100, 150, 100],
    [0, 5, 100],
    [248, 84, 33],
  ])('Lebensstandard: %i Einwohner, %i Grundversorgung → %i %%', (population, absolute, percent) => {
    expect(lifeStandardPercent(population, absolute)).toBe(percent);
  });

  it.each([
    // Bevölkerung, Elend, Negativeffekt
    [0, 0, 0],
    [1, 0, 1],
    [70, 0, 1],
    [71, 0, 2],
    [-10, 0, 0],
    [71, 3, 5],
    [71, -3, 2],
  ])('Negativeffekt: %i Einwohner, Elend %i → %i', (population, misery, negative) => {
    expect(crewNegativeEffect(population, misery)).toBe(negative);
  });

  it.each([
    // STU-Wiki-Beispiele
    [{ primaryEffect: 40, secondaryEffect: 1, negativeEffect: 9, workers: 100, lifeStandardPercent: 13 }, 10],
    [{ primaryEffect: 100, secondaryEffect: 20, negativeEffect: 5, workers: 50, lifeStandardPercent: 100 }, 20],
    // Positiveffekt durch Arbeiter gedeckelt
    [{ primaryEffect: 100, secondaryEffect: 20, negativeEffect: 5, workers: 25, lifeStandardPercent: 100 }, 15],
    // Kein Lebensstandard → Grundwert 10
    [{ primaryEffect: 100, secondaryEffect: 20, negativeEffect: 5, workers: 50, lifeStandardPercent: 0 }, 10],
  ])('Crew %j → %i', (input, crew) => {
    expect(generatedCrew(input)).toBe(crew);
  });
});
