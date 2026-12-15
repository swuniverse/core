jest.mock('./entities/colony.entity', () => ({ Colony: class Colony {} }));
jest.mock('./entities/colony-field.entity', () => ({ ColonyField: class ColonyField {} }));
jest.mock('./entities/colony-storage.entity', () => ({ ColonyStorage: class ColonyStorage {} }));

import { ColonyBuildingEffectsService } from './colony-building-effects.service';
import type { Colony } from './entities/colony.entity';

describe('Underground logistics from stored effect production', () => {
  function fixture(commodityId: number, amount: number) {
    const data = { getBuilding: () => ({ production: [{ commodityId, amount: 4 }] }) };
    const functions = { countActiveFunctions: jest.fn(() => 1) };
    const stats = { calculateSummary: () => ({ productionDelta: new Map([[commodityId, amount]]) }) };
    const service = new ColonyBuildingEffectsService(data as never, functions as never, stats as never);
    const colony = { fields: [{ id: 1, buildingId: 800300011, isActive: true, isBuilding: false }] } as Colony;
    return { service, colony, functions };
  }

  it('uses the exact effective production and distinguishes inactive logistics', () => {
    const active = fixture(800000239, 3);
    expect(active.service.getUndergroundLogisticsState(active.colony)).toEqual({ present: true, active: true, capacity: 3 });
    const inactive = fixture(800000239, 0);
    expect(inactive.service.getUndergroundLogisticsState(inactive.colony)).toEqual({ present: true, active: false, capacity: 0 });
  });

  it('does not mistake a telescope function for underground logistics', () => {
    const { service, colony, functions } = fixture(800000276, 3);
    expect(service.getUndergroundLogisticsState(colony)).toEqual({ present: false, active: false, capacity: 0 });
    expect(functions.countActiveFunctions).not.toHaveBeenCalled();
  });
});
