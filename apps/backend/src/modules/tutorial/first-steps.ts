import type { FirstStepDto } from '@swuniverse/shared';

/** Early milestones per faction, by catalog ID. */
const REBEL = {
  food: 800900312,
  energy: 800900323,
  chemistry: 800900357,
  shipyardResearch: 800900384,
};
const EMPIRE: typeof REBEL = {
  food: 800900071,
  energy: 800900082,
  chemistry: 800900116,
  shipyardResearch: 800900143,
};
const EMPIRE_START_TECH_ID = 800900028;

export const firstStepTechs = (startResearchTechId: number | null | undefined) =>
  startResearchTechId === EMPIRE_START_TECH_ID ? EMPIRE : REBEL;

export interface FirstStepsState {
  startResearchTechId: number | null;
  colonyId: number | null;
  completedTechIds: readonly number[];
  hasBuilding: boolean;
  hasFlown: boolean;
  hasShipyard: boolean;
  hasOwnShip: boolean;
}

/** The starter path in playing order; every step is read from the game state. */
export function buildFirstSteps(
  state: FirstStepsState,
  techName: (techId: number) => string | undefined,
): FirstStepDto[] {
  const techs = firstStepTechs(state.startResearchTechId);
  const researched = (techId: number) => state.completedTechIds.includes(techId);
  const colony = state.colonyId == null ? '/colonies' : `/colonies?selected=${state.colonyId}`;
  const research = (key: FirstStepDto['key'], techId: number): FirstStepDto => ({
    key,
    completed: researched(techId),
    href: `/research?focus=${techId}`,
    name: techName(techId),
  });
  return [
    { key: 'BUILD', completed: state.hasBuilding, href: colony },
    research('FOOD', techs.food),
    research('ENERGY', techs.energy),
    { key: 'FLY', completed: state.hasFlown, href: '/spacecraft' },
    research('CHEMISTRY', techs.chemistry),
    {
      key: 'SHIPYARD',
      completed: state.hasShipyard,
      href: researched(techs.shipyardResearch)
        ? colony
        : `/research?focus=${techs.shipyardResearch}`,
      name: techName(techs.shipyardResearch),
    },
    { key: 'OWN_SHIP', completed: state.hasOwnShip, href: colony },
  ];
}
