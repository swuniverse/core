import type { MigrationInterface, QueryRunner } from 'typeorm';

const DOONIUM = 800000276, PLASTIC = 800000343, ELECTRONICS = 800000374, HYPERMATTER = 800000353, DURASTEEL = 800000284;
const HULL = 800000010, EMPIRE_HULL = 800000150, SHIELD = 800000033, EPS = 800000062, ION_DRIVE = 800000072, TWIN_ION_DRIVE = 800000080;
const REACTOR = 800000086, SENSORS = 800000098, ASTROMECH = 800000200, HYPERDRIVE = 800000134;
const LIGHT_GUN = 800000110, HEAVY_GUN = 800000181, TORPEDO_LAUNCHER = 800000122, TORPEDO_RAMP = 800000193;

type Build = { costs: Array<[commodityId: number, amount: number]>; energy: number; torpedoes: number; modules: number[] };

const costs = (doonium: number, plastic: number, electronics: number, hypermatter: number, durasteel: number): Build['costs'] => [
  [DOONIUM, doonium], [PLASTIC, plastic], [ELECTRONICS, electronics], [HYPERMATTER, hypermatter], [DURASTEEL, durasteel],
];

/** An X-Wing costs 210/138/3/35/105 and 90 energy: the TIE Fighter half of it, the Interceptor 55 %, the bomber 85 %. */
const TIES: Record<string, Build> = {
  EMPIRE_FIGHTER_TIE_LN: {
    costs: costs(105, 69, 1, 17, 52), energy: 45, torpedoes: 0,
    modules: [HULL, EPS, TWIN_ION_DRIVE, REACTOR, SENSORS, ASTROMECH, LIGHT_GUN],
  },
  EMPIRE_FIGHTER_TIE_INTERCEPTOR: {
    costs: costs(115, 76, 2, 19, 58), energy: 50, torpedoes: 0,
    modules: [EMPIRE_HULL, EPS, TWIN_ION_DRIVE, REACTOR, SENSORS, ASTROMECH, HEAVY_GUN],
  },
  EMPIRE_FIGHTER_TIE_SA: {
    costs: costs(180, 117, 3, 30, 90), energy: 75, torpedoes: 10,
    modules: [HULL, EPS, ION_DRIVE, REACTOR, SENSORS, ASTROMECH, LIGHT_GUN, TORPEDO_RAMP],
  },
};

const designed = (hull: number, gun: number, launcher: number): number[] =>
  [hull, SHIELD, EPS, ION_DRIVE, REACTOR, SENSORS, ASTROMECH, HYPERDRIVE, gun, launcher];

/** Fits and prices before, for the way back. */
const BEFORE: Record<string, Build> = {
  EMPIRE_FIGHTER_TIE_LN: {
    costs: costs(205, 138, 3, 35, 110), energy: 90, torpedoes: 4,
    modules: designed(HULL, HEAVY_GUN, TORPEDO_LAUNCHER),
  },
  EMPIRE_FIGHTER_TIE_INTERCEPTOR: {
    costs: [[DOONIUM, 225], [ELECTRONICS, 8], [PLASTIC, 138], [HYPERMATTER, 35], [DURASTEEL, 110]], energy: 90, torpedoes: 2,
    modules: designed(EMPIRE_HULL, LIGHT_GUN, TORPEDO_LAUNCHER),
  },
  EMPIRE_FIGHTER_TIE_SA: {
    costs: costs(215, 148, 3, 35, 120), energy: 90, torpedoes: 10,
    modules: designed(HULL, LIGHT_GUN, TORPEDO_RAMP),
  },
};

async function apply(q: QueryRunner, builds: Record<string, Build>): Promise<void> {
  for (const [key, build] of Object.entries(builds)) {
    const known: unknown[] = await q.query(
      `UPDATE ship_class_hangar SET "buildEnergyCost" = $2, "defaultTorpedoAmount" = $3 WHERE "shipClassKey" = $1 RETURNING "shipClassKey"`,
      [key, build.energy, build.torpedoes],
    ).then(([rows]) => rows);
    if (!known.length) continue; // an empty catalog is filled from the snapshot
    await q.query(`DELETE FROM ship_class_hangar_costs WHERE "shipClassKey" = $1 AND phase = 'build'`, [key]);
    for (const [position, [commodityId, amount]] of build.costs.entries())
      await q.query(
        `INSERT INTO ship_class_hangar_costs ("shipClassKey", phase, position, "commodityId", amount) VALUES ($1, 'build', $2, $3, $4)`,
        [key, position, commodityId, amount],
      );
    await q.query(`DELETE FROM ship_class_hangar_modules WHERE "shipClassKey" = $1`, [key]);
    for (const [position, commodityId] of build.modules.entries())
      await q.query(
        `INSERT INTO ship_class_hangar_modules ("shipClassKey", position, "commodityId") VALUES ($1, $2, $3)`,
        [key, position, commodityId],
      );
  }
}

/**
 * TIEs are mass-produced: one fixed fit without shield and hyperdrive, cheap, built as hulls in the fighter hangar and
 * no longer designed module by module. Ships that fly today keep their modules.
 */
export class MassProducedTies1800604800000 implements MigrationInterface {
  name = 'MassProducedTies1800604800000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE ship_class_defs ADD COLUMN "massProduced" boolean NOT NULL DEFAULT false`);
    await q.query(`UPDATE ship_class_defs SET "massProduced" = true WHERE key = ANY($1)`, [Object.keys(TIES)]);
    await apply(q, TIES);
  }

  async down(q: QueryRunner): Promise<void> {
    await apply(q, BEFORE);
    await q.query(`ALTER TABLE ship_class_defs DROP COLUMN "massProduced"`);
  }
}
