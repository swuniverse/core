import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Ships in a hangar follow their carrier: whenever a ship's location changes, everything it carries moves along
 * (nested hangars recurse through the trigger). Otherwise a carried ship stays at the field where it was taken in
 * and shows up there as a stale contact.
 */
export class SyncCarriedShipLocation20261212100000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE FUNCTION sync_carried_ship_location() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE spacecraft SET "locationId" = NEW."locationId"
          WHERE "carriedById" = NEW.id AND "locationId" IS DISTINCT FROM NEW."locationId";
        RETURN NULL;
      END $$`);
    await q.query(`CREATE TRIGGER "TR_sync_carried_ship_location" AFTER UPDATE OF "locationId" ON spacecraft
      FOR EACH ROW WHEN (OLD."locationId" IS DISTINCT FROM NEW."locationId")
      EXECUTE FUNCTION sync_carried_ship_location()`);
    // A ship taken into a hangar sits where its carrier is.
    await q.query(`CREATE FUNCTION place_carried_ship_at_carrier() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."carriedById" IS NOT NULL THEN
          SELECT "locationId" INTO NEW."locationId" FROM spacecraft WHERE id = NEW."carriedById";
        END IF;
        RETURN NEW;
      END $$`);
    await q.query(`CREATE TRIGGER "TR_place_carried_ship_at_carrier" BEFORE UPDATE OF "carriedById" ON spacecraft
      FOR EACH ROW WHEN (NEW."carriedById" IS NOT NULL AND OLD."carriedById" IS DISTINCT FROM NEW."carriedById")
      EXECUTE FUNCTION place_carried_ship_at_carrier()`);
    // Existing carried ships: take the location of the outermost carrier.
    await q.query(`WITH RECURSIVE chain AS (
        SELECT id, "carriedById" AS carrier FROM spacecraft WHERE "carriedById" IS NOT NULL
        UNION ALL
        SELECT chain.id, parent."carriedById" FROM chain JOIN spacecraft parent ON parent.id = chain.carrier
          WHERE parent."carriedById" IS NOT NULL
      ), top AS (
        SELECT DISTINCT ON (chain.id) chain.id, outer_ship."locationId"
          FROM chain JOIN spacecraft outer_ship ON outer_ship.id = chain.carrier
          WHERE outer_ship."carriedById" IS NULL
      )
      UPDATE spacecraft SET "locationId" = top."locationId" FROM top
        WHERE spacecraft.id = top.id AND spacecraft."locationId" IS DISTINCT FROM top."locationId"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TRIGGER "TR_place_carried_ship_at_carrier" ON spacecraft');
    await q.query('DROP FUNCTION place_carried_ship_at_carrier()');
    await q.query('DROP TRIGGER "TR_sync_carried_ship_location" ON spacecraft');
    await q.query('DROP FUNCTION sync_carried_ship_location()');
  }
}
