import { NotFoundException } from '@nestjs/common';
import { ColonyBuildingPreviewService } from './colony-building-preview.service';
import { ColonyStatsService } from './colony-stats.service';
import type { Colony } from './entities/colony.entity';

function setup() {
  const buildings = new Map<number, Record<string, unknown>>([
    [
      10,
      {
        id: 10,
        epsProc: -2,
        bevUse: 3,
        bevPro: 0,
        production: [{ commodityId: 800000001, amount: 4 }],
        bonuses: { energy: 0, storage: 100 },
        colonyLimit: 2,
        globalLimit: 5,
      },
    ],
    [
      20,
      {
        id: 20,
        epsProc: 6,
        bevUse: 0,
        bevPro: 10,
        production: [{ commodityId: 800000001, amount: -1 }],
        bonuses: { energy: 0, storage: 250 },
        colonyLimit: 0,
        globalLimit: 0,
      },
    ],
  ]);
  const gameData = {
    getBuilding: (id: number) => buildings.get(id),
    getBuildingFunctions: () => [],
    getColonyClass: () => undefined,
    getCategoriesForTerrainTile: () => ['standard'],
    getCommodity: (id: number) => ({ name: `Ware ${id}`, isSaveable: true }),
  };
  const colony = {
    id: 4,
    userId: 1,
    colonyClassId: 1,
    population: 12,
    fields: [
      {
        id: 1,
        fieldIndex: 1,
        fieldType: 801000001,
        buildingId: 20,
        isActive: true,
        isBuilding: false,
      },
      {
        id: 2,
        fieldIndex: 2,
        fieldType: 801000001,
        buildingId: 10,
        isActive: true,
        isBuilding: false,
      },
      {
        id: 3,
        fieldIndex: 3,
        fieldType: 801000001,
        buildingId: null,
        isActive: false,
        isBuilding: false,
      },
    ],
    changeable: {
      workers: 3,
      workless: 9,
      maxPopulation: 30,
      energy: 20,
      maxEnergy: 100,
      maxStorage: 300,
    },
  } as unknown as Colony;
  const ownership = {
    findOwnedColony: jest.fn(async (id: number, userId: number) => {
      if (id !== 4 || userId !== 1) throw new NotFoundException();
      return structuredClone(colony);
    }),
  };
  const fieldRepo = { count: jest.fn(async () => 3) };
  const service = new ColonyBuildingPreviewService(
    ownership as never,
    new ColonyStatsService(gameData as never),
    gameData as never,
    fieldRepo as never,
  );
  return { service, fieldRepo };
}

describe('ColonyBuildingPreviewService', () => {
  it('previews the balance of building and activating on an empty field', async () => {
    const { service, fieldRepo } = setup();

    const preview = await service.preview(1, 4, 10, 3);

    expect(preview.limits).toEqual({
      colony: { current: 1, max: 2 },
      account: { current: 3, max: 5 },
    });
    expect(fieldRepo.count).toHaveBeenCalledWith({
      where: { buildingId: 10, colony: { userId: 1 } },
    });
    expect(preview.energy).toEqual({ current: 4, preview: 2 });
    expect(preview.storage).toEqual({ current: 650, preview: 750 });
    expect(preview.workers).toEqual({ current: 3, preview: 6 });
    expect(preview.housing).toEqual({ current: 30, preview: 30 });
    expect(preview.commodities).toEqual([
      { commodityId: 800000001, name: 'Ware 800000001', current: 3, preview: 7 },
    ]);
  });

  it('replaces the building already on the field', async () => {
    const { service } = setup();

    const preview = await service.preview(1, 4, 10, 1);

    expect(preview.storage).toEqual({ current: 650, preview: 500 });
    // Field 1 loses the power plant (+6 energy, +10 housing, -1 Ware 1).
    expect(preview.energy).toEqual({ current: 4, preview: -4 });
    expect(preview.housing).toEqual({ current: 30, preview: 20 });
    expect(preview.workers).toEqual({ current: 3, preview: 6 });
    expect(preview.commodities).toEqual([
      { commodityId: 800000001, name: 'Ware 800000001', current: 3, preview: 8 },
    ]);
  });

  it('previews without a field and omits unset limits', async () => {
    const { service, fieldRepo } = setup();

    const preview = await service.preview(1, 4, 20);

    expect(preview.limits).toEqual({ colony: null, account: null });
    expect(fieldRepo.count).not.toHaveBeenCalled();
    expect(preview.energy).toEqual({ current: 4, preview: 10 });
    expect(preview.housing).toEqual({ current: 30, preview: 40 });
  });

  it('rejects unknown buildings and fields', async () => {
    const { service } = setup();

    await expect(service.preview(1, 4, 99)).rejects.toThrow(NotFoundException);
    await expect(service.preview(1, 4, 10, 77)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.preview(2, 4, 10)).rejects.toThrow(NotFoundException);
  });
});
