import { moduleReactorLoad, REACTOR_LIMIT } from '@swuniverse/shared';
import type { FabricationItemDef, GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';

/** Load of a module at the standard level, in percent of the reactor output. */
export function baseReactorLoad(gameData: GameDataService, moduleType: string | null | undefined): number {
  const load = gameData.getAllModules().find((module) => module.name === moduleType)?.public.reactorLoad;
  return typeof load === 'number' ? load : 0;
}

/** What the modules may draw together; stations have no size and no limit yet. */
export const reactorLimit = (shipClass: Pick<ShipClassDef, 'category'>): number | null =>
  shipClass.category === 'STATION' ? null : REACTOR_LIMIT;

/** Load of a fit on this hull, in percent of the reactor output. */
export const fitReactorLoad = (
  gameData: GameDataService,
  shipClass: Pick<ShipClassDef, 'sizeClass'>,
  items: Array<Pick<FabricationItemDef, 'moduleType' | 'shipyardType' | 'moduleLevel'>>,
): number =>
  items.reduce(
    (sum, item) => sum + moduleReactorLoad({ ...item, reactorLoad: baseReactorLoad(gameData, item.moduleType) }, shipClass.sizeClass),
    0,
  );
