import { isDroidClass } from '../game-data/ship-class-rules';
import type { GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';

/** Crew a hull needs with these modules; shared by the build quote and the buildplan list. */
export function calculateShipCrewRequired(
  gameData: GameDataService,
  shipClass: Pick<ShipClassDef, 'crewMin' | 'key' | 'category'> & Partial<Pick<ShipClassDef, 'buildMode' | 'sizeClass'>>,
  moduleCommodityIds: number[],
): number {
  // Droid hulls need only their small class crew, whatever their modules ask for.
  if (isDroidClass(shipClass.buildMode)) return shipClass.crewMin;
  // Wrecks and NPC hulls (not built by players) carry their class crew, whatever their modules ask for.
  if (shipClass.buildMode === 'WRECK') return shipClass.crewMin;
  // Fighters always need exactly their minimum crew, whatever the modules add.
  if (gameData.isDesignFighter(shipClass)) return Math.max(1, shipClass.crewMin);
  // Hangar hulls designed in the fighter shipyard need one crew member, like a fighter.
  if (gameData.buildsLikeFighterInYard?.(shipClass)) return 1;
  const standardLevel = shipClass.sizeClass;
  const moduleCrew = moduleCommodityIds.reduce((sum, commodityId) => {
    const item = gameData.getFabricationItemByOutputCommodity(commodityId);
    if (item?.shipyardType === 'COMPUTER') {
      // The computer's own crew is that of its standard level; the level only changes the automation (below).
      const standard = gameData.getAllFabricationItems?.().find(
        (candidate) => candidate.moduleType === item.moduleType && candidate.moduleLevel === standardLevel,
      );
      return sum + ((standard ?? item)?.shipyardModuleStats?.crew ?? 0);
    }
    return sum + (item?.shipyardModuleStats?.crew ?? 0);
  }, 0);
  // A hull's standard modules are part of its minimum crew; smaller fits never go below it.
  const baseModuleCrew =
    gameData.getShipClassDefByKey?.(shipClass.key)?.baseModuleCrew ?? 0;
  const automation = moduleCommodityIds.reduce((sum, commodityId) => {
    const item = gameData.getFabricationItemByOutputCommodity(commodityId);
    return item?.shipyardType === 'COMPUTER' ? sum + computerAutomationCrew(item.moduleLevel ?? 1, shipClass.sizeClass) : sum;
  }, 0);
  return Math.max(1, shipClass.crewMin + Math.max(0, moduleCrew - baseModuleCrew) + automation);
}

/**
 * The computer is the automation of the ship: the standard level (= size of the hull) is regular, a worse computer
 * needs 2 more crew per level, a better one 2 less. It has no influence on the chance to hit.
 */
export function computerAutomationCrew(level: number, sizeClass: number | undefined): number {
  return 2 * ((sizeClass ?? level) - level);
}
