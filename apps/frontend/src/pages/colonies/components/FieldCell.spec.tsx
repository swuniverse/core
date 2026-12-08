import { render, screen } from '@testing-library/react';
import type { ColonyField } from '../types';
import { FieldCell } from './FieldCell';
import { buildingImage } from '../../../lib/assets';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';

function findBuildingImage(
  container: HTMLElement,
  buildingId: number,
  field: ColonyField,
  timeState: 'day' | 'night' = 'day',
): HTMLImageElement | null {
  const expectedSrc = buildingImage(
    buildingId,
    timeState,
    buildingArtContextForField(field),
  );
  return (
    Array.from(container.querySelectorAll('img')).find(
      (image) => image.getAttribute('src') === expectedSrc,
    ) ?? null
  );
}

function expectBuildingImage(
  container: HTMLElement,
  buildingId: number,
  field: ColonyField,
  timeState: 'day' | 'night' = 'day',
): HTMLImageElement {
  const image = findBuildingImage(container, buildingId, field, timeState);
  expect(image).not.toBeNull();
  if (image === null) throw new Error(`Expected building image for ${buildingId}`);
  return image;
}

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
    expectBuildingImage(container, buildingId, field, 'day');

    rerender(<FieldCell {...props} timeState="night" />);

    expect(findBuildingImage(container, buildingId, field, 'day')).toBeNull();
    expectBuildingImage(container, buildingId, field, 'night');
  },
);

it.each([
  { label: 'water', terrainTileId: 'C410', layer: 'SURFACE' as const },
  { label: 'deep water', terrainTileId: 'U401', layer: 'UNDERGROUND' as const },
  { label: 'orbit', terrainTileId: 'OO10', layer: 'ORBIT' as const },
])(
  'removes both ground shadows for $label buildings',
  ({ terrainTileId, layer }) => {
    const field: ColonyField = {
      id: 2,
      fieldIndex: 2,
      fieldType: 201,
      terrainTileId,
      layer,
      buildingId: 11010100,
      isBuilding: false,
      isActive: true,
      buildProgress: 100,
      buildFinishesAt: null,
    };
    const { container } = render(
      <FieldCell
        field={field}
        buildingId={field.buildingId ?? undefined}
        isSelected={false}
        isHighlighted={false}
        isReplacement={false}
        isBuildMode={false}
        isFieldActive
        onClick={() => undefined}
      />,
    );

    expect(
      container.querySelector('[data-testid="building-ground-shadow"]'),
    ).toBeNull();
    const building = expectBuildingImage(container, 11010100, field);
    expect(building.className).not.toContain('drop-shadow');
  },
);

it('keeps land shadows and preserves construction, damage and dome overlays', () => {
  const landField: ColonyField = {
    id: 3,
    fieldIndex: 3,
    fieldType: 101,
    terrainTileId: 'C119',
    layer: 'SURFACE',
    buildingId: 11010100,
    isBuilding: false,
    isActive: true,
    integrity: 50,
    maxIntegrity: 100,
    buildProgress: 100,
    buildFinishesAt: null,
    hasDome: true,
  };
  const props = {
    field: landField,
    buildingId: landField.buildingId ?? undefined,
    isSelected: false,
    isHighlighted: false,
    isReplacement: false,
    isBuildMode: false,
    isFieldActive: true,
    onClick: () => undefined,
  };
  const { container, rerender } = render(<FieldCell {...props} />);

  expect(
    container.querySelector('[data-testid="building-ground-shadow"]'),
  ).not.toBeNull();
  const landBuilding = expectBuildingImage(container, 11010100, landField);
  expect(landBuilding.className).toContain('drop-shadow');
  expect(
    container.querySelector('[data-testid="field-dome-overlay"]'),
  ).not.toBeNull();
  expect(screen.getByRole('button').getAttribute('aria-label')).toContain(
    '(beschädigt)',
  );

  rerender(
    <FieldCell
      {...props}
      field={{ ...landField, isBuilding: true, buildProgressPercent: 40 }}
    />,
  );
  expect(screen.getByTestId('construction-ghost')).not.toBeNull();
  expect(screen.getByTestId('build-progress-reveal').style.clipPath).toBe(
    'inset(0 60% 0 0)',
  );
});

it('keeps inactive and admin-preview rendering on water without ground shadows', () => {
  const field: ColonyField = {
    id: 4,
    fieldIndex: 4,
    fieldType: 201,
    terrainTileId: 'E430',
    layer: 'SURFACE',
    buildingId: 11010100,
    isBuilding: false,
    isActive: false,
    buildProgress: 100,
    buildFinishesAt: null,
    locked: true,
    adminPreview: true,
  };
  const { container } = render(
    <FieldCell
      field={field}
      buildingId={field.buildingId ?? undefined}
      isSelected={false}
      isHighlighted={false}
      isReplacement={false}
      isBuildMode={false}
      isFieldActive={false}
      onClick={() => undefined}
    />,
  );

  expect(
    container.querySelector('[data-testid="building-ground-shadow"]'),
  ).toBeNull();
  const previewBuilding = expectBuildingImage(container, 11010100, field);
  expect(previewBuilding.className).not.toContain('drop-shadow');
  expect(screen.getByRole('button').className).toContain('grayscale');
  expect(screen.getByRole('button').getAttribute('aria-label')).toContain(
    '(deaktiviert)',
  );
});

it('removes ground shadows for layerless orbit type 963 but keeps them on surface type 946', () => {
  const layerlessOrbit: ColonyField = {
    id: 5,
    fieldIndex: 5,
    fieldType: 963,
    terrainTileId: '963',
    buildingId: 11010100,
    isBuilding: false,
    isActive: true,
    buildProgress: 100,
    buildFinishesAt: null,
  };
  const surfacePlatform: ColonyField = {
    ...layerlessOrbit,
    id: 6,
    fieldIndex: 6,
    fieldType: 946,
    terrainTileId: '946',
    layer: 'SURFACE',
  };
  const props = {
    isSelected: false,
    isHighlighted: false,
    isReplacement: false,
    isBuildMode: false,
    isFieldActive: true,
    onClick: () => undefined,
  };
  const { container, rerender } = render(
    <FieldCell {...props} field={layerlessOrbit} buildingId={11010100} />,
  );

  expect(
    container.querySelector('[data-testid="building-ground-shadow"]'),
  ).toBeNull();
  expectBuildingImage(container, 11010100, layerlessOrbit);

  rerender(
    <FieldCell {...props} field={surfacePlatform} buildingId={11010100} />,
  );
  expect(
    container.querySelector('[data-testid="building-ground-shadow"]'),
  ).not.toBeNull();
  expectBuildingImage(container, 11010100, surfacePlatform);
});
