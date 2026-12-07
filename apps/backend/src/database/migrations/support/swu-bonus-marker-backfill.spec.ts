import { CelestialObjectType } from '../../../modules/starmap/entities/celestial-object.entity';
import {
  findArchetypeBySwuClassId,
  foundSwuColony,
} from '../../../modules/starmap/generator/swu-archetype-registry';
import {
  computeBonusMarkerBackfill,
  loadMigrationFieldCategories,
  type BackfillColony,
  type BackfillField,
} from './swu-bonus-marker-backfill';

process.chdir(`${__dirname}/../../../../../..`);
const classify = loadMigrationFieldCategories();

/** Arktisch, Zone 3 - erzeugt mit diesem Seed einen FERTILE-Marker. */
const colony: BackfillColony = {
  userId: 1,
  celestialObjectId: 1602,
  swuZoneSlot: 3,
  object: {
    name: 'Tatooine I',
    objectType: CelestialObjectType.PLANET,
    swuRotation: 'rotating',
    swuRing: false,
    classId: 90100,
  },
};

function foundedFields(orbitFields = 20): {
  fields: BackfillField[];
  markers: ReturnType<typeof foundSwuColony>['bonusMarkers'];
  surfaceWidth: number;
} {
  const founded = foundSwuColony(
    findArchetypeBySwuClassId(90100)!,
    'rotating',
    'base',
    3,
    'colony-1-1602',
    classify,
  );
  const fields: BackfillField[] = [];
  let index = orbitFields;
  for (const [layer, grid] of [
    ['SURFACE', founded.surface],
    ['UNDERGROUND', founded.untergrund],
  ] as const) {
    for (const row of grid) {
      for (const tile of row) {
        fields.push({ id: 1000 + index, fieldIndex: index, layer, terrainTileId: tile });
        index += 1;
      }
    }
  }
  return {
    fields,
    markers: founded.bonusMarkers,
    surfaceWidth: founded.surface[0].length,
  };
}

describe('computeBonusMarkerBackfill', () => {
  it('restores the markers the founding would have placed', () => {
    const { fields, markers, surfaceWidth } = foundedFields();
    expect(markers.map((m) => m.type)).toEqual(['FERTILE']);

    const updates = computeBonusMarkerBackfill(colony, fields, classify);

    const surface = fields.filter((f) => f.layer === 'SURFACE');
    expect(updates).toEqual(
      markers.map((m) => ({
        fieldId: surface[m.y * surfaceWidth + m.x].id,
        marker: m.type,
      })),
    );
  });

  it('does not depend on the orbit width', () => {
    const narrow = foundedFields(14);
    const wide = foundedFields(20);
    const pos = (data: typeof narrow) =>
      computeBonusMarkerBackfill(colony, data.fields, classify).map(
        (u) => data.fields.find((f) => f.id === u.fieldId)!.fieldIndex - (data === narrow ? 14 : 20),
      );
    expect(pos(narrow)).toEqual(pos(wide));
  });

  it('skips a marker whose field no longer carries a fitting tile', () => {
    const { fields } = foundedFields();
    const [update] = computeBonusMarkerBackfill(colony, fields, classify);
    const changed = fields.map((f) =>
      f.id === update.fieldId ? { ...f, terrainTileId: 'XXXX' } : f,
    );

    expect(
      computeBonusMarkerBackfill(colony, changed, classify).map((u) => u.fieldId),
    ).not.toContain(update.fieldId);
  });

  it('leaves the colony alone when the stored grid no longer matches', () => {
    const { fields } = foundedFields();
    expect(computeBonusMarkerBackfill(colony, fields.slice(1), classify)).toEqual([]);
  });

  it('ignores colonies without a known archetype', () => {
    const { fields } = foundedFields();
    expect(
      computeBonusMarkerBackfill(
        { ...colony, object: { ...colony.object, classId: 1 } },
        fields,
        classify,
      ),
    ).toEqual([]);
  });
});
