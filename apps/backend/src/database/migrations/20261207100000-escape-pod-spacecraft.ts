import { MigrationInterface, QueryRunner } from 'typeorm';

/** Kept in sync with the seeders (NpcAccountService, ship-classes.yaml); the deploy may migrate before seeding. */
const POD_CLASSES = [
  { key: 'REBEL_ESCAPE_PODS', name: 'Rettungskapseln der Rebellenallianz', faction: 'REBEL_ALLIANCE' },
  { key: 'IMPERIAL_ESCAPE_PODS', name: 'Imperiale Rettungskapseln', faction: 'GALACTIC_EMPIRE' },
];

/**
 * STU `LaunchEscapePods`: escape pods are spacecraft of the pod class of the owner's faction, owned by the
 * placeholder player "Niemand" (username '~0', below registration's minimum length, so no player can hold it;
 * same as NpcAccountService). Existing `escape_pods` become such spacecraft, their crew moves to `spacecraftId`.
 * Millisecond class timestamp: TypeORM orders by the last 13 digits, this must follow RpgDisabledSpacecraft1796551200000.
 */
export class EscapePodSpacecraft1796637600000 implements MigrationInterface {
  name = 'EscapePodSpacecraft1796637600000';

  async up(runner: QueryRunner): Promise<void> {
    // A player may already be called "Niemand": visible names stay unique among players only. NPC names are fixed,
    // and registration and renaming still check against NPC names in code.
    await runner.query(`DROP INDEX IF EXISTS "UQ_users_visible_player_name"`);
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_users_visible_player_name" ON users (lower(coalesce(nullif("displayName", ''), username))) WHERE NOT "isNpc"`,
    );
    await runner.query(
      `INSERT INTO users (username, "displayName", email, "passwordHash", description, "isNpc", "npcKey", "onboardingCompleted", "emailVerifiedAt", permissions)
       SELECT '~0', 'Niemand', 'npc-noone@invalid.local', '', 'Besitzer der Rettungskapseln.', true, 'NOONE', true, now(), '[]'
        WHERE NOT EXISTS (SELECT 1 FROM users WHERE "npcKey" = 'NOONE')`,
    );
    for (const pod of POD_CLASSES) {
      await runner.query(
        `INSERT INTO ship_class_defs (key, name, category, role, "buildMode", "sizeClass", "factionId", "buildTimeTicks", "cargoCapacity",
           "crewMin", "crewMax", "hullBase", "shieldBase", "epsBase", "hitChanceBase", "sensorRangeBase", "flightEnergyCost", prestige, "isNpc")
         SELECT $1::varchar, $2::varchar, 'ESCAPE_POD', 'ESCAPE_POD', 'WRECK', 0, (SELECT id FROM factions WHERE key = $3), 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -20, true
          WHERE NOT EXISTS (SELECT 1 FROM ship_class_defs WHERE key = $1::varchar)`,
        [pod.key, pod.name, pod.faction],
      );
    }
    const pods: Array<{ id: number; locationId: number; originSpacecraftId: number; presentationKey: string }> =
      await runner.query(`SELECT id, "locationId", "originSpacecraftId", "presentationKey" FROM escape_pods ORDER BY id`);
    for (const pod of pods) {
      const [ship] = await runner.query(
        `INSERT INTO spacecraft (name, "shipClassId", "userId", "locationId", kind, status, hull, "hullMax", shields, "shieldsMax",
           energy, "energyMax", "warpSpeed", crew, "crewMax", "crewRequired", "runtimeSystems")
         SELECT $1::varchar, c.id, (SELECT id FROM users WHERE "npcKey" = 'NOONE'), $2, 'SHIP', 'IDLE', 1, 1, 0, 0, 0, 0, 0,
                (SELECT count(*) FROM crew_assignments WHERE "escapePodId" = $4), (SELECT count(*) FROM crew_assignments WHERE "escapePodId" = $4), 0, '{}'
           FROM ship_class_defs c WHERE c.key = COALESCE((SELECT key FROM ship_class_defs WHERE key = $3::varchar), 'REBEL_ESCAPE_PODS')
         RETURNING id`,
        [`Rettungskapseln von (${pod.originSpacecraftId})`, pod.locationId, pod.presentationKey, pod.id],
      );
      await runner.query(
        `UPDATE crew_assignments SET "spacecraftId" = $1, "escapePodId" = NULL, slot = NULL WHERE "escapePodId" = $2`,
        [ship.id, pod.id],
      );
    }
    await runner.query(`ALTER TABLE crew_assignments DROP CONSTRAINT "CHK_crew_assignments_single_location"`);
    await runner.query(`ALTER TABLE crew_assignments DROP CONSTRAINT IF EXISTS "FK_crew_assignments_escape_pod"`);
    await runner.query(`DROP INDEX IF EXISTS "IDX_crew_assignments_escape_pod"`);
    await runner.query(`ALTER TABLE crew_assignments DROP COLUMN "escapePodId"`);
    await runner.query(
      `ALTER TABLE crew_assignments ADD CONSTRAINT "CHK_crew_assignments_single_location" CHECK (num_nonnulls("colonyId", "spacecraftId", "tradePostId") = 1)`,
    );
    await runner.query(`DROP TABLE escape_pods`);
  }

  /** Pod spacecraft go back to `escape_pods`; "Niemand", the pod classes and the player-only name index stay. */
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "escape_pods" (
        "id" SERIAL NOT NULL,
        "locationId" integer NOT NULL,
        "originSpacecraftId" integer NOT NULL,
        "originShipName" character varying(255) NOT NULL,
        "originShipClassId" integer NOT NULL,
        "originFaction" character varying(32),
        "presentationKey" character varying(64) NOT NULL,
        "launchReason" character varying(32) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_escape_pods_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_escape_pods_location" FOREIGN KEY ("locationId") REFERENCES "space_locations"("id") ON DELETE RESTRICT
      )`,
    );
    await runner.query(`CREATE INDEX "IDX_escape_pods_location" ON "escape_pods" ("locationId")`);
    await runner.query(`ALTER TABLE crew_assignments ADD COLUMN "escapePodId" integer`);
    await runner.query(
      `ALTER TABLE crew_assignments ADD CONSTRAINT "FK_crew_assignments_escape_pod" FOREIGN KEY ("escapePodId") REFERENCES "escape_pods"("id") ON DELETE RESTRICT`,
    );
    await runner.query(`CREATE INDEX "IDX_crew_assignments_escape_pod" ON crew_assignments ("escapePodId")`);
    await runner.query(`ALTER TABLE crew_assignments DROP CONSTRAINT "CHK_crew_assignments_single_location"`);
    await runner.query(
      `ALTER TABLE crew_assignments ADD CONSTRAINT "CHK_crew_assignments_single_location" CHECK (num_nonnulls("colonyId", "spacecraftId", "escapePodId", "tradePostId") = 1)`,
    );
    const ships: Array<{ id: number; name: string; locationId: number; shipClassId: number; key: string; faction: string | null }> =
      await runner.query(
        `SELECT s.id, s.name, s."locationId", s."shipClassId", c.key, f.key AS faction
           FROM spacecraft s JOIN ship_class_defs c ON c.id = s."shipClassId" LEFT JOIN factions f ON f.id = c."factionId"
          WHERE c.category = 'ESCAPE_POD' ORDER BY s.id`,
      );
    for (const ship of ships) {
      const [pod] = await runner.query(
        `INSERT INTO escape_pods ("locationId", "originSpacecraftId", "originShipName", "originShipClassId", "originFaction", "presentationKey", "launchReason")
         VALUES ($1, $2, $3, $4, $5, $6, 'COMBAT_DESTRUCTION') RETURNING id`,
        [ship.locationId, Number(/\((\d+)\)/.exec(ship.name)?.[1] ?? 0), ship.name, ship.shipClassId, ship.faction, ship.key],
      );
      await runner.query(
        `UPDATE crew_assignments SET "escapePodId" = $1, "spacecraftId" = NULL, slot = NULL WHERE "spacecraftId" = $2`,
        [pod.id, ship.id],
      );
      await runner.query(`DELETE FROM spacecraft WHERE id = $1`, [ship.id]);
    }
  }
}
