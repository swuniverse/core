import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CivilWarControl20270111090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      CREATE TABLE civil_war_front (
        system_id integer PRIMARY KEY REFERENCES star_systems(id) ON DELETE CASCADE,
        score smallint NOT NULL DEFAULT 0 CHECK (score BETWEEN -100 AND 100)
      );
      CREATE TABLE civil_war_contribution (
        id bigserial PRIMARY KEY,
        execution_id uuid NOT NULL UNIQUE,
        system_id integer NOT NULL REFERENCES civil_war_front(system_id) ON DELETE CASCADE,
        account_id integer NOT NULL,
        faction smallint NOT NULL CHECK (faction IN (1,2)),
        mission text NOT NULL CHECK (mission IN ('SCAN','SUPPLY')),
        game_day date NOT NULL,
        completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        before_score smallint NOT NULL CHECK (before_score BETWEEN -100 AND 100),
        after_score smallint NOT NULL CHECK (after_score BETWEEN -100 AND 100),
        before_status text NOT NULL, after_status text NOT NULL,
        UNIQUE (account_id,game_day,system_id,mission),
        CHECK (after_score - before_score =
          (CASE faction WHEN 1 THEN 1 ELSE -1 END) * (CASE mission WHEN 'SCAN' THEN 2 ELSE 3 END))
      );
      CREATE INDEX civil_war_daily ON civil_war_contribution(system_id,game_day,faction);
      CREATE VIEW civil_war_eligible AS
      SELECT s.id AS system_id FROM (VALUES
        ('Corellia',32,16),('Mygeeto',29,21),('Taris',26,27),
        ('Alderaan',20,29),('Malastare',18,36)
      ) AS pilot(name,x,y)
      JOIN star_systems s ON (s.name,s.cx,s.cy)=(pilot.name,pilot.x,pilot.y)
      JOIN layers a ON a.id=s."layerId" AND a."isDefault" AND NOT a."isNoobzone"
      JOIN galaxy_fields g ON g."starSystemId"=s.id AND g."layerId"=a.id AND g."isPassable"
      WHERE g."factionZone" IN ('CONTESTED','NEUTRAL') AND NOT EXISTS (
        SELECT 1 FROM trade_posts p JOIN space_locations l ON l.id=p."locationId"
        LEFT JOIN system_fields f ON f.id=l."systemFieldId"
        WHERE p."isNeutralPort" AND (l."galaxyFieldId"=g.id OR f."starSystemId"=s.id)
      );
      INSERT INTO civil_war_front(system_id) SELECT system_id FROM civil_war_eligible ON CONFLICT DO NOTHING;
    `);
  }
  async down(q: QueryRunner) {
    await q.query('DROP VIEW civil_war_eligible; DROP TABLE civil_war_contribution, civil_war_front');
  }
}
