import { SpacecraftService } from './spacecraft.service';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';

describe('SpacecraftService.listColonyHangars', () => {
  it('lists stored hulls of every own colony with ship class and sector', async () => {
    const storageFind = jest.fn(async () => [
      {
        commodityId: 800000290,
        amount: 3,
        colony: { id: 9, name: 'Echo Basis', posX: 0, posY: 0, starSystem: { name: 'Hoth' }, systemField: { sx: 2, sy: 3 } },
      },
      {
        commodityId: 21202,
        amount: 1,
        colony: { id: 4, name: 'Alpha', posX: 5, posY: 6, starSystem: null, systemField: null },
      },
    ]);
    const classFind = jest.fn(async () => [{ id: 70, key: 'X_WING' }]);
    const service = Object.assign(Object.create(SpacecraftService.prototype), {
      gameData: {
        getAllHangarShipDefs: () => [
          { shipClassKey: 'X_WING', hangarCommodityId: 800000290, displayName: 'X-Wing' },
          { shipClassKey: 'Y_WING', hangarCommodityId: 21202, displayName: 'Y-Wing' },
        ],
      },
      dataSource: {
        getRepository: (entity: unknown) =>
          entity === ColonyStorage ? { find: storageFind } : entity === ShipClassDef ? { find: classFind } : undefined,
      },
    }) as SpacecraftService;

    await expect(service.listColonyHangars(7)).resolves.toEqual([
      { colonyId: 4, colonyName: 'Alpha', sector: '5|6', shipClassId: null, shipClassKey: 'Y_WING', displayName: 'Y-Wing', amount: 1 },
      { colonyId: 9, colonyName: 'Echo Basis', sector: '2|3 (Hoth-System)', shipClassId: 70, shipClassKey: 'X_WING', displayName: 'X-Wing', amount: 3 },
    ]);
    expect(storageFind).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ colony: { userId: 7, isAbandoned: false } }),
      }),
    );
  });
});
