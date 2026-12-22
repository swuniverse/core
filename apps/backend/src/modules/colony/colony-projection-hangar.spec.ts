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
});
