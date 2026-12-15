jest.mock('./entities/spacecraft-torpedo-storage.entity', () => ({
  SpacecraftTorpedoStorage: class SpacecraftTorpedoStorage {},
}));
jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftStatus: { DESTROYED: 'DESTROYED' },
}));
jest.mock('./entities/ship-class-def.entity', () => ({
  ShipClassDef: class ShipClassDef {},
}));
jest.mock('../colony/entities/colony.entity', () => ({
  Colony: class Colony {},
}));

import { SpacecraftTorpedoService } from './spacecraft-torpedo.service';

function createService() {
  const torpedoRepo = {
    find: jest.fn(),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => value),
  };
  const shipClassRepo = { findOneBy: jest.fn() };
  const spacecraftModuleRepo = { find: jest.fn<Promise<any[]>, any[]>(async () => []) };
  const torpedoType = {
    id: 800200001,
    commodityId: 800000382,
    name: 'Micro',
    baseDamage: 90,
    compatibleShipCategories: ['CORVETTE'],
  };
  const gameData = {
    getTorpedoType: jest.fn((id: number) =>
      id === 800200001 ? torpedoType : undefined,
    ),
    getAllTorpedoTypes: jest.fn(() => [torpedoType]),
    getAllModules: jest.fn(() => [
      {
        name: 'Torpedotransportmodul',
        category: 'SPECIAL',
        public: {},
        secret: { torpedoStorageBonus: 20 },
      },
    ]),
  };
  const colonyStorageService = {
    lowerStorage: jest.fn(async () => 1),
    upperStorage: jest.fn(async () => 1),
  };
  const service = new SpacecraftTorpedoService(
    torpedoRepo as any,
    shipClassRepo as any,
    gameData as any,
    colonyStorageService as any,
    spacecraftModuleRepo as any,
  );
  return {
    service,
    torpedoRepo,
    shipClassRepo,
    spacecraftModuleRepo,
    colonyStorageService,
  };
}

describe('SpacecraftTorpedoService', () => {
  const colony = { id: 1, storageMax: 100 } as any;
  const ship = { id: 7, shipClassId: 1 } as any;

  it('adds the installed torpedo transport module bonus', async () => {
    const { service, shipClassRepo, spacecraftModuleRepo } = createService();
    shipClassRepo.findOneBy.mockResolvedValue({ torpedoStorageBase: 4 });
    spacecraftModuleRepo.find.mockResolvedValue([
      {
        moduleType: 'Torpedotransportmodul',
        level: 3,
        integrity: 100,
        isActive: true,
      },
    ]);

    await expect(service.getCapacity(ship)).resolves.toBe(24);
  });

  it('loads torpedoes from colony storage into empty ship storage', async () => {
    const { service, torpedoRepo, shipClassRepo, colonyStorageService } =
      createService();
    shipClassRepo.findOneBy.mockResolvedValue({
      category: 'CORVETTE',
      torpedoStorageBase: 4,
    });
    torpedoRepo.find.mockResolvedValue([]);

    const storage = await service.loadFromColony(colony, ship, 800200001, 2);

    expect(colonyStorageService.lowerStorage).toHaveBeenCalledWith(
      colony,
      800000382,
      2,
    );
    expect(torpedoRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        spacecraftId: 7,
        torpedoTypeId: 800200001,
        commodityId: 800000382,
      }),
    );
    expect(storage.amount).toBe(2);
  });

  it('rejects over-capacity loads across loaded types', async () => {
    const { service, torpedoRepo, shipClassRepo } = createService();
    shipClassRepo.findOneBy.mockResolvedValue({
      category: 'CORVETTE',
      torpedoStorageBase: 4,
    });
    torpedoRepo.find.mockResolvedValue([
      {
        spacecraftId: 7,
        torpedoTypeId: 800200002,
        commodityId: 800000383,
        amount: 4,
        isActive: true,
      },
    ]);
    await expect(service.loadFromColony(colony, ship, 800200001, 1)).rejects.toThrow(
      'Nicht genügend Torpedokapazität',
    );
  });

  it('unloads torpedoes to colony and consumes for attacks', async () => {
    const { service, torpedoRepo, shipClassRepo, colonyStorageService } =
      createService();
    shipClassRepo.findOneBy.mockResolvedValue({
      category: 'CORVETTE',
      torpedoStorageBase: 4,
    });
    const storage = {
      spacecraftId: 7,
      torpedoTypeId: 800200001,
      commodityId: 800000382,
      amount: 3,
      isActive: true,
    };
    torpedoRepo.find.mockResolvedValue([storage]);

    await service.unloadToColony(colony, ship, 800200001, 2, 100);
    expect(colonyStorageService.upperStorage).toHaveBeenCalledWith(
      colony,
      800000382,
      2,
      100,
    );
    expect(storage.amount).toBe(1);

    const torpedo = await service.consumeForAttack(ship, 1);
    expect(torpedo).toMatchObject({ id: 800200001, commodityId: 800000382 });
    expect(storage.amount).toBe(0);
  });
});
