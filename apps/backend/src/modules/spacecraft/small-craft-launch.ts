import type { GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';
import { resolveShipFit, shipFitModules } from './ship-commissioning';
import { SpacecraftStatsService } from './spacecraft-stats.service';

/** The standard modules of a hangar hull. */
export const hangarFit = (gameData: GameDataService, hull: ShipClassDef) =>
  resolveShipFit(
    gameData,
    (gameData.getHangarShipDef(hull.key)?.defaultModuleCommodityIds ?? []).map((commodityId) => ({ commodityId })),
  );

/** What launching a shuttle or Workbee costs its carrier: its own crew and a full EPS charge. */
export function prepareSmallCraft(hull: ShipClassDef, gameData: GameDataService) {
  const fit = hangarFit(gameData, hull);
  return {
    fit,
    crewRequired: hull.crewMin,
    energyCost: new SpacecraftStatsService(gameData).calculateStats(hull, shipFitModules(fit, undefined)).epsMax,
  };
}

/** Crew a hangar start needs: the crew of the class; colony ships start with what the hangar says (nobody). */
export const hangarCrewRequired = (gameData: GameDataService, hull: ShipClassDef): number =>
  hull.isColonizer
    ? (gameData.getHangarShipDef(hull.key)?.crewRequired ?? 0)
    : hull.crewMin;
