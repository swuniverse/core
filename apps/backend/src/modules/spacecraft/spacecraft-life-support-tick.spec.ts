import { SpacecraftService } from './spacecraft.service';
import { SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';

/** Any collaborator not named here answers every call with an empty object. */
const loose = (): unknown => new Proxy({}, { get: (_, key) => (key === 'then' ? undefined : async () => ({})) });

function tickService(evacuate: jest.Mock) {
  const named: Record<string, unknown> = {
    moduleRepo: { find: async () => [], save: async () => undefined },
    spacecraftRuntimeStateService: new SpacecraftRuntimeStateService(),
    escapePodService: { evacuateLifeSupportFailure: evacuate },
    spacecraftResourceFlowService: { recharge: () => ({ deactivatedSystems: [] }) },
  };
  const target = Object.create(SpacecraftService.prototype);
  return new Proxy(target, {
    get: (obj, key) => (key in obj ? obj[key] : key in named ? named[key as string] : loose()),
  }) as SpacecraftService;
}

const ship = (lifeSupport: { active: boolean; integrity: number }) =>
  ({ id: 1, userId: 2, name: 'Mose', kind: 'SHIP', crew: 3, crewRequired: 3, energy: 10, runtimeSystems: { LIFE_SUPPORT: { cooldown: 0, ...lifeSupport } } }) as never;

describe('ship tick life support (STU LifeSupportCheckHandler)', () => {
  it('keeps the crew aboard when life support is switched off but intact', async () => {
    const evacuate = jest.fn(async () => 0);
    await tickService(evacuate).processTick(ship({ active: false, integrity: 100 }));
    expect(evacuate).not.toHaveBeenCalled();
  });

  it('evacuates the crew when life support is destroyed', async () => {
    const evacuate = jest.fn(async () => 0);
    await tickService(evacuate).processTick(ship({ active: true, integrity: 0 }));
    expect(evacuate).toHaveBeenCalledTimes(1);
  });
});
