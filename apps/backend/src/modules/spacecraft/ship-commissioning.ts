import type { EntityManager } from 'typeorm';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import type { GameDataService } from '../game-data/game-data.service';
import { isDroidClass } from '../game-data/ship-class-rules';
import { staffCrewPositions } from './crew-positions';
import { loadCrewSpeciesRoller } from './crew-species';
import { buildDroids } from './droid-crew';
import type { ShipClassDef } from './entities/ship-class-def.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import {
  AlertState,
  Spacecraft,
  SpacecraftKind,
  SpacecraftOperatingMode,
  SpacecraftStatus,
} from './entities/spacecraft.entity';
import { calculateShipCrewRequired } from './ship-crew-required';
import { allSystemsOff, isCrewlessShip } from './spacecraft-crew-systems';
import {
  initializeSpacecraftRuntimeSystems,
  installSpecialAbilitySystems,
  specialAbilitySystems,
} from './spacecraft-runtime-state.service';
import { SpacecraftStatsService } from './spacecraft-stats.service';

/** One module of a new ship. */
export interface ShipFit {
  slotId?: string | null;
  commodityId: number;
  moduleType: string;
  category: string;
  level: number;
}

/** How full a new ship's stores are, as a share of its own maximum. The hull is always whole. */
export const SHIP_LOADS = {
  /** STU shipyard and lottery. */
  EMPTY: { energy: 0, battery: 0, reactorFuel: 0, warpdrive: 0, shields: 0 },
  /** STU trade deal. */
  QUARTER: { energy: 0.25, battery: 0, reactorFuel: 0.25, warpdrive: 0.25, shields: 0 },
  /** Small craft from a hangar ramp: ready to fly, shields uncharged. */
  LAUNCH: { energy: 1, battery: 1, reactorFuel: 1, warpdrive: 1, shields: 0 },
  FULL: { energy: 1, battery: 1, reactorFuel: 1, warpdrive: 1, shields: 1 },
} as const;

export interface ShipCommission
  extends Pick<Spacecraft, 'name' | 'userId' | 'locationId'>,
    Partial<Pick<Spacecraft, 'location' | 'dockedAtId' | 'buildPlanId' | 'shuttleCommodityId'>> {
  hull: ShipClassDef;
  fit: ShipFit[];
  load: keyof typeof SHIP_LOADS;
  /** Nobody, newly created crew up to the requirement, or people moving over from somewhere else. */
  crew: 'NONE' | 'CREATE' | CrewAssignment[];
  /** Only when it was fixed earlier (a running build order) or is a class exception (colony ships). */
  crewRequired?: number;
  /** Admin presets hand out damaged or switched-off modules. */
  moduleState?: { integrity: number; isActive: boolean };
}

/** The modules behind a list of module goods; unknown goods are left out. */
export function resolveShipFit(
  gameData: GameDataService | undefined,
  selections: ReadonlyArray<{ commodityId: number; slotId?: string | null }>,
): ShipFit[] {
  return selections.flatMap(({ commodityId, slotId }) => {
    const item = gameData?.getFabricationItemByOutputCommodity?.(commodityId);
    return item?.moduleType
      ? [{
          slotId,
          commodityId,
          moduleType: item.moduleType,
          category: item.shipyardType ?? item.moduleCategory ?? 'UNKNOWN',
          level: item.moduleLevel ?? 1,
        }]
      : [];
  });
}

/** Crew a hull needs with this fit. */
export const shipFitCrew = (gameData: GameDataService, hull: ShipClassDef, fit: ShipFit[]): number =>
  calculateShipCrewRequired(gameData, hull, fit.map((module) => module.commodityId));

export const shipFitModules = (fit: ShipFit[], state: ShipCommission['moduleState']): SpacecraftModule[] =>
  fit.map(({ slotId, moduleType, category, level }) =>
    Object.assign(new SpacecraftModule(), {
      slotId: slotId ?? null,
      moduleType,
      category,
      level,
      integrity: state?.integrity ?? 100,
      isActive: state?.isActive ?? true,
      cooldown: 0,
    }),
  );

/**
 * The one way a finished ship comes into being (STU `SpacecraftCreator`): shipyard, hangar, ramp, trade,
 * gifts, NPCs and the admin only say what they want. Runs in the caller's transaction. A ship that needs
 * crew and has none starts with everything off; otherwise only the STU startup systems run.
 */
export async function commissionShip(
  manager: EntityManager,
  gameData: GameDataService,
  order: ShipCommission,
): Promise<Spacecraft> {
  const { hull, fit, load, crew, moduleState, crewRequired, ...placement } = order;
  const modules = shipFitModules(fit, moduleState);
  const ship = manager.create(Spacecraft, {
    ...placement,
    shipClassId: hull.id,
    kind: SpacecraftKind.SHIP,
    status: SpacecraftStatus.IDLE,
    alertState: AlertState.GREEN,
    operatingMode: SpacecraftOperatingMode.NORMAL,
    hull: 0, shields: 0, energy: 0, battery: 0, reactorFuel: 0, warpdrive: 0, crew: 0,
    runtimeSystems: {},
  });
  const stats = new SpacecraftStatsService(gameData);
  stats.applyStats(ship, hull, modules, await stats.warpdriveFactor(order.userId, manager));
  ship.crewRequired = crewRequired ?? shipFitCrew(gameData, hull, fit);
  ship.crewMax = Math.max(ship.crewMax, ship.crewRequired);
  fillShip(ship, load);
  ship.hull = ship.hullMax;
  if (['SHUTTLE', 'WORKBEE'].includes(hull.role)) {
    ship.shuttleCommodityId ??= gameData.getHangarShipDef?.(hull.key)?.hangarCommodityId ?? null;
  }
  await manager.save(Spacecraft, ship);

  for (const module of modules) module.spacecraftId = ship.id;
  if (modules.length) await manager.save(SpacecraftModule, modules);
  ship.modules = modules;
  ship.shipClass = hull;

  if (Array.isArray(crew)) await boardCrew(manager, gameData, ship, crew);
  else if (crew === 'CREATE') await createShipCrew(manager, gameData, ship, ship.crewRequired);

  installSpecialAbilitySystems(ship, specialAbilitySystems(modules, gameData.getAllModules()));
  initializeSpacecraftRuntimeSystems(ship);
  if (isCrewlessShip(ship)) ship.runtimeSystems = allSystemsOff(ship.runtimeSystems) ?? ship.runtimeSystems;
  return manager.save(Spacecraft, ship);
}

/** Sets every store to its share of the ship's current maximum. */
export function fillShip(ship: Spacecraft, load: keyof typeof SHIP_LOADS): void {
  const share = SHIP_LOADS[load];
  ship.energy = Math.floor(ship.energyMax * share.energy);
  ship.battery = Math.floor(ship.batteryMax * share.battery);
  ship.reactorFuel = Math.floor(ship.reactorFuelMax * share.reactorFuel);
  ship.warpdrive = Math.floor(ship.warpdriveMax * share.warpdrive);
  ship.shields = Math.floor(ship.shieldsMax * share.shields);
}

/** Creates new crew of the ship's owner aboard, droids on a droid hull. Sets `ship.crew`; the caller saves the ship. */
export async function createShipCrew(
  manager: EntityManager,
  gameData: GameDataService,
  ship: Spacecraft,
  amount: number,
): Promise<void> {
  if (amount <= 0) return;
  if (isDroidClass(ship.shipClass?.buildMode)) {
    const droids = await buildDroids(manager, ship.userId, amount);
    return boardCrew(manager, gameData, ship, droids.map(({ id }) => manager.create(CrewAssignment, { crewId: id, userId: ship.userId })));
  }
  const rollSpecies = await loadCrewSpeciesRoller(manager, ship.userId);
  const recruits: CrewAssignment[] = [];
  for (let index = 0; index < amount; index += 1) {
    const member = await manager.save(Crew, manager.create(Crew, {
      userId: ship.userId,
      name: `Crew ${ship.id}-${ship.crew + index + 1}`,
      type: CrewType.CREWMAN,
      ...rollSpecies(),
    }));
    recruits.push(manager.create(CrewAssignment, { crewId: member.id, userId: ship.userId }));
  }
  await boardCrew(manager, gameData, ship, recruits);
}

async function boardCrew(
  manager: EntityManager,
  gameData: GameDataService,
  ship: Spacecraft,
  crew: CrewAssignment[],
): Promise<void> {
  if (!crew.length) return;
  for (const assignment of crew) {
    assignment.spacecraftId = ship.id;
    assignment.colonyId = null;
    assignment.tradePostId = null;
    assignment.slot = null;
  }
  await manager.save(CrewAssignment, crew);
  ship.crew += crew.length;
  await staffCrewPositions(manager, gameData, [ship.id]);
}
