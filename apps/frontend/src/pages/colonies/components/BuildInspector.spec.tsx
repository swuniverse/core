import { render, screen, within } from '@testing-library/react';
import type { ColonyBuildingPreviewDto } from '@swuniverse/shared';

import type { BuildingDef } from '../types';
import { BuildInspector } from './BuildInspector';
import { buildingImage } from '../../../lib/assets';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';

const building: BuildingDef = {
  id: 10,
  name: 'Fusionsreaktor',
  description: '',
  category: 'ENERGY',
  costs: { buildTime: 60 },
  resourceCosts: [],
  allowedFieldTypes: [101],
  isUnique: false,
  production: [],
  bonuses: { energy: 0, population: 0, storage: 0 },
};

const preview: ColonyBuildingPreviewDto = {
  limits: { colony: { current: 1, max: 2 }, account: null },
  energy: { current: 4, preview: 10 },
  housing: { current: 30, preview: 40 },
  workers: { current: 3, preview: 6 },
  commodities: [{ commodityId: 1, name: 'Durastahl', current: 3, preview: -1 }],
};

function renderInspector(value: ColonyBuildingPreviewDto | null) {
  return render(
    <BuildInspector
      selectedBuilding={building}
      hoveredBuildField={null}
      buildingMap={{ [building.id]: building }}
      commodityMap={{}}
      storage={[]}
      energy={100}
      deactivateAfterBuild={false}
      onDeactivateAfterBuildChange={vi.fn()}
      onClearSelection={vi.fn()}
      preview={value}
    />,
  );
}

function section(title: string) {
  return screen.getByText(title).parentElement as HTMLElement;
}

describe('BuildInspector', () => {
  it('uses the hovered field context and time state for building art', () => {
    const waterField = {
      id: 2,
      fieldIndex: 2,
      fieldType: 201,
      terrainTileId: 'C410',
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: true,
      buildProgress: 100,
      buildFinishesAt: null,
    };
    const knownArtBuilding = { ...building, id: 81010100 };
    const { container } = render(
      <BuildInspector
        selectedBuilding={knownArtBuilding}
        hoveredBuildField={waterField}
        buildingMap={{ [knownArtBuilding.id]: knownArtBuilding }}
        commodityMap={{}}
        storage={[]}
        energy={100}
        deactivateAfterBuild={false}
        onDeactivateAfterBuildChange={vi.fn()}
        onClearSelection={vi.fn()}
        timeState="night"
      />,
    );

    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    if (!image) throw new Error('Expected the building preview image');
    expect(image.getAttribute('src')).toBe(
      buildingImage(
        knownArtBuilding.id,
        'night',
        buildingArtContextForField(waterField),
      ),
    );
  });

  it('shows the colony limit and omits an unset account limit', () => {
    renderInspector(preview);

    const limits = section('Limits');
    expect(within(limits).getByText('Kolonie').nextSibling?.textContent).toBe(
      '1/2',
    );
    expect(within(limits).queryByText('Account')).toBeNull();
  });

  it('shows the colony balance before and after building', () => {
    renderInspector(preview);

    const balance = section('Vorschau Koloniebilanz');
    const row = (label: string) =>
      within(balance).getByText(label).closest('div')?.lastChild?.textContent;
    expect(row('⚡ Energie')).toBe('+4 → +10');
    expect(row('🏠 Wohnraum')).toBe('30 → 40');
    expect(row('👤 Arbeiter')).toBe('3 → 6');
    expect(row('Durastahl')).toBe('+3 → -1');
  });

  it('hides limits and balance until the preview is loaded', () => {
    renderInspector(null);

    expect(screen.queryByText('Limits')).toBeNull();
    expect(screen.queryByText('Vorschau Koloniebilanz')).toBeNull();
  });
});
