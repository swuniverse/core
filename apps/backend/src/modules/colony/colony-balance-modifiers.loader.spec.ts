import { NO_BALANCE_MODIFIERS, NO_LIFE_STANDARD } from './colony-balance';
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';

const LIFE_STANDARD = 800000211;

/** Kolonie mit einem Gebäude, das `buildingId` Grundversorgung liefert, und `population` Arbeitslosen. */
const colony = (id: number, userId: number, buildingId: number, population: number) => ({
  id,
  userId,
  isAbandoned: false,
  colonyClassId: 1,
  fields: [{ id, fieldIndex: 1, buildingId, isActive: true, isBuilding: false, bonusMarker: null }],
  changeable: { workers: 0, workless: population, maxPopulation: population },
});

const gameData = {
  getSocialEffects: () => ({ lifeStandardCommodityId: LIFE_STANDARD }),
  getBuilding: (id: number) => ({
    id,
    production: [{ commodityId: LIFE_STANDARD, amount: id }],
    bonuses: { storage: 0, energy: 0 },
    epsProc: 0,
    bevUse: 0,
    bevPro: 0,
    functions: [],
  }),
  getBuildingFunctions: () => [],
  getColonyClass: () => ({ baseProduction: [], bevGrowthRate: 100 }),
  getCommodity: () => ({ isSaveable: false }),
  getSurfaceCatalog: () => ({ normalize: (id: number) => id }),
  getCategoriesForTerrainTile: () => [],
};

function setup(colonies: Array<ReturnType<typeof colony>> = []) {
  const query = jest.fn(async (_sql: string, [ids]: [number[]]) =>
    ids.map((id) => ({ id, createdAt: new Date('2020-01-01T00:00:00Z'), boosts: id })),
  );
  const find = jest.fn(async () => colonies);
  const manager = { query, getRepository: () => ({ find }) };
  const loader = new ColonyBalanceModifiersLoader({ manager } as never, gameData as never);
  return { loader, query, find };
}

describe('ColonyBalanceModifiersLoader', () => {
  it('lädt für boostsForUser nur Boosts, keine Kolonien', async () => {
    const { loader, find } = setup([colony(1, 7, 50, 100)]);

    const modifiers = await loader.boostsForUser(7);

    expect(modifiers.bugHunterBoosts).toBe(7);
    expect(modifiers.lifeStandard).toBe(NO_LIFE_STANDARD);
    expect(find).not.toHaveBeenCalled();
  });

  it('poolt den Lebensstandard je Account aus einer einzigen Kolonie-Abfrage', async () => {
    const { loader, find } = setup([colony(1, 7, 50, 100), colony(2, 8, 30, 60), colony(3, 7, 25, 100)]);

    const modifiers = await loader.forUsers([7, 8]);

    expect(find).toHaveBeenCalledTimes(1);
    // Account 7: 75 / 200 → 37 %; Account 8: 30 / 60 → 50 %.
    expect(modifiers.get(7)?.lifeStandard).toEqual({ absolute: 75, population: 200, workers: 0, percent: 37 });
    expect(modifiers.get(8)?.lifeStandard).toEqual({ absolute: 30, population: 60, workers: 0, percent: 50 });
  });

  it('gibt Accounts ohne Kolonie keinen Lebensstandard', async () => {
    const { loader } = setup([]);

    expect((await loader.forUser(9)).lifeStandard).toBe(NO_LIFE_STANDARD);
  });

  it('fragt ohne Nutzer nichts ab', async () => {
    const { loader, query, find } = setup();

    expect(await loader.forUser(null)).toBe(NO_BALANCE_MODIFIERS);
    expect(await loader.boostsForUser(undefined)).toBe(NO_BALANCE_MODIFIERS);
    expect(await loader.forUsers([])).toEqual(new Map());
    expect(query).not.toHaveBeenCalled();
    expect(find).not.toHaveBeenCalled();
  });
});
