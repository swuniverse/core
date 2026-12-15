import { CommodityOverviewService } from './commodity-overview.service';
import type { CommodityLocationSource } from './commodity-location-source';
import { catalogIds } from '../game-data/testing/real-game-data';

const catalogCommodity = (sourceId: number) => catalogIds.commodity.map[String(sourceId)];

describe('CommodityOverviewService', () => {
  const gameData = {
    getAllCommodities: jest.fn(() => [
      { id: catalogCommodity(3), name: 'Tibanna-Gas', sort: 3, visible: true },
      { id: catalogCommodity(2), name: 'Doonium', sort: 2, visible: true },
      { id: catalogCommodity(51), name: 'Flüssiges Aurodium', sort: 51, visible: false },
    ]),
    getCommodity: jest.fn((id: number) =>
      id === catalogCommodity(2) ? { id, name: 'Doonium', sort: 2, visible: true } : undefined,
    ),
  };
  const primary: CommodityLocationSource = {
    findLocations: jest.fn(async (_userId, commodityId) =>
      commodityId === catalogCommodity(2)
        ? [
            { type: 'COLONY' as const, id: 1, name: 'Alderaan', location: 'Core', amount: 1200 },
            { type: 'SPACECRAFT' as const, id: 2, name: 'Falcon', location: 'Core', amount: 30 },
          ]
        : commodityId === catalogCommodity(51)
          ? [{ type: 'COLONY' as const, id: 1, name: 'Alderaan', location: null, amount: 9 }]
          : [],
    ),
  };
  const extension: CommodityLocationSource = {
    findLocations: jest.fn(async (_userId, commodityId) =>
      commodityId === catalogCommodity(2)
        ? [{ type: 'SPACECRAFT' as const, id: 9, name: 'Reserve', location: null, amount: 5 }]
        : [],
    ),
  };

  it('sums visible positive commodities in game-data sort order', async () => {
    const service = new CommodityOverviewService(gameData as never, [primary, extension]);

    await expect(service.getOverview(7)).resolves.toEqual([
      { commodityId: 800000276, commodityName: 'Doonium', total: 1235 },
    ]);
  });

  it('combines registered sources for a location response', async () => {
    const service = new CommodityOverviewService(gameData as never, [primary, extension]);

    const result = await service.getLocations(7, catalogCommodity(2));

    expect(result.total).toBe(1235);
    expect(result.locations).toHaveLength(3);
    expect(extension.findLocations).toHaveBeenCalledWith(7, catalogCommodity(2));
  });
});
