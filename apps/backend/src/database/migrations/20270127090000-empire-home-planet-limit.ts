import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Imperiale Grundlagenforschung */
const EMPIRE_BASE_RESEARCH = 800900028;
const LIMITS = '"catalog_research_technologies_colonyLimit"';

/**
 * The home planet counts against the planet limit. The Rebel base research raises that limit by one, the Empire one
 * never did, so Empire players always had one planet less. A planet limit already set in the catalog editor is kept.
 */
export class EmpireHomePlanetLimit1801036800000 implements MigrationInterface {
  name = 'EmpireHomePlanetLimit1801036800000';

  async up(q: QueryRunner): Promise<void> {
    const [tech]: Array<{ key: string; position: number; hasPlanet: boolean }> = await q.query(
      `SELECT t._key AS key,
              (SELECT COALESCE(max(l._position) + 1, 0) FROM ${LIMITS} l WHERE l._parent = t._key) AS position,
              EXISTS (SELECT 1 FROM ${LIMITS} l WHERE l._parent = t._key AND l.type = 'planet') AS "hasPlanet"
         FROM tech_defs t WHERE t.id = $1`, [EMPIRE_BASE_RESEARCH]);
    if (!tech || tech.hasPlanet) return;
    await q.query(
      `INSERT INTO ${LIMITS} (_key, _position, _parent, type, amount) VALUES ($1, $2, $3, 'planet', 1)`,
      [JSON.stringify([tech.key, tech.position]), tech.position, tech.key]);
    await q.query('UPDATE tech_defs SET "colonyLimit_present" = true WHERE id = $1', [EMPIRE_BASE_RESEARCH]);
  }

  async down(): Promise<void> {
    // Nothing to undo: a limit added here cannot be told apart from one set in the catalog editor.
  }
}
