import type { GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';

/** Crew a hull needs with these modules; shared by the build quote and the buildplan list. */
export function calculateShipCrewRequired(
  gameData: GameDataService,
  shipClass: Pick<ShipClassDef, 'crewMin' | 'key' | 'category'>,
  moduleCommodityIds: number[],
): number {
  // Fighters always need exactly their minimum crew, whatever the modules add.
  if (gameData.isDesignFighter(shipClass)) return Math.max(1, shipClass.crewMin);
  // Hangar hulls designed in the fighter shipyard need one crew member, like a fighter.
  if (gameData.buildsLikeFighterInYard?.(shipClass)) return 1;
  const moduleCrew = moduleCommodityIds.reduce(
    (sum, commodityId) =>
      sum +
      (gameData.getFabricationItemByOutputCommodity(commodityId)
        ?.shipyardModuleStats?.crew ?? 0),
    0,
  );
  // A hull's standard modules are part of its minimum crew; smaller fits never go below it.
  const baseModuleCrew =
    gameData.getShipClassDefByKey?.(shipClass.key)?.baseModuleCrew ?? 0;
  return shipClass.crewMin + Math.max(0, moduleCrew - baseModuleCrew);
}
