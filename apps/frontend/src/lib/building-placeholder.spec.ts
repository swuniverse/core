import { describe, expect, it } from 'vitest';
import { buildingImage } from './assets';

const FOOD = '/assets/generated/swu-nahrung-v1/sprites';
const WATER = { terrainTileId: 'C410', fieldType: 201, layer: 'SURFACE' } as const;
const DEEPWATER = { terrainTileId: 'U401', fieldType: 201, layer: 'UNDERGROUND' } as const;

describe('food building art', () => {
  it('shows the food set for every farm tier, day and night', () => {
    expect(buildingImage(21010100)).toBe(`${FOOD}/21010100-default-tag.png`);
    expect(buildingImage(25020300, 'night')).toBe(`${FOOD}/25020300-water-nacht.png`);
    expect(buildingImage(28120302)).toBe(`${FOOD}/28120300-tag.png`);
    expect(buildingImage(23120199, 'night')).toBe(`${FOOD}/23120100-default-nacht.png`);
  });

  it('uses the food set on water terrain as well', () => {
    expect(buildingImage(21020100, 'day', WATER)).toBe(`${FOOD}/21020100-water-tag.png`);
    expect(buildingImage(25010100, 'day', WATER)).toBe(`${FOOD}/25010100-default-tag.png`);
  });

  it('shows the base variant for the STU duplicates 2311/2511', () => {
    expect(buildingImage(23110100)).toBe(buildingImage(23010100));
    expect(buildingImage(25110301, 'night')).toBe(buildingImage(25010300, 'night'));
  });

  it('keeps the underwater terrain art where one exists, else the food set', () => {
    expect(buildingImage(21010100, 'day', DEEPWATER)).toContain('-deepwater-tag.png');
    expect(buildingImage(28010100, 'day', DEEPWATER)).toBe(`${FOOD}/28010100-tag.png`);
  });
});

describe('building placeholders', () => {
  it('shows the name placeholder for buildings without own art', () => {
    expect(buildingImage(23040300)).toMatch(/platzhalter-klimakontrollstation\.png$/);
  });
});
