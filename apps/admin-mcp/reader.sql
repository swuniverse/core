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
COMMIT;
