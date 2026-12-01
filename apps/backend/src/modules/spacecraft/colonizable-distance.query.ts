import { STU_STARTER_PLANET_CLASS_IDS, type SpaceLocationDto } from '@swuniverse/shared';
import type { EntityManager } from 'typeorm';
import { getSwuStarterCandidateClassIds } from '../onboarding/onboarding-swu-starter.util';

const FREE_STARTER_PLANET = `
  o."isColonizable" = true
  AND o."classId" = ANY($4::int[])
  AND NOT EXISTS (
    SELECT 1 FROM colonies c WHERE c."celestialObjectId" = o.id AND c."isAbandoned" = false
  )`;

/**
 * STU `getClosestColonizableColonyDistance` in the user state COLONIZATION_SHIP, which SWU has no
 * column for: no colony and an own colony ship. Manhattan distance to the nearest free starter planet in the system,
 * none while over one; outside a system to the nearest system with one, none while over it.
 */
export async function closestColonizableDistance(
  manager: EntityManager,
  userId: number,
  location: SpaceLocationDto | null,
): Promise<{ distance: number; inSystem: boolean } | null> {
  if (!location) return null;
  const [colonizationShipState] = await manager.query(
    `SELECT 1
      WHERE NOT EXISTS (SELECT 1 FROM colonies WHERE "userId" = $1 AND "isAbandoned" = false)
        AND EXISTS (
          SELECT 1 FROM spacecraft s
          JOIN ship_class_defs sc ON sc.id = s."shipClassId"
          WHERE s."userId" = $1 AND sc."isColonizer" = true
        )`,
    [userId],
  );
  if (!colonizationShipState) return null;
  const classIds = [...new Set([...STU_STARTER_PLANET_CLASS_IDS, ...getSwuStarterCandidateClassIds()])];
  const inSystem = location.scope === 'SYSTEM';
  const [row] = (await manager.query(
    inSystem
      ? `SELECT MIN(ABS(o."posX" - $2) + ABS(o."posY" - $3)) AS distance,
                BOOL_OR(o."posX" = $2 AND o."posY" = $3) AS here
           FROM celestial_objects o
          WHERE o."systemId" = $1 AND ${FREE_STARTER_PLANET}`
      : `SELECT MIN(ABS(f.cx - $2) + ABS(f.cy - $3)) AS distance, false AS here
           FROM celestial_objects o
           JOIN galaxy_fields f ON f."starSystemId" = o."systemId"
          WHERE f."layerId" = $1 AND ${FREE_STARTER_PLANET}`,
    [inSystem ? location.systemId : location.layerId, location.x, location.y, classIds],
  )) as Array<{ distance: string | number | null; here: boolean | null }>;
  const distance = row?.distance == null ? 0 : Number(row.distance);
  return row?.here || distance <= 0 ? null : { distance, inSystem };
}
