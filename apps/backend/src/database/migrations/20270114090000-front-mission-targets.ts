import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Front missions get a concrete target, partial deliveries, the kind IDENTIFY and an Ansehen reward. */
export class FrontMissionTargets20270114090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      ALTER TABLE civil_war_mission
        ADD target_location_id integer REFERENCES space_locations(id) ON DELETE SET NULL,
        ADD target_ship_id integer REFERENCES spacecraft(id) ON DELETE SET NULL,
        ADD target_name text,
        ADD progress smallint NOT NULL DEFAULT 0 CHECK (progress >= 0),
        DROP CONSTRAINT civil_war_mission_kind_check,
        ADD CONSTRAINT civil_war_mission_kind_check CHECK (kind IN ('SCAN','IDENTIFY','SUPPLY'));
      CREATE INDEX civil_war_mission_target_ship ON civil_war_mission(target_ship_id)
        WHERE target_ship_id IS NOT NULL;
      -- Open missions from before have no target and can be accepted again.
      UPDATE civil_war_mission o SET cancelled_at=clock_timestamp()
        WHERE cancelled_at IS NULL
        AND NOT EXISTS (SELECT FROM civil_war_contribution WHERE execution_id=o.id);
      ALTER TABLE civil_war_contribution
        ADD target_name text,
        ADD prestige smallint NOT NULL DEFAULT 0,
        ADD takeover_bonus smallint NOT NULL DEFAULT 0,
        DROP CONSTRAINT civil_war_contribution_mission_check,
        DROP CONSTRAINT civil_war_contribution_check,
        ADD CONSTRAINT civil_war_contribution_mission_check CHECK (mission IN ('SCAN','IDENTIFY','SUPPLY')),
        ADD CONSTRAINT civil_war_contribution_check CHECK (after_score - before_score =
          (CASE faction WHEN 1 THEN 1 ELSE -1 END) * (CASE mission WHEN 'SUPPLY' THEN 3 ELSE 2 END));
    `);
  }

  async down(q: QueryRunner) {
    await q.query(`
      DELETE FROM civil_war_mission WHERE kind='IDENTIFY';
      DELETE FROM civil_war_contribution WHERE mission='IDENTIFY';
      ALTER TABLE civil_war_contribution
        DROP COLUMN target_name, DROP COLUMN prestige, DROP COLUMN takeover_bonus,
        DROP CONSTRAINT civil_war_contribution_mission_check,
        DROP CONSTRAINT civil_war_contribution_check,
        ADD CONSTRAINT civil_war_contribution_mission_check CHECK (mission IN ('SCAN','SUPPLY')),
        ADD CONSTRAINT civil_war_contribution_check CHECK (after_score - before_score =
          (CASE faction WHEN 1 THEN 1 ELSE -1 END) * (CASE mission WHEN 'SCAN' THEN 2 ELSE 3 END));
      ALTER TABLE civil_war_mission
        DROP COLUMN target_location_id, DROP COLUMN target_ship_id,
        DROP COLUMN target_name, DROP COLUMN progress,
        DROP CONSTRAINT civil_war_mission_kind_check,
        ADD CONSTRAINT civil_war_mission_kind_check CHECK (kind IN ('SCAN','SUPPLY'));
    `);
  }
}
