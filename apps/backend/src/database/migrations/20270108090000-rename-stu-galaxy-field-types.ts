import type { MigrationInterface, QueryRunner } from 'typeorm';

const RENAMES: Array<[id: number, name: string, stuName: string]> = [
  [100, 'sehr dünner Hypermaterie-Nebel', 'sehr dünner Deuterium-Nebel'],
  [101, 'dünner Hypermaterie-Nebel', 'dünner Deuterium-Nebel'],
  [102, 'Hypermaterie-Nebel', 'Deuterium-Nebel'],
  [103, 'Dichter Hypermaterie-Nebel', 'Dichter Deuterium-Nebel'],
  [104, 'Undurchdringlicher Hypermaterie-Nebel', 'Undurchdringlicher Deuterium-Nebel'],
];
/** Metreongas nebulae and the Star Trek faction trade posts; no map field uses them. */
export const UNUSED_STU_FIELD_TYPES = [110, 111, 112, 113, 114, 9001, 9002, 9003, 9004, 9005];

/** Star map field types still carried STU names; ids and keys stay because the nebula generator uses family 100. */
export class RenameStuGalaxyFieldTypes1799398800000 implements MigrationInterface {
  name = 'RenameStuGalaxyFieldTypes1799398800000';

  async up(runner: QueryRunner): Promise<void> {
    for (const [id, name] of RENAMES)
      await runner.query('UPDATE "galaxy_field_types" SET "name" = $2 WHERE "id" = $1', [id, name]);
    // Types still placed on a map are kept; both field tables reference the type by foreign key.
    await runner.query(
      `DELETE FROM "galaxy_field_types" t
        WHERE t."id" = ANY($1)
          AND NOT EXISTS (SELECT 1 FROM "galaxy_fields" g WHERE g."fieldTypeId" = t."id")
          AND NOT EXISTS (SELECT 1 FROM "system_fields" s WHERE s."fieldTypeId" = t."id")`,
      [UNUSED_STU_FIELD_TYPES],
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    // The removed STU types are not restored: they had no use in SWU.
    for (const [id, , stuName] of RENAMES)
      await runner.query('UPDATE "galaxy_field_types" SET "name" = $2 WHERE "id" = $1', [id, stuName]);
  }
}
