jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('../colony/entities/colony.entity', () => ({ Colony: class Colony {} }));
jest.mock('../spacecraft/entities/spacecraft.entity', () => ({ Spacecraft: class Spacecraft {} }));
jest.mock('../research/entities/research.entity', () => ({
  Research: class Research {},
  ResearchStatus: { COMPLETED: 'COMPLETED' },
}));
jest.mock('../trade/entities/trade-post.entity', () => ({ TradePost: class TradePost {} }));
jest.mock('../trade/entities/trade-post-database-entry.entity', () => ({
  TradePostDatabaseEntry: class TradePostDatabaseEntry {},
}));
jest.mock('../starmap/entities/space-location.entity', () => ({ SpaceLocation: class SpaceLocation {} }));

import { DatabaseService } from './database.service';

const TRADE_POST_ENTRY_REPO_INDEX = 35;

function createService() {
  const query = {
    leftJoinAndMapOne: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
  };
  const tradePostRepo = { createQueryBuilder: jest.fn().mockReturnValue(query) };
  const entryRepo = { find: jest.fn() };
  const args: unknown[] = Array.from({ length: TRADE_POST_ENTRY_REPO_INDEX + 1 }, () => ({}));
  args[23] = tradePostRepo;
  args[TRADE_POST_ENTRY_REPO_INDEX] = entryRepo;
  const service = new (DatabaseService as unknown as new (...params: unknown[]) => DatabaseService)(...args);
  return { service, query, entryRepo };
}

const galaxyPost = (id: number, name: string, layerId: number, cx: number, cy: number) => ({
  id, name, description: 'geheim', networkId: 1, ownerId: 9,
  location: { galaxyField: { layerId, cx, cy, layer: { name: `Ebene-${layerId}` }, starSystem: null } },
});

describe('DatabaseService trade posts (tmw-AUD-13)', () => {
  it('reveals only discovered posts and redacts the rest as ???', async () => {
    const { service, query, entryRepo } = createService();
    query.getMany.mockResolvedValue([
      galaxyPost(1, 'Zeta', 3, 2, 5),
      galaxyPost(2, 'Geheimposten', 3, 7, 7),
      {
        id: 3, name: 'Hoth-Posten', description: '', networkId: 2, ownerId: 9,
        location: { systemField: { starSystem: { name: 'Hoth', layerId: 3, cx: 8, cy: 9, layer: { name: 'Ebene-3' } } } },
      },
    ]);
    const discoveredAt = new Date('2026-11-20T10:00:00Z');
    entryRepo.find.mockResolvedValue([
      { tradePostId: 1, discoveredAt },
      { tradePostId: 3, discoveredAt },
    ]);

    const result = await service.getTradePosts(42, [3]);

    expect(entryRepo.find).toHaveBeenCalledWith({ where: { userId: 42 } });
    expect(result).toEqual({
      discovered: 2,
      total: 3,
      entries: [
        { id: 3, discovered: true, name: 'Hoth-Posten', location: { layerId: 3, layerName: 'Ebene-3', x: 8, y: 9, systemName: 'Hoth' }, discoveredAt: discoveredAt.toISOString() },
        { id: 1, discovered: true, name: 'Zeta', location: { layerId: 3, layerName: 'Ebene-3', x: 2, y: 5, systemName: null }, discoveredAt: discoveredAt.toISOString() },
        { id: 2, discovered: false, name: null, location: null, discoveredAt: null },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/Geheimposten|geheim/);
  });

  it('lists only posts on the requested layers', async () => {
    const { service, query, entryRepo } = createService();
    query.getMany.mockResolvedValue([galaxyPost(1, 'Kern', 3, 1, 1), galaxyPost(2, 'Rand', 4, 1, 1), { ...galaxyPost(5, 'Ohne Ort', 3, 0, 0), location: null }]);
    entryRepo.find.mockResolvedValue([{ tradePostId: 2, discoveredAt: new Date() }]);

    const result = await service.getTradePosts(42, [4]);

    expect(result.entries.map((entry) => entry.id)).toEqual([2]);
    expect(result).toMatchObject({ discovered: 1, total: 1 });
  });
});
