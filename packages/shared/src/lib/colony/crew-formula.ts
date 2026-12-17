/**
 * Crew-Formel der Kolonie (STU), geteilt von Backend und Crew-Rechner.
 */

/** STU `getLifeStandardPercentage`; Bevölkerung = Arbeiter + Arbeitslose. */
export function lifeStandardPercent(population: number, absolute: number): number {
  if (absolute <= 0) return 0;
  if (absolute >= population) return 100;
  return Math.floor((absolute * 100) / population);
}

/** Negativeffekt: ceil(Bevölkerung / 70) plus Elend. */
export function crewNegativeEffect(population: number, misery = 0): number {
  return Math.ceil(Math.max(0, population) / 70) + Math.max(0, misery);
}

export interface GeneratedCrewInput {
  primaryEffect: number;
  secondaryEffect: number;
  negativeEffect: number;
  workers: number;
  lifeStandardPercent: number;
}

/** STU-Wiki: floor(10 + effPositiv / 5 × LS% / 100), effPositiv gedeckelt durch die Arbeiter. */
export function generatedCrew(input: GeneratedCrewInput): number {
  const effectivePositive = Math.min(
    Math.max(input.primaryEffect - 4 * Math.max(0, input.negativeEffect - input.secondaryEffect), 0),
    input.workers,
  );
  return Math.floor(10 + (effectivePositive / 5) * (input.lifeStandardPercent / 100));
}
