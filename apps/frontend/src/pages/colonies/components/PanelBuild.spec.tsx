import { fireEvent, render, screen, within } from '@testing-library/react';

import type { BuildingDef } from '../types';
import { PanelBuild } from './PanelBuild';
import { buildingImage } from '../../../lib/assets';
import { buildingArtContextForField } from '../../../lib/terrain-building-art';

function building(
  id: number,
  bmCol: number,
  options: Partial<BuildingDef> = {},
): BuildingDef {
  return {
    id,
    name: `Gebäude ${id}`,
    description: '',
    category: 'TEST',
    costs: { buildTime: 1 },
    resourceCosts: [],
    allowedFieldTypes: [101],
    isUnique: false,
    production: [],
    bonuses: { energy: 0, population: 0, storage: 0 },
    bmCol,
    ...options,
  };
}

describe('PanelBuild', () => {
  it('shows all four categories together, sorted by name', () => {
    const buildings = [
      building(12, 4, { name: 'Solarzellen' }),
      building(11, 4, { name: 'Gezeitenkraftwerk' }),
      building(21, 2),
      building(31, 1),
      building(41, 3),
    ];
    const onSelectBuilding = vi.fn();

    render(
      <PanelBuild
        buildingDefs={buildings}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{}}
        selectedBuilding={null}
        onSelectBuilding={onSelectBuilding}
      />,
    );

    expect(
      screen.getAllByRole('heading').map((heading) => heading.textContent),
    ).toEqual(['Soziales 1', 'Industrie 1', 'Infrastruktur 1', 'Energie 2']);
    const energy = screen.getByRole('heading', { name: 'Energie 2' })
      .parentElement as HTMLElement;
    expect(
      within(energy)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Gezeitenkraftwerk', 'Solarzellen']);

    fireEvent.click(screen.getByRole('button', { name: 'Gebäude 21' }));
    expect(onSelectBuilding).toHaveBeenCalledWith(buildings[2], {
      x: 12,
      y: 12,
    });
  });

  it('marks unaffordable buildings and explains the missing costs', () => {
    render(
      <PanelBuild
        buildingDefs={[
          building(51, 2, {
            resourceCosts: [{ commodityId: 3, amount: 40 }],
          }),
        ]}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{}}
        selectedBuilding={null}
        onSelectBuilding={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', { name: 'Gebäude 51' });
    expect(button.getAttribute('title')).toBe('Gebäude 51 – Fehlt 40 Ware #3');
    expect(within(button).getByText('Gebäude 51').className).toContain(
      'text-red-400',
    );
  });

  it('combines field and commodity filters and resets each one', () => {
    const buildings = [
      building(11, 4, {
        name: 'Wüstenmine',
        allowedFieldTypes: [101],
        production: [{ commodityId: 5, amount: 2 }],
      }),
      building(12, 4, {
        name: 'Wüstenfarm',
        allowedFieldTypes: [101],
        production: [{ commodityId: 6, amount: 2 }],
      }),
      building(13, 4, {
        name: 'Eismine',
        allowedFieldTypes: [102],
        production: [{ commodityId: 5, amount: 2 }],
      }),
    ];
    const field = {
      id: 12,
      fieldIndex: 12,
      fieldType: 101,
      terrainTileId: null,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
    };

    const { rerender } = render(
      <PanelBuild
        buildingDefs={buildings}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{
          5: { id: 5, name: 'Duranium', nameShort: 'Duranium' },
        }}
        selectedBuilding={null}
        fieldFilter={{ field, label: 'Wüste' }}
        commodityFilterId={5}
        onClearFieldFilter={vi.fn()}
        onClearCommodityFilter={vi.fn()}
        onSelectBuilding={vi.fn()}
      />,
    );

    expect(screen.getByText(/Feld 12: Wüste/)).toBeTruthy();
    expect(screen.getByText(/Ware:\s+Duranium/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Wüstenmine' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Wüstenfarm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eismine' })).toBeNull();

    rerender(
      <PanelBuild
        buildingDefs={buildings}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{
          5: { id: 5, name: 'Duranium', nameShort: 'Duranium' },
        }}
        selectedBuilding={null}
        fieldFilter={null}
        commodityFilterId={5}
        onClearFieldFilter={vi.fn()}
        onClearCommodityFilter={vi.fn()}
        onSelectBuilding={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Eismine' })).toBeTruthy();
  });

  it('uses the filtered field and its current time state for building art', () => {
    const field = {
      id: 14,
      fieldIndex: 14,
      fieldType: 101,
      terrainTileId: 'C410',
      layer: 'SURFACE' as const,
      buildingId: null,
      isBuilding: false,
      isActive: false,
      buildProgress: 0,
      buildFinishesAt: null,
    };
    const { container } = render(
      <PanelBuild
        buildingDefs={[building(81010100, 4)]}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{}}
        selectedBuilding={null}
        fieldFilter={{ field, label: 'Wasser' }}
        fieldFilterTimeState="night"
        onSelectBuilding={vi.fn()}
      />,
    );

    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    if (!image) throw new Error('Expected the filtered building image');
    expect(image.getAttribute('src')).toBe(
      buildingImage(81010100, 'night', buildingArtContextForField(field)),
    );
  });
  it('passes the click position so details open beside the pointer', () => {
    const onSelect = vi.fn();
    const item = building(22, 2);
    render(
      <PanelBuild
        buildingDefs={[item]}
        fields={[]}
        storage={[]}
        energy={100}
        commodityMap={{}}
        selectedBuilding={item}
        onSelectBuilding={onSelect}
      />,
    );
    const button = screen.getByRole('button', { name: 'Gebäude 22' });
    fireEvent.click(button, { detail: 1, clientX: 850, clientY: 350 });
    expect(onSelect).toHaveBeenCalledWith(item, { x: 862, y: 362 });
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });

  it('anchors keyboard selection to the focused building and disables existing unique buildings', () => {
    const onSelect = vi.fn();
    const item = building(22, 2);
    render(
      <PanelBuild
        buildingDefs={[item, building(33, 1, { isUnique: true })]}
        fields={[
          {
            id: 1,
            fieldIndex: 1,
            fieldType: 101,
            terrainTileId: null,
            buildingId: 33,
            isBuilding: false,
            isActive: true,
            buildProgress: 100,
            buildFinishesAt: null,
          },
        ]}
        storage={[]}
        energy={100}
        commodityMap={{}}
        selectedBuilding={null}
        onSelectBuilding={onSelect}
      />,
    );
    const button = screen.getByRole('button', { name: 'Gebäude 22' });
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      x: 500,
      y: 250,
      left: 500,
      top: 250,
      right: 600,
      bottom: 330,
      width: 100,
      height: 80,
      toJSON: () => ({}),
    });
    fireEvent.click(button, { detail: 0 });
    expect(onSelect).toHaveBeenCalledWith(item, { x: 612, y: 262 });
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Gebäude 33' })
        .disabled,
    ).toBe(true);
    vi.restoreAllMocks();
  });
});
