import { MigrationInterface, QueryRunner } from 'typeorm';
import { loadFrozenGameData } from './support/frozen-game-data';
import { ANOMALY_MASS_BY_CLASS } from './support/ship-class-anomaly-mass';

/** Ship classes whose key changed; the rename keeps ids, so existing ships follow. */
const LEGACY_KEYS: Array<[string, string]> = [
  ['REBEL_FREIGHTER_YT', 'REBEL_FREIGHTER_HAWK'],
  ['EMPIRE_FREIGHTER_GOZANTI', 'EMPIRE_FREIGHTER_ZETA'],
  ['EMPIRE_FREIGHTER_IMPERIAL', 'EMPIRE_FREIGHTER_ETA'],
  ['EMPIRE_FREIGHTER_HEAVY', 'EMPIRE_FREIGHTER_MOSE'],
  ['REBEL_ESCORT_HAMMERHEAD', 'REBEL_CORVETTE_HAMMERHEAD'],
  ['REBEL_FRIGATE_PELTA', 'REBEL_CORVETTE_DEFENDER'],
  ['REBEL_SCOUT_HWK_290', 'REBEL_CORVETTE_BRAHATOK'],
  ['REBEL_CORVETTE_CR90', 'REBEL_FRIGATE_CR90'],
  ['REBEL_CRUISER_NEBULON_B', 'REBEL_FRIGATE_NEBULON_B'],
  ['EMPIRE_SCOUT_RAIDER', 'EMPIRE_CORVETTE_LISTENER'],
  ['REBEL_FIGHTER_A_WING', 'REBEL_FIGHTER_Y_WING'],
  ['REBEL_SHUTTLE_LAAT', 'REBEL_FIGHTER_B_WING'],
  ['REBEL_DESTROYER_DREADNOUGHT', 'REBEL_DESTROYER_MC40A'],
  ['EMPIRE_DESTROYER_PRAETOR', 'EMPIRE_DESTROYER_ARQUITENS'],
  ['EMPIRE_DESTROYER_INTERDICTOR', 'EMPIRE_DESTROYER_ARRESTOR'],
];

/**
 * sh-AUD-02c: rumps and ship classes move into the database (ADR-0010). Imports a versioned copy of the original catalog
 * and takes over what ShipClassService.seedDefaults did on every start: legacy key renames, retiring classes
 * outside the game data and the anomaly masses.
 */
export class ShipBuildingGameData20261221090000 implements MigrationInterface {
  name = 'ShipBuildingGameData1797843600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const docs = loadFrozenGameData('ship-building');
    await queryRunner.query(`
      CREATE TABLE "ship_rumps" (
        "stuRumpId" integer PRIMARY KEY,
        "sortOrder" integer,
        "stuName" varchar(128),
        "moduleLevel" integer,
        "baseCrew" integer,
        "maxCrew" integer,
        "baseEps" integer,
        "baseReactor" integer,
        "baseHull" integer,
        "baseShield" integer,
        "baseDamage" integer,
        "baseSensorRange" integer,
        "baseEvadeChance" integer,
        "baseHitChance" integer,
        "baseWarpdrive" integer,
        "specialSlots" integer,
        "epsCost" integer,
        "fullyLoadedStart" boolean NOT NULL DEFAULT false,
        "crewPositions" jsonb
      )`);
    await queryRunner.query(`
      CREATE TABLE "ship_rump_module_rules" (
        "stuRumpId" integer NOT NULL REFERENCES "ship_rumps"("stuRumpId") ON DELETE CASCADE,
        "moduleType" varchar(32) NOT NULL,
        "level" integer NOT NULL,
        "mandatory" integer NOT NULL,
        "min" integer NOT NULL,
        "max" integer NOT NULL,
        PRIMARY KEY ("stuRumpId", "moduleType")
      )`);
    await queryRunner.query(`
      CREATE TABLE "ship_class_slot_rules" (
        "category" varchar(64) PRIMARY KEY,
        "sortOrder" integer NOT NULL,
        "allowedBuildingFunctionIds" integer[] NOT NULL,
        "layoutKey" varchar(64) NOT NULL,
        "imageKey" varchar(64) NOT NULL,
        "moduleSlots" jsonb NOT NULL,
        "slots" jsonb NOT NULL
      )`);
    await queryRunner.query(`
      CREATE TABLE "ship_class_hangar" (
        "shipClassKey" varchar(64) PRIMARY KEY,
        "sortOrder" integer NOT NULL,
        "crewRequired" integer NOT NULL,
        "hangarCommodityId" integer NOT NULL,
        "displayName" varchar(255) NOT NULL,
        "airfieldFunctionId" integer NOT NULL,
        "startEnergyCost" integer NOT NULL,
        "startCosts" jsonb,
        "buildEnergyCost" integer NOT NULL,
        "buildCosts" jsonb NOT NULL,
        "defaultModuleCommodityIds" integer[] NOT NULL,
        "defaultTorpedoCommodityId" integer,
        "defaultTorpedoAmount" integer NOT NULL,
        "salvageOnly" boolean NOT NULL DEFAULT false
      )`);
    // Raw class values next to the stored effective crew (crewMin/crewMax, read by many services).
    // sortOrder NULL marks retired classes outside the game data.
    await queryRunner.query(`
      ALTER TABLE "ship_class_defs"
        ADD COLUMN "factionKey" varchar(64),
        ADD COLUMN "classCrewMin" integer,
        ADD COLUMN "classCrewMax" integer,
        ADD COLUMN "stuRumpId" integer REFERENCES "ship_rumps"("stuRumpId"),
        ADD COLUMN "hiddenInYard" boolean NOT NULL DEFAULT false,
        ADD COLUMN "fighterYardDesign" boolean NOT NULL DEFAULT false,
        ADD COLUMN "crewFromClass" boolean NOT NULL DEFAULT false,
        ADD COLUMN "baseModuleCrew" integer,
        ADD COLUMN "canTransportPopulation" boolean NOT NULL DEFAULT false,
        ADD COLUMN "allowedBuildingFunctionIds" integer[],
        ADD COLUMN "stationLocation" varchar(16),
        ADD COLUMN "stationBuildLimit" integer,
        ADD COLUMN "stationRequiredWorkbees" integer,
        ADD COLUMN "stationDockCapacity" integer,
        ADD COLUMN "sortOrder" integer,
        ALTER COLUMN "prestige" DROP NOT NULL`);
    await queryRunner.query(`
      CREATE TABLE "ship_class_build_costs" (
        "shipClassId" integer NOT NULL REFERENCES "ship_class_defs"("id") ON DELETE CASCADE,
        "position" integer NOT NULL,
        "commodityId" integer NOT NULL,
        "amount" integer NOT NULL,
        PRIMARY KEY ("shipClassId", "position")
      )`);

    // An old key that is a class again (e.g. after a line-up change) is never renamed.
    const current = new Set(docs.keys);
    for (const [oldKey, newKey] of LEGACY_KEYS) {
      if (current.has(oldKey)) continue;
      await queryRunner.query(
        `UPDATE "ship_class_defs" SET "key" = $2
          WHERE "key" = $1 AND NOT EXISTS (SELECT 1 FROM "ship_class_defs" WHERE "key" = $2)`,
        [oldKey, newKey],
      );
    }
    await docs.import(queryRunner);
    await queryRunner.query(
      `UPDATE "ship_class_defs" SET "isNpc" = true, "starterAllowed" = false WHERE "sortOrder" IS NULL`,
    );
    await queryRunner.query(
      `UPDATE "ship_class_defs" c SET "anomalyMass" = m.value::int FROM jsonb_each_text($1::jsonb) m WHERE c."key" = m.key`,
      [JSON.stringify(ANOMALY_MASS_BY_CLASS)],
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "ship_class_build_costs"`);
    await queryRunner.query(`UPDATE "ship_class_defs" SET "prestige" = 0 WHERE "prestige" IS NULL`);
    await queryRunner.query(`
      ALTER TABLE "ship_class_defs"
        ALTER COLUMN "prestige" SET NOT NULL,
        DROP COLUMN "factionKey", DROP COLUMN "classCrewMin", DROP COLUMN "classCrewMax", DROP COLUMN "stuRumpId",
        DROP COLUMN "hiddenInYard", DROP COLUMN "fighterYardDesign", DROP COLUMN "crewFromClass",
        DROP COLUMN "baseModuleCrew", DROP COLUMN "canTransportPopulation", DROP COLUMN "allowedBuildingFunctionIds",
        DROP COLUMN "stationLocation", DROP COLUMN "stationBuildLimit", DROP COLUMN "stationRequiredWorkbees",
        DROP COLUMN "stationDockCapacity", DROP COLUMN "sortOrder"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ship_class_hangar"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ship_class_slot_rules"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ship_rump_module_rules"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "ship_rumps"`);
  }
}
