import { BuildingRetirementService, isRetiredBuildingId } from './building-retirement.service';

describe('BuildingRetirementService', () => {
  const definitions: Record<number, { id: number; isRetired: boolean }> = {
    800300191: { id: 800300191, isRetired: true }, // Trainingshalle
    800300167: { id: 800300167, isRetired: true }, // Außencamp
    800300178: { id: 800300178, isRetired: true }, // Gladiatoren-Arena
    800300259: { id: 800300259, isRetired: false }, // Gen-Farm
  };
  const gameData = {
    getAllBuildings: () => Object.values(definitions),
    getBuilding: (id: number) => definitions[id],
  };

  it('knows the paused leisure lines', () => {
    expect(isRetiredBuildingId(800300259, gameData as never)).toBe(false);
    expect(isRetiredBuildingId(800300178, gameData as never)).toBe(true);
    expect(isRetiredBuildingId(800300191, gameData as never)).toBe(true);
    expect(isRetiredBuildingId(800300167, gameData as never)).toBe(true);
  });

  it('tears down every retired building with the full refund path', async () => {
    const arena = { id: 1, buildingId: 800300191 }; // Trainingshalle
    const farm = { id: 2, buildingId: 800300259 };
    const camp = { id: 3, buildingId: 800300167 };
    const colony = { id: 7, userId: 5, fields: [arena, farm, camp] };
    const fieldRepo = {
      find: jest.fn(async () => [
        { id: 1, colonyId: 7 },
        { id: 3, colonyId: 7 },
      ]),
    };
    const colonyRepo = { findOne: jest.fn(async () => colony) };
    const construction = { retireBuilding: jest.fn(async () => undefined) };
    const service = new BuildingRetirementService(
      fieldRepo as never,
      colonyRepo as never,
      gameData as never,
      construction as never,
    );

    await expect(service.retireBuildings()).resolves.toBe(2);
    expect(colonyRepo.findOne).toHaveBeenCalledTimes(1);
    expect(construction.retireBuilding).toHaveBeenCalledWith(colony, arena, definitions[800300191]);
    expect(construction.retireBuilding).toHaveBeenCalledWith(colony, camp, definitions[800300167]);
    expect(construction.retireBuilding).not.toHaveBeenCalledWith(colony, farm, expect.anything());
  });
});
