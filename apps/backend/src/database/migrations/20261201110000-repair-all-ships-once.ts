import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One-time repair for the winter event: every ship that is not destroyed, being built or being
 * scrapped gets full hull, shields, EPS energy, battery, reactor fuel and warpdrive; all modules and
 * runtime systems are back at 100 % integrity.
 */
const ACTIVE = `"status" NOT IN ('DESTROYED', 'UNDER_CONSTRUCTION', 'UNDER_SCRAPPING')`;

export class RepairAllShipsOnce20261201110000 implements MigrationInterface {
  name = 'RepairAllShipsOnce20261201110000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      UPDATE "spacecraft" SET
        "hull" = GREATEST("hull", "hullMax"),
        "shields" = GREATEST("shields", "shieldsMax"),
        "energy" = GREATEST("energy", "energyMax"),
        "battery" = GREATEST("battery", "batteryMax"),
        "reactorFuel" = GREATEST("reactorFuel", "reactorFuelMax"),
        "warpdrive" = GREATEST("warpdrive", "warpdriveMax")
      WHERE ${ACTIVE}
    `);
    await runner.query(`
      UPDATE "spacecraft_modules" m SET "integrity" = 100
      FROM "spacecraft" s
      WHERE s."id" = m."spacecraftId" AND m."integrity" < 100 AND s.${ACTIVE}
    `);
    await runner.query(`
      UPDATE "spacecraft" SET "runtimeSystems" = (
        SELECT jsonb_object_agg(
          key,
          CASE WHEN jsonb_typeof(value) = 'object' AND value ? 'integrity'
               THEN jsonb_set(value, '{integrity}', '100') ELSE value END
        )
        FROM jsonb_each("runtimeSystems")
      )
      WHERE ${ACTIVE} AND jsonb_typeof("runtimeSystems") = 'object' AND "runtimeSystems" <> '{}'::jsonb
    `);
  }

  async down(): Promise<void> {
    // One-time data repair; the previous values are not kept.
  }
}
