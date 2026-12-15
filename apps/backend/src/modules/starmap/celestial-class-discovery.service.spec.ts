jest.mock('../prestige/prestige.service', () => ({
  PrestigeService: class PrestigeService {},
}));
jest.mock('./entities/celestial-class-discovery.entity', () => ({
  CelestialClassDiscovery: class CelestialClassDiscovery {},
}));

import { CelestialClassDiscoveryService } from './celestial-class-discovery.service';
import { STU_PRESTIGE } from '../prestige/prestige.constants';
import { loadRealGameData } from '../game-data/testing/real-game-data';

const gameData = loadRealGameData();

describe('CelestialClassDiscoveryService', () => {
  it('does not award prestige when the unique class discovery already exists', async () => {
    const query = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ raw: [] }),
    };
    const manager = {
      createQueryBuilder: jest.fn().mockReturnValue(query),
      findOneBy: jest.fn().mockResolvedValue({ id: 7, isNpc: false }),
    };
    const prestigeService = { change: jest.fn().mockResolvedValue(undefined) };
    const service = new CelestialClassDiscoveryService(
      { transaction: (work: (entityManager: unknown) => unknown) => work(manager) } as never,
      {} as never,
      prestigeService as never,
      gameData,
    );

    await expect(
      service.discover({
        userId: 1,
        object: { id: 3, classId: 800800001, name: null, objectType: 1 },
        spacecraftId: 7,
      }),
    ).resolves.toEqual({
      discovered: false,
      prestigeAwarded: 0,
      name: 'Erdähnlich',
    });
    expect(prestigeService.change).not.toHaveBeenCalled();
  });

  it('awards logged prestige once for a newly scanned class', async () => {
    const query = {
      insert: jest.fn().mockReturnThis(),
      into: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      orIgnore: jest.fn().mockReturnThis(),
      returning: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ raw: [{ id: 1 }] }),
    };
    const manager: { createQueryBuilder: jest.Mock; findOneBy: jest.Mock } = {
      createQueryBuilder: jest.fn().mockReturnValue(query),
      findOneBy: jest.fn().mockResolvedValue({ id: 1, isNpc: false }),
    };
    const prestigeService = { change: jest.fn().mockResolvedValue(undefined) };
    const service = new CelestialClassDiscoveryService(
      { transaction: (work: (entityManager: unknown) => unknown) => work(manager) } as never,
      {} as never,
      prestigeService as never,
      gameData,
    );

    const result = await service.discover({
      userId: 1,
      object: { id: 3, classId: 800800001, name: null, objectType: 1 },
      spacecraftId: 7,
    });

    expect(result).toEqual({
      discovered: true,
      prestigeAwarded: STU_PRESTIGE.DISCOVER_PLANET_CLASS,
      name: 'Erdähnlich',
    });
    expect(prestigeService.change).toHaveBeenCalledWith(
      1,
      STU_PRESTIGE.DISCOVER_PLANET_CLASS,
      '5 Ansehen erhalten für die Entdeckung des Planetentyps „Erdähnlich“',
      manager,
    );
  });
});
