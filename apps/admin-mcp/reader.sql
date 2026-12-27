-- Einmalig per psql. Bei bestehender Rolle bewusst abbrechen.
\set ON_ERROR_STOP on
\getenv reader_password SWU_READER_PASSWORD
BEGIN;
\if :{?upgrade}
\else
SET LOCAL password_encryption = 'scram-sha-256';
CREATE ROLE swu_mcp_reader LOGIN CONNECTION LIMIT 3 PASSWORD :'reader_password';
ALTER ROLE swu_mcp_reader SET default_transaction_read_only = on;
ALTER ROLE swu_mcp_reader SET statement_timeout = '5s';
\endif
GRANT USAGE ON SCHEMA public TO swu_mcp_reader;
GRANT SELECT (id,"layerId",cx,cy,"factionZone","passableOverride","isPassable","starSystemId") ON public.galaxy_fields TO swu_mcp_reader;
GRANT SELECT (id,name) ON public.star_systems TO swu_mcp_reader;
GRANT SELECT ("locationId","isNeutralPort") ON public.trade_posts TO swu_mcp_reader;
GRANT SELECT (id,"galaxyFieldId","systemFieldId") ON public.space_locations TO swu_mcp_reader;
GRANT SELECT (id,"starSystemId") ON public.system_fields TO swu_mcp_reader;
GRANT SELECT (id,name,width,height,"sectorSize","isDefault","isNoobzone","isHidden","isFinished") ON public.layers TO swu_mcp_reader;
GRANT SELECT ("layerId",cx,cy,"maxX","maxY","systemTypeId","landmarkCategory") ON public.star_systems TO swu_mcp_reader;
GRANT SELECT (id,name,"systemId","objectType","posX","posY","classId","isColonizable") ON public.celestial_objects TO swu_mcp_reader;
GRANT SELECT (sx,sy) ON public.system_fields TO swu_mcp_reader;
GRANT SELECT (id,key,name,passable,"energyCost",damage,"specialDamage","isSystem",category) ON public.galaxy_field_types TO swu_mcp_reader;
GRANT SELECT (id,name) ON public.commodity_defs TO swu_mcp_reader;
GRANT SELECT (key,name,"factionKey","cargoCapacity","warpdriveBase","sensorRangeBase") ON public.ship_class_defs TO swu_mcp_reader;
GRANT SELECT ("fieldTypeId",effects) ON public.galaxy_fields TO swu_mcp_reader;
GRANT SELECT (effects) ON public.galaxy_field_types TO swu_mcp_reader;
-- Kampf- und Modulkataloge enthalten keine Spielerdaten.
GRANT SELECT ON public.catalog_combat_root,public.catalog_combat_formulas_ion_effects_systems_priority,
 public.catalog_combat_formulas_ship_class_modifiers,public.weapon_shield_modifiers,public.torpedo_defs,
 public."catalog_trade_torpedoes_torpedoes_compatibl_1cae29406c",public.module_defs,public.module_public_values,
 public.module_secret_values,public.module_stats,public.fabrication_items,public.fabrication_outputs,
 public.fabrication_item_options,public.ship_rumps,public.ship_rump_module_rules,public.ship_class_slots,
 public.ship_class_hangar_modules,public.ship_class_station_modules TO swu_mcp_reader;
GRANT SELECT (id,category,role,"sizeClass","buildMode","isNpc","hullBase","shieldBase","evadeBase","hitChanceBase","epsBase","batteryBase","reactorBase","torpedoStorageBase","shuttleSlots","crewMin","crewMax") ON public.ship_class_defs TO swu_mcp_reader;
GRANT SELECT (id,"shipClassId","isStandard",variant,"moduleSelections") ON public.admin_ship_buildplans TO swu_mcp_reader;

-- Only the aggregated views are exposed. No account IDs or ship locations.
CREATE SCHEMA IF NOT EXISTS swu_analytics;
CREATE OR REPLACE VIEW swu_analytics.active_pilots AS
SELECT id,"factionId" AS faction FROM public.users
WHERE "factionId" IN (1,2) AND "onboardingCompleted" AND NOT "isNpc"
  AND NOT "isAdmin" AND NOT "vacationMode" AND "lastActiveAt" >= localtimestamp - interval '7 days';

CREATE OR REPLACE VIEW swu_analytics.factions AS
WITH ships AS (
 SELECT a.faction,a.id AS pilot,s."warpdriveMax",s.warpdrive,
 s.status='IDLE' AND s."carriedById" IS NULL AND s."dockedAtId" IS NULL
 AND s.warpdrive>0 AND s."runtimeSystems"#>>'{WARPDRIVE,active}'='true'
 AND s."crewRequired" <= (SELECT count(*) FROM public.crew_assignments c WHERE c."spacecraftId"=s.id) AS ready,
 s."runtimeSystems"#>>'{LONG_RANGE_SENSORS,active}'='true' AS sensors
 FROM swu_analytics.active_pilots a JOIN public.spacecraft s ON s."userId"=a.id
 WHERE s.kind='SHIP' AND s.status NOT IN ('DESTROYED','UNDER_CONSTRUCTION','UNDER_SCRAPPING')
 AND NOT s.disabled AND NOT s."rpgHidden" AND s."privateToUserId" IS NULL
), totals AS (
 SELECT faction,count(*)::int AS ships,count(*) FILTER(WHERE ready)::int AS ready,
 count(*) FILTER(WHERE ready AND sensors)::int AS with_sensors,
 percentile_disc(0.5) WITHIN GROUP (ORDER BY "warpdriveMax") FILTER(WHERE "warpdriveMax">0) AS median_capacity,
 count(*) FILTER(WHERE ready AND warpdrive>=66)::int AS charged_66,
 count(*) FILTER(WHERE ready AND warpdrive>=78)::int AS charged_78
 FROM ships GROUP BY faction HAVING count(DISTINCT pilot)>=3
)
SELECT a.faction,a.players,a.colonies,t.ships,t.ready,t.with_sensors,t.median_capacity,t.charged_66,t.charged_78
FROM (SELECT p.faction,count(DISTINCT p.id)::int players,count(c."userId")::int colonies
 FROM swu_analytics.active_pilots p LEFT JOIN public.colonies c ON c."userId"=p.id AND NOT c."isAbandoned"
 GROUP BY p.faction HAVING count(DISTINCT p.id)>=3) a LEFT JOIN totals t USING(faction);

CREATE OR REPLACE VIEW swu_analytics.systems AS
WITH entries AS (
 SELECT p.faction,p.id,c."starSystemId" system_id,'colony' metric
 FROM swu_analytics.active_pilots p JOIN public.colonies c ON c."userId"=p.id WHERE NOT c."isAbandoned"
 UNION ALL
 SELECT p.faction,p.id,e."starSystemId",'explored'
 FROM swu_analytics.active_pilots p JOIN public.system_explorations e ON e."userId"=p.id
 UNION ALL
 SELECT p.faction,p.id,g."starSystemId",'full'
 FROM swu_analytics.active_pilots p JOIN public.exploration_states e ON e."userId"=p.id
 JOIN public.galaxy_fields g ON g."layerId"=e."layerId" AND g.cx=e.cx AND g.cy=e.cy
 WHERE e."explorationLevel"='FULL' AND g."starSystemId" IS NOT NULL
)
SELECT faction,system_id,metric,count(DISTINCT id)::int players,count(*)::int entries
FROM entries GROUP BY faction,system_id,metric HAVING count(DISTINCT id)>=3;
GRANT USAGE ON SCHEMA swu_analytics TO swu_mcp_reader;
GRANT SELECT ON swu_analytics.factions,swu_analytics.systems TO swu_mcp_reader;
COMMIT;
