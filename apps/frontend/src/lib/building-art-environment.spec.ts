import {
  classifyBuildingArtEnvironment,
  type BuildingArtContext,
} from './building-art-environment';

function context(
  updates: Partial<BuildingArtContext> = {},
): BuildingArtContext {
  return {
    terrainTileId: null,
    fieldType: null,
    layer: null,
    ...updates,
  };
}

describe('classifyBuildingArtEnvironment', () => {
  const legacyOrbitFieldTypes = [
    801000266, 801000267, 801000270, 801000272, 801000280, 801000282, 801000290, 801000299, 801000300, 801000301, 801000302,
  ];

  it('prioritizes orbit layers and orbit tile codes', () => {
    expect(
      classifyBuildingArtEnvironment(
        context({ layer: 'ORBIT', terrainTileId: 'A410' }),
      ),
    ).toBe('orbit');
    expect(
      classifyBuildingArtEnvironment(context({ terrainTileId: 'OO10' })),
    ).toBe('orbit');
    expect(
      classifyBuildingArtEnvironment(context({ terrainTileId: 'OU4E' })),
    ).toBe('orbit');
  });

  it.each([
    'A410',
    'A430',
    'A436',
    'A520',
    'A530',
    'C410',
    'C430',
    'C436',
    'E430',
    'E433',
    'E434',
    'E436',
    'B310',
    'C310',
    'C350',
    'D310',
    'E310',
    'E313',
  ])('classifies wet tile %s as water', (terrainTileId) => {
    expect(
      classifyBuildingArtEnvironment(
        context({ terrainTileId, fieldType: 801000001 }),
      ),
    ).toBe('water');
  });

  it('keeps deep water, snow, ice, geysers and drained tiles explicit', () => {
    expect(
      classifyBuildingArtEnvironment(context({ terrainTileId: 'U401' })),
    ).toBe('deepwater');

    for (const terrainTileId of [
      'U501',
      'A540',
      'A541',
      'B140',
      'B320',
      'B315',
      'C355',
      'D315',
      'A437',
      'A438',
    ]) {
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId, fieldType: 801000019 }),
        ),
      ).toBe('default');
    }
  });

  it('uses SWU codes before numeric legacy field types', () => {
    expect(
      classifyBuildingArtEnvironment(
        context({ terrainTileId: 'A540', fieldType: 801000019 }),
      ),
    ).toBe('default');
    expect(
      classifyBuildingArtEnvironment(
        context({ terrainTileId: 'UNKNOWN', fieldType: 801000012 }),
      ),
    ).toBe('default');
  });

  it.each([801000012, 801000017, 801000019, 801000023, 801000025, 801000029, 801000037, 801000044])(
    'classifies legacy water field type %i',
    (fieldType) => {
      expect(classifyBuildingArtEnvironment(context({ fieldType }))).toBe(
        'water',
      );
    },
  );

  it('normalizes legacy bonus types and limits numeric orbit types', () => {
    expect(classifyBuildingArtEnvironment(context({ fieldType: 12103 }))).toBe(
      'default',
    );
    expect(
      classifyBuildingArtEnvironment(context({ terrainTileId: '801000003' })),
    ).toBe('default');
    expect(classifyBuildingArtEnvironment(context({ fieldType: 801000285 }))).toBe(
      'default',
    );
    expect(classifyBuildingArtEnvironment(context({ fieldType: 801000286 }))).toBe(
      'default',
    );
  });

  it.each(legacyOrbitFieldTypes)(
    'classifies canonical legacy orbit field type %i',
    (fieldType) => {
      expect(classifyBuildingArtEnvironment(context({ fieldType }))).toBe(
        'orbit',
      );
    },
  );

  it.each(legacyOrbitFieldTypes)(
    'classifies numeric terrain tile string %i as orbit',
    (fieldType) => {
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: String(fieldType), fieldType: null }),
        ),
      ).toBe('orbit');
    },
  );

  it.each(legacyOrbitFieldTypes)(
    'classifies numeric terrain tile number %i as orbit',
    (fieldType) => {
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: fieldType, fieldType: null }),
        ),
      ).toBe('orbit');
    },
  );

  it.each(legacyOrbitFieldTypes)(
    'does not infer orbit from an unregistered derived identity for type %i',
    (fieldType) => {
      const bonusFieldType = fieldType * 100 + 3;
      expect(
        classifyBuildingArtEnvironment(context({ fieldType: bonusFieldType })),
      ).toBe('default');
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: String(bonusFieldType), fieldType: null }),
        ),
      ).toBe('default');
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: bonusFieldType, fieldType: null }),
        ),
      ).toBe('default');
    },
  );

  it.each([801000283, 801000297, 801000285, 801000286])(
    'keeps legacy surface type %i on land',
    (fieldType) => {
      expect(classifyBuildingArtEnvironment(context({ fieldType }))).toBe(
        'default',
      );
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: String(fieldType), fieldType: null }),
        ),
      ).toBe('default');
    },
  );

  it('defaults when the tile and type data are missing', () => {
    expect(classifyBuildingArtEnvironment(context())).toBe('default');
  });
});
