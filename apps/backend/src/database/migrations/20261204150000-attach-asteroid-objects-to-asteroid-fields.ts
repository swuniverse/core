import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Asteroidenfelder (Feldtyp 701-703, im Karteneditor gemalt) hatten kein
 * Himmelsobjekt und waren deshalb nicht kolonisierbar. Ausserdem lagen auf
 * vier solchen Feldern Planeten/Monde.
 *
 * 1. Planeten/Monde auf Asteroidenfeldern bekommen wieder den Feldtyp 1 (leerer Raum; der Key ist je nach Umgebung weltraum_1 oder EMPTY_SPACE).
 * 2. Jedes Asteroidenfeld ohne Objekt bekommt ein kolonisierbares Asteroiden-Objekt
 *    (classId = Feldtyp 701/702/703) und wird damit verknuepft.
 */
export class AttachAsteroidObjectsToAsteroidFields20261204150000 implements MigrationInterface {
  name = 'AttachAsteroidObjectsToAsteroidFields20261204150000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `UPDATE "system_fields" sf
          SET "fieldTypeId" = space."id",
              "isPassable" = space."passable",
              "energyCost" = space."energyCost",
              "damage" = space."damage",
              "effects" = space."effects"
         FROM "galaxy_field_types" ft, "galaxy_field_types" space, "celestial_objects" o
        WHERE ft."id" = sf."fieldTypeId" AND ft."id" IN (701, 702, 703)
          AND space."id" = 1
          AND o."id" = sf."celestialObjectId" AND o."objectType" <> 3`,
    );

    const rows: Array<{ id: number; starSystemId: number; sx: number; sy: number; classId: number }> =
      await runner.query(
        `SELECT sf."id", sf."starSystemId", sf."sx", sf."sy", ft."id" AS "classId"
           FROM "system_fields" sf
           JOIN "galaxy_field_types" ft ON ft."id" = sf."fieldTypeId"
          WHERE ft."id" IN (701, 702, 703) AND sf."celestialObjectId" IS NULL
          ORDER BY sf."id"`,
      );
    for (const row of rows) {
      const [{ id }] = await runner.query(
        `INSERT INTO "celestial_objects" ("systemId", "objectType", "posX", "posY", "classId", "isColonizable")
         VALUES ($1, 3, $2, $3, $4, true) RETURNING "id"`,
        [row.starSystemId, row.sx, row.sy, row.classId],
      );
      await runner.query(`UPDATE "system_fields" SET "celestialObjectId" = $1 WHERE "id" = $2`, [id, row.id]);
    }
  }

  async down(): Promise<void> {
    // Die angelegten Objekte und der Feldtyp-Wechsel werden nicht zurueckgenommen.
  }
}
