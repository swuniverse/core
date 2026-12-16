import { fireEvent, render, screen } from '@testing-library/react';
import type { ColonyConversionDto } from '@swuniverse/shared';
import { ColonyConversionDialog } from './ColonyConversionDialog';

const apiMocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../services/api', () => ({ api: apiMocks }));

const info: ColonyConversionDto = {
  eligible: true,
  reason: null,
  archetype: 'Wüstenwelt',
  zones: [
    { zoneSlot: 1, label: 'Nordzone', primaryBiome: 'Wüste', secondaryBiome: null, temperatureRangeK: [280, 320], solarOutputTJ: 12, colonizable: true, ores: [] },
    { zoneSlot: 2, label: 'Äquator', primaryBiome: null, secondaryBiome: null, temperatureRangeK: null, solarOutputTJ: null, colonizable: false, ores: [] },
  ],
  preview: null,
};

describe('ColonyConversionDialog', () => {
  it('loads the preview for a zone and converts on confirmation', async () => {
    apiMocks.get.mockResolvedValue({
      ...info,
      preview: {
        zoneSlot: 1,
        possible: true,
        surfaceWidth: 1,
        fields: [{ fieldIndex: 0, layer: 'SURFACE', terrainTileId: 'A540', bonusMarker: 'ENERGY', buildingId: 800300535, buildingName: 'Kommandozentrale' }],
        kept: [{ name: 'Kommandozentrale', count: 1 }],
        refunded: [{ name: 'Phrik-Mine', count: 1 }],
        refunds: [{ commodityId: 800000276, name: 'Durastahl', amount: 120 }],
        energy: { before: 1, after: 22 },
        housing: { before: 84, after: 84 },
      },
    });
    apiMocks.post.mockResolvedValue({});
    const onConverted = vi.fn();
    render(<ColonyConversionDialog colonyId={7} info={info} onClose={vi.fn()} onConverted={onConverted} />);

    const confirm = screen.getByRole('button', { name: 'Endgültig umwandeln' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Äquator/ }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Nordzone/ }));
    expect(await screen.findByText('1× Phrik-Mine')).toBeTruthy();
    expect(screen.getByText('120 Durastahl')).toBeTruthy();
    expect(apiMocks.get).toHaveBeenCalledWith('/colonization/colonies/7/conversion?zoneSlot=1');

    fireEvent.click(confirm);
    await vi.waitFor(() => expect(onConverted).toHaveBeenCalled());
    expect(apiMocks.post).toHaveBeenCalledWith('/colonization/colonies/7/conversion', { zoneSlot: 1 });
  });
});
