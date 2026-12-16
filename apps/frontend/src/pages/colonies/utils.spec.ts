import type { BuildingDef, ColonyField, ColonyStorageItem, TerraformingDef } from './types';
import {
  buildingAllowedOnField,
  canAfford,
  colonyClock,
  formatSeconds,
  getTerraformingOptionsForField,
  getFieldTypeCandidates,
  maxAffordable,
} from './utils';

const building = {
  epsCost: 5,
  resourceCosts: [{ commodityId: 2, amount: 4 }],
} as unknown as BuildingDef;
const storage = [{ commodityId: 2, amount: 12 }] as ColonyStorageItem[];

describe('colony build affordability', () => {
  it('requires construction energy in addition to resources', () => {
    expect(canAfford(building, storage, 4)).toBe(false);
    expect(canAfford(building, storage, 5)).toBe(true);
  });

  it('limits the affordable count by energy', () => {
    expect(maxAffordable(building, storage, 9)).toBe(1);
  });

  it('handles buildings with only an energy cost', () => {
    const energyOnly = { epsCost: 5, resourceCosts: [] } as unknown as BuildingDef;

    expect(maxAffordable(energyOnly, [] as ColonyStorageItem[], 4)).toBe(0);
    expect(maxAffordable(energyOnly, [] as ColonyStorageItem[], 10)).toBe(2);
  });

  it('keeps unlimited affordability for buildings without costs', () => {
    const freeBuilding = { epsCost: 0, resourceCosts: [] } as unknown as BuildingDef;

    expect(maxAffordable(freeBuilding, [] as ColonyStorageItem[], 0)).toBe(Infinity);
  });

  it('prefers a bonus-specific terraforming option over its generic variant', () => {
    const options = getTerraformingOptionsForField(
      { fieldType: 111, terrainTileId: 11103 } as never,
      [
        { id: 111101, fromFieldType: 111, toFieldType: 101 },
        { id: 11110103, fromFieldType: 11103, toFieldType: 10103 },
      ] as never,
    );

    expect(options.map((option) => option.id)).toEqual([11110103]);
  });
});

describe('buildingAllowedOnField with dome', () => {
  const house = { allowedFieldTypes: ['standard'] } as unknown as BuildingDef;
  const categories = { tiles: { G612: [] }, anyCategories: [] };

  it('forbids standard buildings on an open cleared crater', () => {
    const field = { fieldType: 612, terrainTileId: 'G612' } as never;
    expect(buildingAllowedOnField(house, field, categories)).toBe(false);
  });

  it('treats a domed cleared crater like a standard field', () => {
    const field = {
      fieldType: 612,
      terrainTileId: 'G612',
      hasDome: true,
    } as never;
    expect(buildingAllowedOnField(house, field, categories)).toBe(true);
  });
});

describe('colony clock (STU ColonyRotationTrait)', () => {
  it('derives local time, day phase and rotation from rotationFactor', () => {
    expect(colonyClock(87, 75168 * 1000 + 40000)).toEqual({
      time: '11:06',
      dayTime: 'Tag',
      rotationSeconds: 75168,
    });
    expect(colonyClock(100, 86400 * 3)).toMatchObject({ time: '00:00', dayTime: 'Nacht' });
    expect(colonyClock(100, 86400 * 0.3 + 30)).toMatchObject({ time: '07:12', dayTime: 'Morgen' });
    expect(colonyClock(100, 86400 * 0.8)).toMatchObject({ dayTime: 'Abend' });
  });

  it('formats seconds like STU', () => {
    expect(formatSeconds(75168)).toBe('20h 52m 48s');
    expect(formatSeconds(86400)).toBe('24h');
  });
});

it('keeps distinct terraforming targets and prefers tile-specific variants', () => {
  const definitions = [
    { id: '800700015', fromFieldType: '801000023', toFieldType: '801000041' },
    { id: '800700017', fromFieldType: '801000023', toFieldType: '801000044' },
    { id: '800700016', fromFieldType: '801000024', toFieldType: '801000043' },
    { id: '800700018', fromFieldType: '801000024', toFieldType: '801000045' },
  ] as TerraformingDef[];
  const terrainBaseTypes = {
    '801000024': 801000023,
    '801000043': 801000041,
    '801000045': 801000044,
  };
  const field = { fieldType: 801000023, terrainTileId: '801000023' } as ColonyField;
  expect(getFieldTypeCandidates(field, terrainBaseTypes)).toEqual([801000023]);
  expect(getTerraformingOptionsForField(field, definitions, terrainBaseTypes).map(({ id }) => id))
    .toEqual(['800700015', '800700017']);
  expect(getTerraformingOptionsForField(
    { ...field, terrainTileId: '801000024' }, definitions, terrainBaseTypes,
  ).map(({ id }) => id)).toEqual(['800700016', '800700018']);
});
