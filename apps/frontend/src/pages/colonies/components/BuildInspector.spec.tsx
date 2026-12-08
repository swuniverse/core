import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ColonyBuildingPreviewDto } from '@swuniverse/shared';

import type { BuildingDef, ColonyField } from '../types';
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

function renderInspector(
  value: ColonyBuildingPreviewDto | null,
  selectedBuilding = building,
) {
  return render(
    <BuildInspector
      selectedBuilding={selectedBuilding}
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
    expect(within(limits).getByText('1/2').textContent).toBe('1/2');
    expect(within(limits).queryByText('Account')).toBeNull();
  });

  it('shows the new colony balance and signed changes', () => {
    renderInspector(preview);

    const balance = section('Vorschau Koloniebilanz');
    const row = (label: string) =>
      within(balance).getByText(label).closest('div')?.lastChild?.textContent;
    expect(row('Energie')).toBe('+10 (+6)');
    expect(row('Wohnraum')).toBe('40 (+10)');
    expect(row('Arbeiter')).toBe('6 (+3)');
    expect(row('Durastahl')).toBe('-1 (-4)');
  });

  it('hides unchanged rows and colors each signed value independently', () => {
    renderInspector({
      ...preview,
      energy: { current: 37, preview: 22 },
      housing: { current: 30, preview: 30 },
      storage: { current: 100, preview: 200 },
    });
    const balance = screen.getByRole('region', {
      name: 'Vorschau Koloniebilanz',
    });
    expect(within(balance).queryByText('Wohnraum')).toBeNull();
    expect(within(balance).getByText('Lagerraum')).toBeTruthy();
    expect(within(balance).getByText('+22').className).toContain(
      'text-green-400',
    );
    expect(within(balance).getByText('-15').className).toContain(
      'text-red-400',
    );
  });

  it('shows a loading message without invented balance or limits', () => {
    renderInspector(null);

    expect(screen.queryByText('Limits')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'Vorschau wird geladen…',
    );
    expect(screen.queryByText('(+6)')).toBeNull();
  });
  it('groups suitable terrain and distinguishes domed fields', () => {
    const field: ColonyField = {
      id: 1,
      fieldIndex: 1,
      fieldType: 101,
      terrainTileId: 'C410',
      layer: 'SURFACE',
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
    };
    render(
      <BuildInspector
        selectedBuilding={building}
        hoveredBuildField={null}
        suitableFields={[
          field,
          { ...field, id: 2, fieldIndex: 2, terrainTileId: 'E430' },
          { ...field, id: 3, fieldIndex: 3, hasDome: true },
          {
            ...field,
            id: 4,
            fieldIndex: 4,
            terrainTileId: 'D650',
            hasDome: true,
          },
        ]}
        buildingMap={{}}
        commodityMap={{}}
        storage={[]}
        energy={100}
        deactivateAfterBuild={false}
        onDeactivateAfterBuildChange={vi.fn()}
        onClearSelection={vi.fn()}
        previewStatus="error"
      />,
    );
    const terrains = screen.getByRole('region', {
      name: 'Geeignete Bauflächen',
    });
    expect(within(terrains).getAllByRole('img')).toHaveLength(2);
    expect(within(terrains).getByRole('img', { name: 'Wasser' })).toBeTruthy();
    expect(terrains.textContent).toContain('Bauflächen dieser Kolonie');
    expect(
      within(terrains).getByRole('img', { name: 'Wüste mit Kuppel' }),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(
      'Vorschau konnte nicht geladen werden.',
    );
  });

  it('shows effects when energy capacity is the only bonus', () => {
    renderInspector(null, {
      ...building,
      bonuses: { ...building.bonuses, energy: 16 },
    });
    const effects = within(
      screen.getByRole('region', { name: 'Auswirkungen' }),
    );
    expect(effects.getByText('Energiespeicher')).toBeTruthy();
    expect(effects.getByText('+16')).toBeTruthy();
  });

  it('keeps costs, production, effects, and the activation setting available', () => {
    const onDeactivate = vi.fn();
    render(
      <BuildInspector
        selectedBuilding={{
          ...building,
          epsCost: 10,
          epsProc: -5,
          resourceCosts: [{ commodityId: 1, amount: 30 }],
          production: [{ commodityId: 1, amount: 5 }],
          bevUse: 12,
          bonuses: { ...building.bonuses, storage: 100 },
        }}
        hoveredBuildField={null}
        buildingMap={{}}
        commodityMap={{ 1: { id: 1, name: 'Durastahl', nameShort: 'DS' } }}
        storage={[{ id: 1, commodityId: 1, amount: 20 }]}
        energy={5}
        deactivateAfterBuild={false}
        onDeactivateAfterBuildChange={onDeactivate}
        onClearSelection={vi.fn()}
      />,
    );
    expect(
      within(screen.getByRole('region', { name: 'Baukosten' })).getByText(
        '20 / 30',
      ).className,
    ).toContain('text-red-400');
    expect(
      within(screen.getByRole('region', { name: 'Produktion' })).getByText(
        '-5',
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Auswirkungen' })).getByText(
        '+100',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Energiespeicher')).toBeNull();
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Nach Fertigstellung deaktivieren',
      }),
    );
    expect(onDeactivate).toHaveBeenCalledWith(true);
  });
});
