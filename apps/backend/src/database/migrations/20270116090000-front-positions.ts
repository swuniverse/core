import type { MigrationInterface, QueryRunner } from 'typeorm';

const view = (pilots: string, match: string) => `
  CREATE OR REPLACE VIEW civil_war_eligible AS
  SELECT s.id AS system_id FROM (VALUES ${pilots}
  JOIN star_systems s ON ${match}
  JOIN layers a ON a.id=s."layerId" AND a."isDefault" AND NOT a."isNoobzone"
  JOIN galaxy_fields g ON g."starSystemId"=s.id AND g."layerId"=a.id AND g."isPassable"
  WHERE g."factionZone" IN ('CONTESTED','NEUTRAL') AND NOT EXISTS (
    SELECT 1 FROM trade_posts p JOIN space_locations l ON l.id=p."locationId"
    LEFT JOIN system_fields f ON f.id=l."systemFieldId"
    WHERE p."isNeutralPort" AND (l."galaxyFieldId"=g.id OR f."starSystemId"=s.id)
  );`;

/** A season reset deals the system names anew but keeps the positions, so the position decides. */
export class FrontPositions20270116090000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`
      ${view('(32,16),(29,21),(26,27),(20,29),(18,36)) AS pilot(x,y)', '(s.cx,s.cy)=(pilot.x,pilot.y)')}
      INSERT INTO civil_war_front(system_id) SELECT system_id FROM civil_war_eligible ON CONFLICT DO NOTHING;
    `);
  }

  async down(q: QueryRunner) {
    await q.query(
      view(
        `('Corellia',32,16),('Mygeeto',29,21),('Taris',26,27),('Alderaan',20,29),('Malastare',18,36)) AS pilot(name,x,y)`,
        '(s.name,s.cx,s.cy)=(pilot.name,pilot.x,pilot.y)',
      ),
    );
  }
}
