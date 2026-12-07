import { render } from '@testing-library/react';
import type { ColonyField } from '../types';
import { FieldCell } from './FieldCell';

it.each([32010100, 11010100])(
  'switches the artwork for building %i with the field time state',
  (buildingId) => {
    const field: ColonyField = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: 'C119',
      layer: 'SURFACE',
      buildingId,
      isBuilding: false,
      isActive: true,
      buildProgress: 100,
      buildFinishesAt: null,
    };
    const props = {
      field,
      buildingId,
      isSelected: false,
      isHighlighted: false,
      isReplacement: false,
      isBuildMode: false,
      isFieldActive: true,
      onClick: () => undefined,
    };
    const { container, rerender } = render(
      <FieldCell {...props} timeState="day" />,
    );
    expect(
      container.querySelector(`img[src$="/${buildingId}-tag.png"]`),
    ).not.toBeNull();

    rerender(<FieldCell {...props} timeState="night" />);

    expect(
      container.querySelector(`img[src$="/${buildingId}-tag.png"]`),
    ).toBeNull();
    expect(
      container.querySelector(`img[src$="/${buildingId}-nacht.png"]`),
    ).not.toBeNull();
  },
);
