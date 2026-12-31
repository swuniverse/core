import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Load in percent of the reactor output at the standard level. Armour, reactors and power distributors need none. */
const LOAD: Record<string, number> = {
  'Standard-Deflektorschild': 20,
  'Verstärkter Deflektorschild': 25,
  'Militär-Deflektorschild': 30,
  'Leichter Turbolaser': 15,
  'Schwerer Turbolaser': 20,
  'Ionenkanone': 25,
  'Protonentorpedo-Werfer': 15,
  'Mehrfach-Torpedorampe': 20,
  'Imperiale Torpedorampe': 20,
  'Sublicht-Ionenantrieb': 10,
  'Imperialer Zwillings-Ionenantrieb': 20,
  'Standard-Hyperantrieb': 10,
  'Allianz-Hyperantrieb': 20,
  'Sensorphalanx': 5,
  'Astromechdroide': 5,
  'Schiffshangar': 5,
  'Crewtransport-Modul': 5,
  'Torpedotransportmodul': 5,
  'Kolonisierungssphäre': 10,
  'Matrixsensoren': 10,
  'Subraumfeldsensoren': 10,
  'Gravitationswellenscanner': 10,
  'Astrometrie-Labor': 10,
  'Hyperraum-Spule': 10,
  'Hyperantriebs-Notladegerät': 10,
  'Ressourcen-Kollektor': 10,
  'Molekular-Raffinerie': 15,
  'Tarnvorrichtung': 35,
};

/** Crew of the standard fit so far; corvettes needed nobody and get a crew. */
const CREW: Array<[condition: string, crew: number]> = [
  [`category = 'CORVETTE'`, 8],
  [`category = 'FRIGATE'`, 18],
  [`category = 'DESTROYER'`, 27],
  [`category = 'CRUISER'`, 44],
  [`category = 'FREIGHTER' AND role = 'MULTI'`, 8],
];

/**
 * The reactor limits what fits into a ship, and the crew depends on the class alone. Built ships keep the crew they
 * need today; wrecks, droid ships, fighters and freighters already have the crew of their class.
 */
export class ReactorLoadAndClassCrew1800518400000 implements MigrationInterface {
  name = 'ReactorLoadAndClassCrew1800518400000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE module_public_values ADD COLUMN "reactorLoad" integer`);
    for (const [name, load] of Object.entries(LOAD))
      await q.query(`UPDATE module_public_values SET "reactorLoad" = $2 WHERE name = $1`, [name, load]);
    for (const [condition, crew] of CREW)
      await q.query(
        `UPDATE ship_class_defs SET "crewMin" = $1, "crewMax" = GREATEST("crewMax", $1) WHERE "buildMode" = 'MODULE' AND ${condition}`,
        [crew],
      );
    // A fresh install runs all migrations in one transaction. Flush deferred
    // catalog checks before changing the table, then restore deferred checks.
    await q.query(`SET CONSTRAINTS ALL IMMEDIATE`);
    await q.query(`ALTER TABLE ship_class_defs DROP COLUMN "baseModuleCrew"`);
    await q.query(`SET CONSTRAINTS ALL DEFERRED`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE ship_class_defs ADD COLUMN "baseModuleCrew" integer`);
    await q.query(`UPDATE ship_class_defs SET "baseModuleCrew" = 8 WHERE category = 'CORVETTE'`);
    await q.query(
      `UPDATE ship_class_defs SET "baseModuleCrew" = CASE WHEN "sizeClass" = 2 THEN 7 ELSE 1 END
        WHERE category = 'FREIGHTER' AND role = 'FREIGHTER' AND "sizeClass" IN (0, 2)`,
    );
    await q.query(`UPDATE ship_class_defs SET "baseModuleCrew" = 1 WHERE category = 'FIGHTER' AND role = 'SHUTTLE'`);
    for (const [condition, crew] of [
      [CREW[0][0], 0], [CREW[1][0], 1], [CREW[2][0], 0], [CREW[3][0], 10], [CREW[4][0], 1],
    ] as const)
      await q.query(`UPDATE ship_class_defs SET "crewMin" = $1 WHERE "buildMode" = 'MODULE' AND ${condition}`, [crew]);
    await q.query(`ALTER TABLE module_public_values DROP COLUMN "reactorLoad"`);
  }
}
