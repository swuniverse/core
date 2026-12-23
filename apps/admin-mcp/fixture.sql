CREATE TABLE galaxy_fields AS SELECT x AS id,1 AS "layerId",x AS cx,0 AS cy,
 CASE x WHEN 1 THEN 'REBEL' WHEN 7 THEN 'EMPIRE' ELSE 'CONTESTED' END AS "factionZone",
 NULL::boolean AS "passableOverride",true AS "isPassable",x AS "starSystemId" FROM generate_series(1,7) x;
CREATE TABLE star_systems AS SELECT id,'Test' AS name FROM galaxy_fields;
CREATE TABLE trade_posts AS SELECT 1 AS "locationId",true AS "isNeutralPort";
CREATE TABLE space_locations AS SELECT 1 AS id,NULL::int AS "galaxyFieldId",1 AS "systemFieldId";
CREATE TABLE system_fields AS SELECT 1 AS id, 3 AS "starSystemId";
CREATE ROLE analyst LOGIN;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO analyst;
