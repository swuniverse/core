import { BuildingRetirementService, isRetiredBuildingId } from './building-retirement.service';

describe('BuildingRetirementService', () => {
  it('knows the paused leisure lines', () => {
    expect(isRetiredBuildingId(25010100)).toBe(false); // former Grav-Ball-Arena, now Gen-Farm
    expect(isRetiredBuildingId(24030300)).toBe(true); // Gladiatoren-Arena
    expect(isRetiredBuildingId(25030100)).toBe(true); // Trainingshalle
    expect(isRetiredBuildingId(21010100)).toBe(false); // Hydrokultur-Gewächshaus
    expect(isRetiredBuildingId(22010100)).toBe(false); // Cantina
  });

  it('tears down every retired building with the full refund path', async () => {
    const arena = { id: 1, buildingId: 25030100 }; // Trainingshalle
    const farm = { id: 2, buildingId: 21010100 };
    const camp = { id: 3, buildingId: 24010100 };
    const colony = { id: 7, userId: 5, fields: [arena, farm, camp] };
    const fieldRepo = {
      find: jest.fn(async () => [
        { id: 1, colonyId: 7 },
        { id: 3, colonyId: 7 },
      ]),
    };
    const colonyRepo = { findOne: jest.fn(async () => colony) };
    const definitions: Record<number, { id: number }> = {
      25030100: { id: 25030100 },
      24010100: { id: 24010100 },
      21010100: { id: 21010100 },
    };
    const gameData = {
      getAllBuildings: () => Object.values(definitions),
      getBuilding: (id: number) => definitions[id],
    };
    const construction = { retireBuilding: jest.fn(async () => undefined) };
    const service = new BuildingRetirementService(
      fieldRepo as never,
      colonyRepo as never,
      gameData as never,
      construction as never,
    );

    await expect(service.retireBuildings()).resolves.toBe(2);
    expect(colonyRepo.findOne).toHaveBeenCalledTimes(1);
    expect(construction.retireBuilding).toHaveBeenCalledWith(colony, arena, definitions[25030100]);
    expect(construction.retireBuilding).toHaveBeenCalledWith(colony, camp, definitions[24010100]);
    expect(construction.retireBuilding).not.toHaveBeenCalledWith(colony, farm, expect.anything());
  });
});
