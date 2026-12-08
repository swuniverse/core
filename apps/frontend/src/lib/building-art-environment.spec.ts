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
    900, 901, 903, 905, 913, 915, 931, 948, 961, 962, 963,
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
        context({ terrainTileId, fieldType: 101 }),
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
          context({ terrainTileId, fieldType: 201 }),
        ),
      ).toBe('default');
    }
  });

  it('uses SWU codes before numeric legacy field types', () => {
    expect(
      classifyBuildingArtEnvironment(
        context({ terrainTileId: 'A540', fieldType: 201 }),
      ),
    ).toBe('default');
    expect(
      classifyBuildingArtEnvironment(
        context({ terrainTileId: 'UNKNOWN', fieldType: 121 }),
      ),
    ).toBe('default');
  });

  it.each([121, 126, 201, 210, 211, 212, 222, 232])(
    'classifies legacy water field type %i',
    (fieldType) => {
      expect(classifyBuildingArtEnvironment(context({ fieldType }))).toBe(
        'water',
      );
    },
  );

  it('normalizes legacy bonus types and limits numeric orbit types', () => {
    expect(classifyBuildingArtEnvironment(context({ fieldType: 12103 }))).toBe(
      'water',
    );
    expect(
      classifyBuildingArtEnvironment(context({ terrainTileId: '10103' })),
    ).toBe('default');
    expect(classifyBuildingArtEnvironment(context({ fieldType: 919 }))).toBe(
      'default',
    );
    expect(classifyBuildingArtEnvironment(context({ fieldType: 920 }))).toBe(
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
    'normalizes bonus orbit field type %i',
    (fieldType) => {
      const bonusFieldType = fieldType * 100 + 3;
      expect(
        classifyBuildingArtEnvironment(context({ fieldType: bonusFieldType })),
      ).toBe('orbit');
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: String(bonusFieldType), fieldType: null }),
        ),
      ).toBe('orbit');
      expect(
        classifyBuildingArtEnvironment(
          context({ terrainTileId: bonusFieldType, fieldType: null }),
        ),
      ).toBe('orbit');
    },
  );

  it.each([916, 946, 919, 920])(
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
