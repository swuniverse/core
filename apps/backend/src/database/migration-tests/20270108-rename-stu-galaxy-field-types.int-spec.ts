import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { connectIntegrationDatabase } from '../../testing/integration/database';
import {
  RenameStuGalaxyFieldTypes1799398800000,
  UNUSED_STU_FIELD_TYPES,
} from '../migrations/20270108090000-rename-stu-galaxy-field-types';

describe('rename STU galaxy field types migration (PostgreSQL)', () => {
  let source: DataSource;
  const migration = new RenameStuGalaxyFieldTypes1799398800000();

  beforeAll(async () => {
    source = await connectIntegrationDatabase();
  });
  afterAll(async () => {
    await source?.destroy();
  });

  it('renames the deuterium nebulae and removes only unused STU types', async () => {
    const runner = source.createQueryRunner();
    await runner.startTransaction();
    try {
      // galaxy_field_types is preserved between tests: rebuild the pre-migration state inside a rolled-back transaction.
      await migration.down(runner);
      await runner.query(`DELETE FROM galaxy_field_types WHERE id = ANY($1)`, [UNUSED_STU_FIELD_TYPES]);
      for (const id of [110, 9001])
        await runner.query(
          `INSERT INTO galaxy_field_types
           SELECT (jsonb_populate_record(t, jsonb_build_object('id', $1::int, 'key', 'stu_' || $1::text, 'name', 'STU ' || $1::text))).*
             FROM galaxy_field_types t WHERE t.id = 102`,
          [id],
        );
      const [layer] = await runner.query(`INSERT INTO layers (name, width, height, "isHidden") VALUES ('STU', 5, 5, false) RETURNING id`);
      await runner.query(`INSERT INTO galaxy_fields ("layerId", cx, cy, "fieldTypeId") VALUES ($1, 1, 1, 9001)`, [layer.id]);

      await migration.up(runner);

      const rows: Array<{ id: number; name: string }> = await runner.query(
        `SELECT id, name FROM galaxy_field_types WHERE id IN (100, 102, 104, 110, 9001) ORDER BY id`,
      );
      expect(rows).toEqual([
        { id: 100, name: 'sehr dünner Hypermaterie-Nebel' },
        { id: 102, name: 'Hypermaterie-Nebel' },
        { id: 104, name: 'Undurchdringlicher Hypermaterie-Nebel' },
        { id: 9001, name: 'STU 9001' }, // still placed on the map
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
