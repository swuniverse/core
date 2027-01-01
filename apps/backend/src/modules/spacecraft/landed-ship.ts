import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ColonyShipBuildplan } from '../colony/entities/colony-ship-buildplan.entity';
import type { GameDataService } from '../game-data/game-data.service';
import type { ShipClassDef } from './entities/ship-class-def.entity';
import type { Spacecraft } from './entities/spacecraft.entity';
import type { SpacecraftModule } from './entities/spacecraft-module.entity';
import { SpacecraftTorpedoStorage } from './entities/spacecraft-torpedo-storage.entity';
import type { ModuleFit } from './ship-commissioning';
import { hangarCrewRequired, hangarFit } from './small-craft-launch';

/**
 * A ship in a colony hangar or on a ramp. It counts as one hull good in `amount` and stays the ship it was: only a
 * refit changes its modules. Hulls without an entry are new ones and start with the standard equipment.
 */
export interface LandedShip {
  key: string;
  name: string;
  fit: ModuleFit[];
  crewRequired: number;
  buildPlanId: number | null;
  torpedoes: Array<Pick<SpacecraftTorpedoStorage, 'torpedoTypeId' | 'commodityId' | 'amount' | 'isActive'>>;
  /** A shipyard is refitting it; it stays in the hangar until the job is finished or cancelled. */
  refitting?: boolean;
}

/** Hull goods in a storage or hold. */
export interface HullRow {
  amount: number;
  landedShips?: LandedShip[];
}

/** What a landing ship leaves behind besides its hull good, or null when it equals a new hull. Landing repairs it. */
export async function toLandedShip(
  manager: EntityManager,
  gameData: GameDataService,
  hull: ShipClassDef,
  ship: Pick<Spacecraft, 'id' | 'name' | 'crewRequired' | 'buildPlanId'>,
  modules: ReadonlyArray<ModuleFit>,
): Promise<LandedShip | null> {
  const torpedoes = (await manager.find(SpacecraftTorpedoStorage, { where: { spacecraftId: ship.id }, order: { id: 'ASC' } }))
    .filter(({ amount }) => amount > 0)
    .map(({ torpedoTypeId, commodityId, amount, isActive }) => ({ torpedoTypeId, commodityId, amount, isActive }));
  const crewRequired = ship.crewRequired ?? hangarCrewRequired(gameData, hull);
  const kinds = (fit: ReadonlyArray<ModuleFit>) => fit.map(({ moduleType, level }) => `${moduleType}:${level}`).sort().join('|');
  if (
    !torpedoes.length &&
    ship.name === hull.name &&
    crewRequired === hangarCrewRequired(gameData, hull) &&
    kinds(modules) === kinds(hangarFit(gameData, hull))
  )
    return null;
  return {
    key: randomUUID(),
    name: ship.name,
    fit: modules.map(({ slotId, moduleType, category, level }) => ({ slotId: slotId ?? null, moduleType, category, level })),
    crewRequired,
    buildPlanId: ship.buildPlanId ?? null,
    torpedoes,
  };
}

/** The modules of a landed ship as the intact module rows it would have in space. */
export const landedModules = (ship: Pick<LandedShip, 'fit'>): SpacecraftModule[] =>
  ship.fit.map((module, id) => ({ ...module, id, integrity: 100 }) as SpacecraftModule);

function assertNotRefitting(ship: LandedShip): void {
  if (ship.refitting) throw new BadRequestException(`${ship.name} wird gerade umgerüstet`);
}

/** A new hull as the ship it would start as, so that a shipyard can refit it. */
export const newHullAsShip = (gameData: GameDataService, hull: ShipClassDef): LandedShip => ({
  key: randomUUID(),
  name: hull.name,
  fit: hangarFit(gameData, hull).map(({ slotId, moduleType, category, level }) => ({ slotId: slotId ?? null, moduleType, category, level })),
  crewRequired: hangarCrewRequired(gameData, hull),
  buildPlanId: null,
  torpedoes: [],
});

/** New hulls in a row, without the landed ships. */
export const newHulls = (row: HullRow | null | undefined): number =>
  Math.max(0, (row?.amount ?? 0) - (row?.landedShips?.length ?? 0));

/**
 * The ship a start takes: the chosen one, or null for a new hull. Without a choice a landed ship only starts when
 * there is no new hull.
 */
export function pickLandedShip(row: HullRow | null | undefined, key?: string): LandedShip | null {
  const ships = row?.landedShips ?? [];
  if (key) {
    const chosen = ships.find((ship) => ship.key === key);
    if (!chosen) throw new BadRequestException('Dieses Schiff steht nicht mehr im Hangar');
    assertNotRefitting(chosen);
    return chosen;
  }
  if (newHulls(row) > 0 || !ships.length) return null;
  const ready = ships.find((ship) => !ship.refitting) ?? ships[0];
  assertNotRefitting(ready);
  return ready;
}

/** Landed ships that have to go along once `amount` has been lowered: new hulls leave first. */
export function takeSurplusShips(row: HullRow): LandedShip[] {
  const ships = row.landedShips ?? [];
  if (ships.length <= row.amount) return [];
  ships.slice(row.amount).forEach(assertNotRefitting);
  row.landedShips = ships.slice(0, row.amount);
  return ships.slice(row.amount);
}

/** Goods transport moves new hulls only; a landed ship would lose its equipment on the way. */
export function assertNoLandedShipTaken(row: HullRow): void {
  const ship = row.landedShips?.[row.amount];
  if (ship) throw new BadRequestException(`${ship.name} ist ein gelandetes Schiff und keine Fracht. Starte es zuerst`);
}

/** Puts the torpedoes back aboard the started ship. */
export async function restoreTorpedoes(manager: EntityManager, ship: Spacecraft, landed: LandedShip): Promise<void> {
  if (landed.torpedoes.length)
    await manager.save(
      SpacecraftTorpedoStorage,
      landed.torpedoes.map((row) => manager.create(SpacecraftTorpedoStorage, { ...row, spacecraftId: ship.id })),
    );
}

/** The buildplan of the ship, while the player who starts it still owns it. */
export const landedBuildPlan = async (manager: EntityManager, landed: LandedShip, userId: number): Promise<number | null> =>
  landed.buildPlanId != null && (await manager.existsBy(ColonyShipBuildplan, { id: landed.buildPlanId, userId }))
    ? landed.buildPlanId
    : null;
