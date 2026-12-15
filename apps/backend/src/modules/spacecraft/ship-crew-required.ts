import { isDroidClass } from '../game-data/ship-class-rules';
import type { GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';

type CrewClass = Pick<ShipClassDef, 'crewMin' | 'key' | 'category'> & Partial<Pick<ShipClassDef, 'buildMode' | 'sizeClass'>>;

/** These build modes use the explicit class minimum independently of their fit. */
export function fixedShipCrew(gameData: GameDataService, shipClass: CrewClass): number | null {
  return isDroidClass(shipClass.buildMode) || shipClass.buildMode === 'WRECK'
    || gameData.isDesignFighter(shipClass) || gameData.buildsLikeFighterInYard?.(shipClass)
    ? shipClass.crewMin : null;
}

/** Crew a hull needs with these modules; shared by the build quote and the buildplan list. */
export function calculateShipCrewRequired(
  gameData: GameDataService,
  shipClass: CrewClass,
  moduleCommodityIds: number[],
): number {
  const fixedCrew = fixedShipCrew(gameData, shipClass);
  if (fixedCrew !== null) return fixedCrew;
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
  // Automation retains one operator on a crewed hull; an explicitly crewless class needs none.
  return Math.max(shipClass.crewMin === 0 ? 0 : 1, shipClass.crewMin + Math.max(0, moduleCrew - baseModuleCrew) + automation);
}

/**
 * The computer is the automation of the ship: the standard level (= size of the hull) is regular, a worse computer
 * needs 2 more crew per level, a better one 2 less. It has no influence on the chance to hit.
 */
export function computerAutomationCrew(level: number, sizeClass: number | undefined): number {
  return 2 * ((sizeClass ?? level) - level);
}
