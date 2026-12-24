WITH ports AS (
 SELECT l."galaxyFieldId" AS field_id, sf."starSystemId" AS system_id,
        sf.sx, sf.sy
 FROM trade_posts p
 JOIN space_locations l ON l.id = p."locationId"
 LEFT JOIN system_fields sf ON sf.id = l."systemFieldId"
 WHERE p."isNeutralPort"
), fields AS (
 SELECT g.id,g.cx,g.cy,g."factionZone",g."starSystemId" AS system_id,
        (g.id IN (SELECT field_id FROM ports WHERE field_id IS NOT NULL)
         OR COALESCE(g."starSystemId" IN (SELECT system_id FROM ports WHERE system_id IS NOT NULL),false)) AS neutral_port
 FROM galaxy_fields g WHERE g."layerId"=$1
)
