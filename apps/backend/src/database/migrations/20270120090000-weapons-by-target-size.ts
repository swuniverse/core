import type { MigrationInterface, QueryRunner } from 'typeorm';

const ION = 'Ionenkanone';
const HEAVY = 'Schwerer Turbolaser';
const DOONIUM = 800000276;
const PLASTIC = 800000343;
const DURASTEEL = 800000284;
const TIBANNA = 800000338;
const SUPERCONDUCTOR = 800000341;

/** Goods 800000401 to 800000406, one per level (397 was used by an older catalog); the costs follow the heavy turbolaser, the electronics become superconductors. */
const FIRST_ION_ID = 800000401;
const ION_COSTS: Array<Array<[number, number]>> = [
  [[DOONIUM, 20], [PLASTIC, 20], [DURASTEEL, 15]],
  [[DOONIUM, 30], [PLASTIC, 30], [DURASTEEL, 25]],
  [[DOONIUM, 50], [PLASTIC, 50], [DURASTEEL, 40], [SUPERCONDUCTOR, 10]],
  [[DOONIUM, 75], [PLASTIC, 75], [DURASTEEL, 55], [SUPERCONDUCTOR, 40]],
  [[DOONIUM, 100], [PLASTIC, 100], [DURASTEEL, 70], [TIBANNA, 30], [SUPERCONDUCTOR, 90]],
  [[DOONIUM, 130], [PLASTIC, 130], [DURASTEEL, 95], [TIBANNA, 35], [SUPERCONDUCTOR, 130]],
];

/**
 * Hit chance of larger ships against fighters, in percent of the normal chance. Torpedoes keep theirs: without an
 * anti-fighter launcher, simulated fighter groups would beat every larger ship.
 */
const FIGHTER_HIT_FACTOR: Record<string, number> = { 'Leichter Turbolaser': 150, [HEAVY]: 50 };

/**
 * Weapons get a target size: light guns hit fighters, heavy guns hit large ships. The ion cannon is
 * new: strong against shields, weak against the hull, and it can knock out a system (combat formulas, ion_effects).
 */
export class WeaponsByTargetSize1800432000000 implements MigrationInterface {
  name = 'WeaponsByTargetSize1800432000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE module_secret_values ADD COLUMN "fighterHitFactor" integer, ADD COLUMN "shieldDamageFactor" integer, ADD COLUMN "hullDamageFactor" integer`,
    );
    for (const [name, factor] of Object.entries(FIGHTER_HIT_FACTOR))
      await q.query(`UPDATE module_secret_values SET "fighterHitFactor" = $2 WHERE name = $1`, [name, factor]);
    await q.query(`UPDATE module_secret_values SET "baseDamage" = 20 WHERE name = $1`, [HEAVY]);

    await q.query(
      `INSERT INTO module_defs (name, description, category, "maxLevel", "fileKey", "sortOrder")
       SELECT $1, 'Ionenwaffe gegen Schilde. Treffer können ein Schiffssystem lahmlegen, richten an der Hülle aber wenig aus.',
         category, "maxLevel", "fileKey", (SELECT max("sortOrder") + 1 FROM module_defs m WHERE m."fileKey" = h."fileKey")
       FROM module_defs h WHERE name = $2`,
      [ION, HEAVY],
    );
    for (const table of ['module_public_values', 'module_costs', 'module_research_labels'])
      await this.copy(q, table, 'name', HEAVY, { name: ION });
    await this.copy(q, 'module_secret_values', 'name', HEAVY, {
      name: ION, baseDamage: 18, fighterHitFactor: 60, shieldDamageFactor: 180, hullDamageFactor: 35,
    });

    for (const [index, costs] of ION_COSTS.entries()) {
      const level = index + 1;
      const id = FIRST_ION_ID + index;
      const title = `${ION} (Klasse ${level})`;
      const itemKey = `module.weapons.ionenkanone-k${level}`;
      // Templates: the heavy gun for the good and the yard values, the neutral launcher for the research of both factions.
      const gunId = 800000174 + level;
      const launcher = `module.weapons.mehrfach-torpedorampe-k${level}`;
      await this.copy(q, 'commodity_defs', 'id', gunId, {
        _key: `["root",[${id}]]`, _position: { sql: '(SELECT max(_position) + 1 FROM commodity_defs)' },
        id, name: title, nameShort: 'ION', description: title, sort: 11740 + level,
      });
      await this.copy(q, 'fabrication_outputs', 'outputCommodityId', gunId, { outputCommodityId: id });
      await this.copy(q, 'module_stats', 'outputCommodityId', gunId, {
        outputCommodityId: id, factionId: null, sortOrder: { sql: '(SELECT max("sortOrder") + 1 FROM module_stats)' },
      });
      await this.copy(q, 'fabrication_items', 'itemKey', launcher, {
        itemKey, displayName: title, outputCommodityId: id, moduleType: ION,
        sortOrder: { sql: '(SELECT max("sortOrder") + 1 FROM fabrication_items)' },
      });
      for (const table of ['fabrication_item_options', 'fabrication_item_functions', 'fabrication_item_research_requirements'])
        await this.copy(q, table, 'itemKey', launcher, { itemKey });
      for (const [position, [good, amount]] of costs.entries())
        await q.query(
          `INSERT INTO fabrication_item_costs ("itemKey", position, "commodityId", amount)
           SELECT "itemKey", $2::int, $3::int, $4::int FROM fabrication_items WHERE "itemKey" = $1`,
          [itemKey, position, good, amount],
        );
      await q.query(
        `INSERT INTO catalog_translations (locale, source, text) VALUES ('en', $1, $2) ON CONFLICT DO NOTHING`,
        [title, `Ion Cannon (Class ${level})`],
      );
    }
    for (const [source, text] of [
      [ION, 'Ion Cannon'],
      [
        'Ionenwaffe gegen Schilde. Treffer können ein Schiffssystem lahmlegen, richten an der Hülle aber wenig aus.',
        'Ion weapon against shields. Hits can knock out a ship system but do little damage to the hull.',
      ],
    ])
      await q.query(`INSERT INTO catalog_translations (locale, source, text) VALUES ('en', $1, $2) ON CONFLICT DO NOTHING`, [source, text]);
  }

  async down(): Promise<void> {
    // Irreversible: players may own ion cannons and have fitted them.
  }

  /** Copies the rows of a template with some columns replaced; nothing happens without the template (empty catalog). */
  private async copy(
    q: QueryRunner,
    table: string,
    key: string,
    template: string | number,
    values: Record<string, string | number | null | { sql: string }>,
  ): Promise<void> {
    const columns: Array<{ name: string }> = await q.query(
      `SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position`,
      [table],
    );
    const parameters: Array<string | number | null> = [template];
    const selected = columns.map(({ name }) => {
      if (!(name in values)) return `t."${name}"`;
      const value = values[name];
      if (value !== null && typeof value === 'object') return value.sql;
      parameters.push(value);
      return typeof value === 'string' ? `$${parameters.length}::text` : `$${parameters.length}::int`;
    });
    await q.query(
      `INSERT INTO "${table}" (${columns.map(({ name }) => `"${name}"`).join(', ')})
       SELECT ${selected.join(', ')} FROM "${table}" t WHERE t."${key}" = $1`,
      parameters,
    );
  }
}
