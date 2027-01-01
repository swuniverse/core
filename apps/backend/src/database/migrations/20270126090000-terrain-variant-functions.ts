import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Buildings placed on other terrain (mountains, ice, ...) become a variant with its own id, and upgrades keep them on
 * variant ids. These variants never got the functions of their building: a spaceport there could not land ships, a
 * module factory could not build. The building itself always has the id before its variant.
 */
const VARIANTS = [
  800300452, 800300454, 800300456, 800300458, 800300460, 800300462, // module research
  800300504, 800300506, 800300508, 800300510, 800300512, 800300514, // landing pad, spaceport, starport
  800300516, 800300518, // supply depot
  800300520, 800300522, 800300524, 800300526, 800300528, 800300530, // module workshops
  800300532, 800300534, // torpedo factory
  800300540, 800300542, 800300544, 800300546, 800300548, 800300550, // module factories
  800300552, 800300554, 800300556, 800300558, 800300560, 800300562, // module complexes
  800300564, 800300566, // production hall
];

const ITEMS = '"catalog_buildings_buildingFunctions__items"';

export class TerrainVariantFunctions1800950400000 implements MigrationInterface {
  name = 'TerrainVariantFunctions1800950400000';

  async up(q: QueryRunner): Promise<void> {
    const added: Array<{ id: number }> = await q.query(
      `INSERT INTO building_functions (_key, _position, _parent, "_mapKey")
       SELECT format('["root","%s"]', v.id), (SELECT max(_position) FROM building_functions) + v.ord, base._parent, v.id
         FROM unnest($1::int[]) WITH ORDINALITY AS v(id, ord)
         JOIN building_defs d ON d.id = v.id
         JOIN building_functions base ON base."_mapKey" = v.id - 1
        WHERE NOT EXISTS (SELECT 1 FROM building_functions f WHERE f."_mapKey" = v.id)
       RETURNING "_mapKey" AS id`, [VARIANTS]);
    await q.query(
      `INSERT INTO ${ITEMS} (_key, _position, _parent, _value)
       SELECT jsonb_build_array(variant._key, item._position)::text, item._position, variant._key, item._value
         FROM building_functions variant
         JOIN building_functions base ON base."_mapKey" = variant."_mapKey" - 1
         JOIN ${ITEMS} item ON item._parent = base._key
        WHERE variant."_mapKey" = ANY($1)`, [added.map(({ id }) => id)]);
  }

  async down(q: QueryRunner): Promise<void> {
    // The items go with their row.
    await q.query('DELETE FROM building_functions WHERE "_mapKey" = ANY($1)', [VARIANTS]);
  }
}
