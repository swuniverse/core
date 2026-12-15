import { MigrationInterface, QueryRunner } from 'typeorm';

export class ClassOwnedShipRumps20261225090000 implements MigrationInterface {
  name = 'ClassOwnedShipRumps1798189200000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      LOCK TABLE ship_class_defs, ship_rumps, ship_rump_module_rules, game_data_changes IN ACCESS EXCLUSIVE MODE;
      DO $$
      DECLARE ref record; missing bigint;
      BEGIN
        FOR ref IN SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema=current_schema()
            AND column_name IN ('shipClassId','formerShipClassId','shipClassKey')
        LOOP
          EXECUTE format('SELECT count(*) FROM %I s WHERE s.%I IS NOT NULL AND NOT EXISTS
            (SELECT 1 FROM ship_class_defs c WHERE c.%I = s.%I)',
            ref.table_name, ref.column_name,
            CASE WHEN ref.column_name='shipClassKey' THEN 'key' ELSE 'id' END, ref.column_name)
            INTO missing;
          IF missing > 0 THEN
            RAISE EXCEPTION 'Missing ship class in %.% (% rows)', ref.table_name, ref.column_name, missing;
          END IF;
        END LOOP;
        IF EXISTS (SELECT 1 FROM ship_class_defs c LEFT JOIN ship_rumps r USING ("stuRumpId")
                   WHERE c."stuRumpId" IS NOT NULL AND r."stuRumpId" IS NULL) THEN
          RAISE EXCEPTION 'Missing ship rump for an assigned class';
        END IF;
      END $$;

      CREATE TABLE class_ship_rumps (LIKE ship_rumps INCLUDING DEFAULTS);
      ALTER TABLE class_ship_rumps DROP COLUMN "stuName", ADD COLUMN "shipClassKey" varchar(64)
        PRIMARY KEY REFERENCES ship_class_defs(key) ON DELETE CASCADE,
        ADD COLUMN "resourceOnly" boolean NOT NULL DEFAULT false;
      CREATE TABLE class_ship_rump_module_rules (LIKE ship_rump_module_rules INCLUDING DEFAULTS);
      ALTER TABLE class_ship_rump_module_rules ADD COLUMN "shipClassKey" varchar(64)
        REFERENCES class_ship_rumps("shipClassKey") ON DELETE CASCADE,
        ADD PRIMARY KEY ("shipClassKey", "moduleType");
      CREATE TABLE ship_rump_crew_positions (
        "shipClassKey" varchar(64) REFERENCES class_ship_rumps("shipClassKey") ON DELETE CASCADE,
        position varchar(32) NOT NULL,
        seats integer NOT NULL CHECK (seats >= 0),
        PRIMARY KEY ("shipClassKey", position)
      );

      INSERT INTO class_ship_rumps SELECT r."stuRumpId", r."sortOrder", r."moduleLevel", r."baseCrew",
        r."maxCrew", r."baseEps", r."baseReactor", r."baseHull", r."baseShield", r."baseDamage",
        r."baseSensorRange", r."baseEvadeChance", r."baseHitChance", r."baseWarpdrive",
        r."specialSlots", r."epsCost", r."fullyLoadedStart", r."crewPositions", c.key,
        c.key IN ('REBEL_WORKBEE_DROID', 'EMPIRE_WORKBEE_DROID') AND COALESCE(r."moduleLevel" = 1, false)
      FROM ship_class_defs c JOIN ship_rumps r USING ("stuRumpId");
      INSERT INTO class_ship_rump_module_rules SELECT m.*, c.key
      FROM ship_rump_module_rules m JOIN ship_class_defs c USING ("stuRumpId");
      INSERT INTO ship_rump_crew_positions SELECT r."shipClassKey", p.key, p.value::integer
      FROM class_ship_rumps r CROSS JOIN LATERAL jsonb_each_text(r."crewPositions") p;

      CREATE TEMP TABLE rump_audit_targets ON COMMIT DROP AS
      SELECT a.id, c.key, row_number() OVER (PARTITION BY a.id ORDER BY c.key) AS target
      FROM game_data_changes a JOIN ship_class_defs c ON c."stuRumpId"::text = a."entityKey"
      WHERE a.domain = 'rump';
      UPDATE game_data_changes SET
        before = before - ARRAY['stuRumpId','stuName'],
        after = after - ARRAY['stuRumpId','stuName']
      WHERE domain IN ('rump','ship_class');
      INSERT INTO game_data_changes ("adminUserId","changedAt",domain,"entityKey",action,before,after)
      SELECT a."adminUserId",a."changedAt",a.domain,t.key,a.action,a.before,a.after
      FROM game_data_changes a JOIN rump_audit_targets t USING (id) WHERE t.target > 1;
      UPDATE game_data_changes a SET "entityKey" = t.key
      FROM rump_audit_targets t WHERE t.id = a.id AND t.target = 1;
      UPDATE game_data_changes a SET "entityKey" = 'retired-rump:' || a.id
      WHERE a.domain = 'rump' AND a."entityKey" ~ '^[0-9]+$';

      ALTER TABLE ship_class_defs DROP COLUMN "stuRumpId";
      DROP TABLE ship_rump_module_rules, ship_rumps;
      ALTER TABLE class_ship_rumps DROP COLUMN "stuRumpId", DROP COLUMN "crewPositions";
      ALTER TABLE class_ship_rump_module_rules DROP COLUMN "stuRumpId";
      ALTER TABLE class_ship_rumps RENAME TO ship_rumps;
      ALTER TABLE class_ship_rump_module_rules RENAME TO ship_rump_module_rules;
      ALTER TABLE factions DROP COLUMN "starterShipClassId";
    `);
  }

  async down(): Promise<void> {
    throw new Error(
      'Restore the pre-migration database backup to recover shared rump identities',
    );
  }
}
