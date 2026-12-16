import { planBuildingPlacement } from './colony-conversion.planner';

const target = (fieldIndex: number, layer = 'SURFACE') => ({ fieldIndex, layer });
const building = (buildingId: number, isHeadquarters = false) => ({
  buildingId,
  layer: 'SURFACE',
  isHeadquarters,
});

describe('planBuildingPlacement', () => {
  it('reserves the only matching field for the picky building', () => {
    // 1 = Lager (passt ueberall), 2 = Mine (nur Feld 0)
    const result = planBuildingPlacement(
      [building(1), building(2)],
      [target(0), target(1)],
      (id, field) => id === 1 || field.fieldIndex === 0,
    );
    expect(result).toEqual([1, 0]);
  });

  it('places the headquarters first and reports what does not fit', () => {
    const result = planBuildingPlacement(
      [building(1), building(9, true)],
      [target(0)],
      () => true,
    );
    expect(result).toEqual([null, 0]);
  });

  it('prefers the same layer, then a matching bonus marker', () => {
    const fields = [target(0, 'UNDERGROUND'), target(1), target(2)];
    const result = planBuildingPlacement(
      [building(1)],
      fields,
      () => true,
      (_, field) => field.fieldIndex === 2,
    );
    expect(result).toEqual([2]);
  });
});
