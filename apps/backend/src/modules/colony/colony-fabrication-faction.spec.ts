import { BadRequestException } from '@nestjs/common';
import { ColonyFabricationService } from './colony-fabrication.service';
import { ColonyFabricationQueueType } from './entities/colony-fabrication-queue.entity';

// sc-AUD-30: the Gravitationswellenscanner is rebel-only; the fabrication service enforces it server-side.
describe('ColonyFabricationService faction lock for the Gravitationswellenscanner', () => {
  const scanner = {
    outputCommodityId: 800000262,
    queueType: ColonyFabricationQueueType.MODULE,
    moduleType: 'Gravitationswellenscanner',
    buildingFunctionIds: [800400008],
    researchId: 60400,
    researchRequired: 'Gravitationswellenscanner',
    faction: 'REBEL_ALLIANCE',
  };

  function service(userFaction: string | null) {
    const findOwnedColony = jest.fn(async () => {
      throw new Error('reached colony lookup');
    });
    const gameData = { getFabricationItem: jest.fn(() => scanner) };
    const svc = new ColonyFabricationService(
      {} as never,
      { findOne: jest.fn(async () => ({ faction: userFaction })) } as never,
      gameData as never,
      {} as never,
      {} as never,
      { findOwnedColony } as never,
      { hasResearchRequirement: jest.fn(async () => true) } as never,
      {} as never,
    );
    return { svc, findOwnedColony };
  }

  it('refuses to fabricate the scanner for imperial players before any colony lookup', async () => {
    const { svc, findOwnedColony } = service('GALACTIC_EMPIRE');

    await expect(
      svc.queueFabrication(1, 2, ColonyFabricationQueueType.MODULE, 'module.special.gravitationswellenscanner', 1, 800400008),
    ).rejects.toThrow(new BadRequestException('Fabrication item is faction-locked'));
    expect(findOwnedColony).not.toHaveBeenCalled();
  });

  it('lets rebel players past the faction lock', async () => {
    const { svc, findOwnedColony } = service('REBEL_ALLIANCE');

    await expect(
      svc.queueFabrication(1, 2, ColonyFabricationQueueType.MODULE, 'module.special.gravitationswellenscanner', 1, 800400008),
    ).rejects.toThrow('reached colony lookup');
    expect(findOwnedColony).toHaveBeenCalled();
  });
});
