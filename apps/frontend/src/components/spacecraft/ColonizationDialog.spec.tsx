import { fireEvent, render, screen } from '@testing-library/react';
import { ColonizationDialog } from './ColonizationDialog';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../services/api', () => ({ api: apiMocks }));

describe('ColonizationDialog', () => {
  it('shows allowed field types and only lets allowed fields be chosen', async () => {
    apiMocks.get.mockResolvedValue({
      canColonize: true,
      reasons: [],
      target: {},
      surface: {
        width: 2,
        allowedFieldTypes: [101],
        fields: [
          { fieldIndex: 0, fieldType: 101, terrainTileId: 101, layer: 'SURFACE', selectable: true },
          { fieldIndex: 1, fieldType: 201, terrainTileId: 201, layer: 'SURFACE', selectable: false },
        ],
      },
    });
    render(
      <ColonizationDialog
        shipId={1}
        celestialObjectId={2}
        planetName="Hoth"
        isRuins={false}
        onClose={vi.fn()}
        onColonized={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Erlaubte Feldtypen/)).toBeTruthy();
    const fields = screen.getAllByTitle(/^Feld /) as HTMLButtonElement[];
    expect(fields.map((field) => field.disabled)).toEqual([false, true]);
    fireEvent.click(fields[0]);
    expect((screen.getByRole('button', { name: 'Kolonie gründen' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('explains a zero solar yield by the atmosphere', async () => {
    apiMocks.get.mockResolvedValue({
      canColonize: true,
      reasons: [],
      target: {},
      surface: { width: 1, allowedFieldTypes: [], fields: [] },
      swu: {
        archetype: 'gas',
        rotation: 'rotating',
        tidalLocked: false,
        dayNightSwitchMinutes: 10,
        proposals: [
          {
            zoneSlot: 1,
            label: 'Sonnennah',
            primaryBiome: 'Gas',
            secondaryBiome: null,
            temperatureRangeK: null,
            seedQuality: 'JA',
            colonizable: true,
            previewSurface: null,
            solarOutputTJ: 0,
          },
        ],
      },
    });
    render(
      <ColonizationDialog
        shipId={1}
        celestialObjectId={2}
        planetName="Bespin"
        isRuins={false}
        onClose={vi.fn()}
        onColonized={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Gasriesen schluckt es ganz/)).toBeTruthy();
  });
});
