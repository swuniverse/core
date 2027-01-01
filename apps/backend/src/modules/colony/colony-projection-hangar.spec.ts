import { ColonyProjectionService } from './colony-projection.service';

describe('colony hangar projection (STU StartAirfieldShip)', () => {
  const defs = [
    { shipClassKey: 'OWN', hangarCommodityId: 1 },
    { shipClassKey: 'BOUGHT', hangarCommodityId: 2 },
    { shipClassKey: 'FOREIGN_EMPTY', hangarCommodityId: 3 },
  ];
  const stock: Record<number, number> = { 1: 0, 2: 1, 3: 0 };
  const service = Object.assign(Object.create(ColonyProjectionService.prototype), {
    gameData: { getAllHangarShipDefs: () => defs },
    shipClassRepo: { findOne: async ({ where }: { where: { key: string } }) => ({ id: where.key.length, key: where.key, isNpc: false }) },
    unlockResolver: { isShipClassUnlocked: async (_: number, id: number) => id === 'OWN'.length },
    storageRepo: { findOne: async ({ where }: { where: { commodityId: number } }) => ({ amount: stock[where.commodityId] }) },
  });

  it('offers a stored hull without the research for starting only, and leaves out locked hulls without stock', async () => {
    const ships = await service['getStartableHangarShips'](7, { id: 9 });
    expect(ships.map((s: { shipClass: { key: string }; unlocked: boolean; amount: number }) => [s.shipClass.key, s.unlocked, s.amount])).toEqual([
      ['OWN', true, 0],
      ['BOUGHT', false, 1],
    ]);
  });

  it('offers landed ships and new hulls for a refit, but none in the yard, mass-produced or with a fixed fit', () => {
    const landed = (key: string, refitting?: boolean) => ({ key, name: key, fit: [], crewRequired: 1, buildPlanId: null, torpedoes: [], refitting });
    const list = (kind: { massProduced?: boolean; designed?: boolean }, compatible = true) => {
      const projection = Object.assign(Object.create(ColonyProjectionService.prototype), {
        gameData: {
          isMassProduced: () => !!kind.massProduced,
          buildsLikeFighterInYard: () => !!kind.designed,
          getHangarShipDef: () => ({ defaultModuleCommodityIds: [] }),
          getShipClassSlotRuleForShipClass: () => ({ slots: [] }),
        },
        assertShipyardCompatibility: () => { if (!compatible) throw new Error('no yard'); },
      });
      return projection['refittableHangarShips']({ id: 1, name: 'X-Wing', crewMin: 1 }, 4, [landed('a'), landed('b', true)], [])
        .map(({ key, amount }: { key: string | null; amount: number }) => [key, amount]);
    };
    expect(list({ designed: true })).toEqual([['a', 1], [null, 2]]);
    expect(list({ designed: true }, false)).toEqual([]);
    expect(list({ designed: true, massProduced: true })).toEqual([]);
    expect(list({})).toEqual([]);
  });
});
