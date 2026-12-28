import { FIRST_STEP_KEYS } from '@swuniverse/shared';
import { buildFirstSteps, type FirstStepsState } from './first-steps';

const fresh: FirstStepsState = {
  startResearchTechId: 800900269,
  colonyId: 5,
  completedTechIds: [800900269],
  hasBuilding: false,
  hasFlown: false,
  hasShipyard: false,
  hasOwnShip: false,
};
const steps = (state: Partial<FirstStepsState> = {}) =>
  buildFirstSteps({ ...fresh, ...state }, (id) => `Tech ${id}`);
const byKey = (state: Partial<FirstStepsState>, key: string) =>
  steps(state).find((step) => step.key === key);

describe('buildFirstSteps', () => {
  it('lists every step as open for a new player', () => {
    expect(steps().map((step) => step.key)).toEqual([...FIRST_STEP_KEYS]);
    expect(steps().every((step) => !step.completed)).toBe(true);
  });

  it('sends each faction to its own research', () => {
    expect(byKey({}, 'FOOD')).toMatchObject({ href: '/research?focus=800900312', name: 'Tech 800900312' });
    expect(byKey({ startResearchTechId: 800900028 }, 'FOOD')).toMatchObject({
      href: '/research?focus=800900071',
    });
  });

  it('checks off steps by game state, in any order', () => {
    const done = steps({ hasOwnShip: true, completedTechIds: [800900357] })
      .filter((step) => step.completed)
      .map((step) => step.key);
    expect(done).toEqual(['CHEMISTRY', 'OWN_SHIP']);
  });

  it('leads to the shipyard research first and to the colony once it is done', () => {
    expect(byKey({}, 'SHIPYARD')?.href).toBe('/research?focus=800900384');
    expect(byKey({ completedTechIds: [800900384] }, 'SHIPYARD')?.href).toBe('/colonies?selected=5');
  });
});
