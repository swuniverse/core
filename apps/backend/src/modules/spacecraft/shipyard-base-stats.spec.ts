import type { GameDataService } from '../game-data/game-data.service';
import { hullMaterialCosts } from './shipyard-base-stats';

describe('hullMaterialCosts', () => {
  it('keeps raw goods and drops the standard modules of the hull, which the chosen modules replace', () => {
    const gameData = {
      getShipClassDefByKey: () => ({
        buildCosts: [{ commodityId: 800000276, amount: 1100 }, { commodityId: 800000010, amount: 1 }, { commodityId: 800000284, amount: 0 }],
      }),
      getFabricationItemByOutputCommodity: (id: number) => (id === 800000010 ? { moduleType: 'Matrix-Panzerung' } : undefined),
    } as unknown as GameDataService;
    expect(hullMaterialCosts(gameData, 'HULL')).toEqual([{ commodityId: 800000276, amount: 1100 }]);
  });
});
