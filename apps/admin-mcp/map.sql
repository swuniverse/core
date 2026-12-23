  WITH ports AS (
    SELECT l."galaxyFieldId" AS field_id, sf."starSystemId" AS system_id
    FROM trade_posts p
    JOIN space_locations l ON l.id = p."locationId"
    LEFT JOIN system_fields sf ON sf.id = l."systemFieldId"
    WHERE p."isNeutralPort"
  )
  SELECT g."layerId", g.cx, g.cy, g."factionZone",
         COALESCE(g."passableOverride", g."isPassable") AS passable,
         s.id AS system_id, s.name,
         EXISTS (SELECT 1 FROM ports p WHERE p.field_id = g.id
                 OR p.system_id = g."starSystemId") AS neutral_port
  FROM galaxy_fields g
  LEFT JOIN star_systems s ON s.id = g."starSystemId"
  WHERE g."layerId" = $1
  ORDER BY g."layerId", g.cy, g.cx
 LIMIT 100001
