import { describe, expect, it } from 'vitest';
import { buildingImage } from './assets';

const FOOD = '/assets/generated/swu-nahrung-v1/sprites';
const WATER = { terrainTileId: 'C410', fieldType: 801000019, layer: 'SURFACE' } as const;
const DEEPWATER = { terrainTileId: 'U401', fieldType: 801000019, layer: 'UNDERGROUND' } as const;

describe('food building art', () => {
  it('shows the food set for every farm tier, day and night', () => {
    expect(buildingImage(800300105)).toBe(`${FOOD}/800300105-default-tag.png`);
    expect(buildingImage(800300188, 'night')).toBe(`${FOOD}/800300188-water-nacht.png`);
    expect(buildingImage(800300257)).toBe(`${FOOD}/800300256-tag.png`);
    expect(buildingImage(800300163, 'night')).toBe(`${FOOD}/800300161-default-nacht.png`);
  });

  it('uses the food set on water terrain as well', () => {
    expect(buildingImage(800300111, 'day', WATER)).toBe(`${FOOD}/800300111-water-tag.png`);
    expect(buildingImage(800300179, 'day', WATER)).toBe(`${FOOD}/800300179-default-tag.png`);
  });

  it('shows the base variant for the STU duplicates 2311/2511', () => {
    expect(buildingImage(800300155)).toBe(buildingImage(800300135));
    expect(buildingImage(800300199, 'night')).toBe(buildingImage(800300182, 'night'));
  });

  it('keeps the underwater terrain art where one exists, else the food set', () => {
    expect(buildingImage(800300105, 'day', DEEPWATER)).toContain('-deepwater-tag.png');
    expect(buildingImage(800300241, 'day', DEEPWATER)).toBe(`${FOOD}/800300241-tag.png`);
  });
});

describe('building placeholders', () => {
  it('shows the name placeholder for buildings without own art', () => {
    expect(buildingImage(800300153)).toMatch(/platzhalter-klimakontrollstation\.png$/);
  });
});
