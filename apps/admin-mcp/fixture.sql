CREATE TABLE galaxy_fields AS SELECT x AS id,1 AS "layerId",x AS cx,0 AS cy,
 CASE x WHEN 1 THEN 'REBEL' WHEN 7 THEN 'EMPIRE' ELSE 'CONTESTED' END AS "factionZone",
 NULL::boolean AS "passableOverride",true AS "isPassable",x AS "starSystemId" FROM generate_series(1,7) x;
CREATE TABLE star_systems AS SELECT id,'Test' AS name FROM galaxy_fields;
CREATE TABLE trade_posts AS SELECT 1 AS "locationId",true AS "isNeutralPort";
CREATE TABLE space_locations AS SELECT 1 AS id,NULL::int AS "galaxyFieldId",1 AS "systemFieldId";
CREATE TABLE system_fields AS SELECT 1 AS id, 3 AS "starSystemId";
CREATE ROLE analyst LOGIN;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO analyst;
CREATE TABLE layers AS SELECT x id,'Layer' AS name,350 width,300 height,20 "sectorSize",true "isDefault",x=2 "isNoobzone",false "isHidden",true "isFinished" FROM generate_series(1,3) x;
ALTER TABLE star_systems ADD COLUMN "layerId" int DEFAULT 1, ADD COLUMN cx int, ADD COLUMN cy int, ADD COLUMN "maxX" int, ADD COLUMN "maxY" int, ADD COLUMN "systemTypeId" int, ADD COLUMN "landmarkCategory" text;
ALTER TABLE system_fields ADD COLUMN sx int, ADD COLUMN sy int;
CREATE TABLE celestial_objects AS SELECT 1 id,'Testplanet' AS name,4 "systemId",1 "objectType",1 "posX",1 "posY",3 "classId",true "isColonizable";
CREATE TABLE galaxy_field_types AS SELECT 1 id,'TEST' AS key,'Raum' AS name,true passable,1 "energyCost",0 damage,0 "specialDamage",false "isSystem",NULL::text category;
INSERT INTO galaxy_fields SELECT 1000+x+350*y,2,x,y,'NEUTRAL',null,true,null FROM generate_series(1,350) x CROSS JOIN generate_series(1,300) y;
CREATE TABLE commodity_defs AS SELECT 1 id,'Fracht' AS name;
CREATE TABLE ship_class_defs AS SELECT 'TEST' AS key,'Frachter' AS name,'REBEL' AS "factionKey",200 "cargoCapacity",30 "warpdriveBase",2 "sensorRangeBase";
ALTER TABLE galaxy_fields ADD COLUMN "fieldTypeId" int DEFAULT 1, ADD COLUMN effects text;
ALTER TABLE galaxy_field_types ADD COLUMN effects text;
UPDATE galaxy_fields SET effects='["WARPDRIVE_LEAK"]' WHERE id=2;
CREATE TABLE users AS SELECT id,CASE WHEN id<=3 THEN 1 ELSE 2 END "factionId",true "onboardingCompleted",false "isNpc",false "isAdmin",false "vacationMode",localtimestamp "lastActiveAt" FROM generate_series(1,5) id;
CREATE TABLE spacecraft AS SELECT id,id "userId",80 "warpdriveMax",70 warpdrive,'IDLE' status,null::int "carriedById",null::int "dockedAtId",'{"WARPDRIVE":{"active":true},"LONG_RANGE_SENSORS":{"active":true}}'::jsonb "runtimeSystems",0 "crewRequired",'SHIP' kind,false disabled,false "rpgHidden",null::int "privateToUserId" FROM users;
CREATE TABLE crew_assignments ("spacecraftId" int);
CREATE TABLE colonies AS SELECT id "userId",1 "starSystemId",false "isAbandoned" FROM users;
CREATE TABLE system_explorations AS SELECT id "userId",4 "starSystemId" FROM users;
CREATE TABLE exploration_states AS SELECT id "userId",1 "layerId",4 cx,0 cy,'FULL' "explorationLevel" FROM users;
