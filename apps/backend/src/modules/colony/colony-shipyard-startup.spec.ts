jest.mock('../starmap/entities/space-location.entity', () => ({ SpaceLocation: class SpaceLocation {} }));
import { ColonyShipyardService } from './colony-shipyard.service';

describe('colony retrofit system startup', () => {
  /** Replaces the module in the `scanner` slot with `newModuleType`; the shields stay untouched. */
  async function retrofit(installedModuleType: string, newModuleType: string, runtimeSystems: Record<string, unknown>) {
    const scanner = { id: 1, spacecraftId: 10, slotId: 'scanner', category: 'SPECIAL', moduleType: installedModuleType, level: 1, integrity: 100, cooldown: 0, isActive: true };
    const shields = { ...scanner, id: 2, slotId: 'shields', category: 'SHIELDS', moduleType: 'Schilde' };
    const ship = { id: 10, userId: 1, shipClassId: 4, crewMax: 5, runtimeSystems };
    const job = { id: 20, spacecraftId: 10, userId: 1, status: 'QUEUED', moduleSelections: [
      { slotId: 'scanner', commodityId: 800000336 }, { slotId: 'shields', commodityId: 800000276 },
    ] };
    // Retrofit completion runs inside the locked shipyard transaction (sh-AUD-07a).
    const manager = {
      findOne: jest.fn(async (entity: { name?: string }) => (entity?.name === 'ShipClassDef' ? { id: 4 } : ship)),
      find: jest.fn(async () => [scanner, shields]),
      remove: jest.fn(),
      create: (_entity: unknown, value: unknown) => value,
      save: jest.fn(async (_entity: unknown, value: unknown) => value),
    };
    const service = Object.assign(Object.create(ColonyShipyardService.prototype), {
      normalizeInstalledModuleSelections: () => [{ slotId: 'scanner', commodityId: 800000001 }, { slotId: 'shields', commodityId: 800000276 }],
      resolveModuleCommodityId: (module: typeof scanner) => module.slotId === 'scanner' ? 800000001 : 800000276,
      colonyStatsService: { calculateSummary: () => ({ effectiveStorageMax: 100 }) },
      colonyStorageService: { upperStorage: jest.fn(async () => 1) },
      spacecraftStatsService: { applyStats: jest.fn(), warpdriveFactor: async () => 1 },
      calculateCrewRequired: () => 1,
      gameData: {
        getFabricationItemByOutputCommodity: () => ({ moduleType: newModuleType, shipyardType: 'SPECIAL', moduleLevel: 2 }),
        getAllModules: () => [
          { name: 'Matrixsensoren', specialAbility: 'MATRIX_SENSOR' },
          { name: 'Subraumfeldsensoren', specialAbility: null },
        ],
      },
    });
    await service.applyShipRetrofit(manager, {}, job);
    return { ship, job, manager };
  }

  it('starts replacement scanners OFF and preserves the running state of untouched systems', async () => {
    const { ship, job, manager } = await retrofit('Subraumfeldsensoren', 'Subraumfeldsensoren', {
      SUBSPACE_SCANNER: { active: true, integrity: 20, cooldown: 3 },
      SHIELDS: { active: true, integrity: 90, cooldown: 0 },
    });
    expect(ship.runtimeSystems.SUBSPACE_SCANNER).toEqual({ active: false, integrity: 100, cooldown: 0 });
    expect(ship.runtimeSystems.SHIELDS).toMatchObject({ active: true, integrity: 90 });
    expect(manager.save).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ isActive: true, integrity: 100, level: 2 }));
    expect(job.status).toBe('COMPLETED');
    expect(manager.save).toHaveBeenCalledWith(expect.anything(), ship);
  });

  it('builds in the matrix scanner from the DB module ability (STU stu_modules_specials)', async () => {
    const { ship } = await retrofit('Subraumfeldsensoren', 'Matrixsensoren', {
      SUBSPACE_SCANNER: { active: true, integrity: 20, cooldown: 3 },
    });
    expect(ship.runtimeSystems).toMatchObject({ MATRIX_SCANNER: { active: false, cooldown: 0, integrity: 100 } });
    expect(ship.runtimeSystems).not.toHaveProperty('SUBSPACE_SCANNER');
  });

  it('removes the matrix scanner with its module', async () => {
    const { ship } = await retrofit('Matrixsensoren', 'Subraumfeldsensoren', {
      MATRIX_SCANNER: { active: false, integrity: 30, cooldown: 0 },
    });
    expect(ship.runtimeSystems).not.toHaveProperty('MATRIX_SCANNER');
    expect(ship.runtimeSystems).toHaveProperty('SUBSPACE_SCANNER');
  });
});
