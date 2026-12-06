import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager, IsNull } from 'typeorm';
import { NpcAccountService, type NpcKey } from '../auth/npc-account.service';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import { AdminShipBuildplan } from '../spacecraft/entities/admin-ship-buildplan.entity';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { Crew, CrewType } from '../colony/entities/crew.entity';
import { FactionEntity } from '../faction/entities/faction.entity';
import { GameDataService } from '../game-data/game-data.service';
import { Fleet } from '../spacecraft/entities/fleet.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import {
  DockingPrivilege,
  DockingPrivilegeMode,
  DockingPrivilegeType,
} from '../spacecraft/entities/docking-privilege.entity';
import {
  AlertState,
  Spacecraft,
  SpacecraftKind,
  StationRole,
} from '../spacecraft/entities/spacecraft.entity';
import { createSmallCraft } from '../spacecraft/small-craft-launch';
import { initializeSpacecraftRuntimeSystems } from '../spacecraft/spacecraft-runtime-state.service';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { TradePost } from '../trade/entities/trade-post.entity';
import type { MaintenanceHandler } from '../tick/maintenance.service';
import {
  LEGACY_COLOR_TAGS,
  NPC_OUTPOSTS,
  NPC_PATROLS,
  shipNumber,
  type NpcOutpostDef,
  type NpcPatrolDef,
} from './npc-fleet.definitions';
import { loadCrewSpeciesRoller } from '../spacecraft/crew-species';
import { staffCrewPositions } from '../spacecraft/crew-positions';

/**
 * Reactor fuel (Hypermaterie, Antimaterie, Kyber-Kristalle) kept in each
 * cruiser's hold; docked pilots load their reactor from it for free.
 */
const CRUISER_FUEL_STOCK: ReadonlyArray<{ commodityId: number; amount: number }> = [
  { commodityId: 5, amount: 2000 },
  { commodityId: 6, amount: 2000 },
  { commodityId: 8, amount: 1000 },
];

/** Docking berths of a supply cruiser. */
const CRUISER_DOCK_CAPACITY = 50;

const NPC_FLEET_OWNERS = [...new Set(NPC_OUTPOSTS.map((outpost) => outpost.owner))];
/** Owners of armed (non-neutral) outposts: only these are put on alert. */
const ARMED_OWNERS = [
  ...new Set(NPC_OUTPOSTS.filter((outpost) => !outpost.neutral).map((outpost) => outpost.owner)),
];
const NEUTRAL_OWNERS = new Set(
  NPC_OUTPOSTS.filter((outpost) => outpost.neutral).map((outpost) => outpost.owner),
);

/**
 * Stations a crewed NPC cruiser plus colour-coded fighter squadrons at the
 * supply posts of Rebels and Empire. Spawning is idempotent (a missing ship or
 * fleet is created by name, existing ones are left alone) and every
 * maintenance tick tops the reactors of all NPC-owned ships up again.
 */
@Injectable()
export class NpcFleetService implements OnApplicationBootstrap, MaintenanceHandler {
  readonly name = 'NpcFleetService';
  private readonly logger = new Logger(NpcFleetService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly npcAccounts: NpcAccountService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.seed();
    } catch (error) {
      this.logger.error(
        `NPC fleet seed failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /** Hourly main tick: cruiser shields down, red alert back to yellow. */
  @Cron(CronExpression.EVERY_HOUR)
  async handleHourlyTick(): Promise<void> {
    try {
      await this.parkInRealSpace();
      await this.calmCruisers();
    } catch (error) {
      this.logger.error(
        `NPC cruiser tick failed: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  /** Maintenance tick: every NPC ship is fully refuelled. */
  async run(): Promise<string> {
    const refuelled = await this.refuel();
    const alerted = await this.raiseAlert();
    await this.parkInRealSpace();
    const calmed = await this.calmCruisers();
    return `${refuelled} NPC ships refuelled, ${alerted} put on yellow alert, ${calmed} cruisers reset`;
  }

  /** Reactor and hyperdrive of every NPC ship are filled up again. */
  async refuel(): Promise<number> {
    const owners = await Promise.all(
      NPC_FLEET_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const [, count] = (await this.dataSource.query(
      `UPDATE "spacecraft" SET "reactorFuel" = "reactorFuelMax", "warpdrive" = "warpdriveMax"
        WHERE "userId" = ANY($1)
          AND ("reactorFuel" < "reactorFuelMax" OR "warpdrive" < "warpdriveMax")`,
      [owners.map((owner) => owner.id)],
    )) as [unknown, number];
    return count ?? 0;
  }

  /**
   * NPC ships stay on yellow alert: the alert reaction fires on every enemy
   * (other faction) that arrives, never on friends or neutrals.
   */
  async raiseAlert(): Promise<number> {
    const owners = await Promise.all(
      ARMED_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const [, count] = (await this.dataSource.query(
      `UPDATE "spacecraft" SET "alertState" = $2
        WHERE "userId" = ANY($1) AND "alertState" = $3`,
      [owners.map((owner) => owner.id), AlertState.YELLOW, AlertState.GREEN],
    )) as [unknown, number];
    return count ?? 0;
  }

  /**
   * The cruisers are the user interface of their supply post: shields are
   * always down (a precondition for docking) and a red alert is lowered to
   * yellow, so the cruiser keeps shooting enemies but never blocks friends.
   */
  async calmCruisers(): Promise<number> {
    const owners = await Promise.all(
      NPC_FLEET_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const neutralIds = await this.neutralOwnerIds();
    const repo = this.dataSource.getRepository(Spacecraft);
    const cruisers = await repo
      .createQueryBuilder('ship')
      .where('ship.userId IN (:...ids)', { ids: owners.map((owner) => owner.id) })
      .andWhere('ship.kind = :kind', { kind: SpacecraftKind.STATION })
      .getMany();
    let changed = 0;
    for (const cruiser of cruisers) {
      const restocked = await this.restock(cruiser);
      if (this.calm(cruiser, neutralIds.has(cruiser.userId)) || restocked) {
        await repo.save(cruiser);
        changed++;
      }
    }
    return changed;
  }

  private async neutralOwnerIds(): Promise<Set<number>> {
    const owners = await Promise.all([...NEUTRAL_OWNERS].map((key) => this.npcAccounts.get(key)));
    return new Set(owners.map((owner) => owner.id));
  }

  /** Tops the cruiser's hold up to the fuel stock; true when anything was added. */
  private async restock(cruiser: Spacecraft): Promise<boolean> {
    const repo = this.dataSource.getRepository(CargoItem);
    let added = 0;
    for (const { commodityId, amount } of CRUISER_FUEL_STOCK) {
      const item =
        (await repo.findOneBy({ spacecraftId: cruiser.id, commodityId })) ??
        repo.create({ spacecraftId: cruiser.id, commodityId, amount: 0 });
      if (item.amount >= amount) continue;
      added += amount - item.amount;
      item.amount = amount;
      await repo.save(item);
    }
    if (!added) return false;
    cruiser.cargoUsed += added;
    cruiser.cargoMax = Math.max(cruiser.cargoMax, cruiser.cargoUsed);
    return true;
  }

  /** Returns true when the ship had to be changed. */
  private calm(cruiser: Spacecraft, neutral = false): boolean {
    let changed = false;
    if (neutral && cruiser.alertState !== AlertState.GREEN) {
      cruiser.alertState = AlertState.GREEN;
      changed = true;
    }
    const systems = initializeSpacecraftRuntimeSystems(cruiser);
    if (systems.SHIELDS?.active !== false) {
      systems.SHIELDS = { ...systems.SHIELDS!, active: false };
      cruiser.runtimeSystems = systems;
      changed = true;
    }
    if (cruiser.alertState === AlertState.RED) {
      cruiser.alertState = AlertState.YELLOW;
      changed = true;
    }
    return changed;
  }

  /** NPC ships stay on the ground: the warp drive is never left running. */
  async parkInRealSpace(): Promise<number> {
    const owners = await Promise.all(
      NPC_FLEET_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const [, count] = (await this.dataSource.query(
      `UPDATE "spacecraft"
          SET "runtimeSystems" = jsonb_set("runtimeSystems", '{WARPDRIVE,active}', 'false')
        WHERE "userId" = ANY($1) AND "runtimeSystems" #>> '{WARPDRIVE,active}' = 'true'`,
      [owners.map((owner) => owner.id)],
    )) as [unknown, number];
    return count ?? 0;
  }

  /** Renames ships and fleets spawned with colour names the client does not render. */
  private async fixLegacyColors(): Promise<void> {
    const owners = await Promise.all(
      NPC_FLEET_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const ids = owners.map((owner) => owner.id);
    for (const [old, replacement] of LEGACY_COLOR_TAGS) {
      for (const table of ['spacecraft', 'fleets']) {
        await this.dataSource.query(
          `UPDATE "${table}" SET "name" = REPLACE("name", $2, $3)
            WHERE "userId" = ANY($1) AND "name" LIKE '%' || $2 || '%'`,
          [ids, old, replacement],
        );
      }
    }
  }

  async seed(): Promise<void> {
    await this.fixLegacyColors();
    for (const outpost of NPC_OUTPOSTS) await this.seedOutpost(outpost);
    for (const patrol of NPC_PATROLS) await this.seedPatrol(patrol);
    await this.raiseAlert();
    await this.parkInRealSpace();
    await this.calmCruisers();
  }

  /** Spawns the patrol ship (once) on a random field of its zone, crewed and online. */
  private async seedPatrol(patrol: NpcPatrolDef): Promise<void> {
    const hull = await this.dataSource.getRepository(ShipClassDef).findOneBy({ key: patrol.shipClassKey });
    if (!hull) {
      this.logger.warn(`Ship class ${patrol.shipClassKey} not found`);
      return;
    }
    const owner = await this.npcAccounts.get(patrol.owner);
    // The ship carries the modules of its standard plan (computer, weapons, hangars), like a bought ship.
    const plan = await this.dataSource
      .getRepository(AdminShipBuildplan)
      .findOneBy({ shipClassId: hull.id, isStandard: true, variant: IsNull() });
    const modules = (plan?.moduleSelections ?? []).map((selection) => selection.commodityId);
    await this.removeUnarmedPatrol(owner.id, patrol.name, modules.length > 0);
    const start = await this.randomZoneLocation(patrol.zone);
    if (!start) {
      this.logger.warn(`Skipping ${patrol.name}: no ${patrol.zone} field found`);
      return;
    }
    await this.spawnIfMissing(owner.id, start, hull, patrol.name, modules);
  }

  /** A patrol ship spawned before it had modules (no computer, no weapons) is removed and spawned again. */
  private async removeUnarmedPatrol(userId: number, name: string, planAvailable: boolean): Promise<void> {
    if (!planAvailable) return;
    await this.dataSource.transaction(async (manager) => {
      const ship = await manager.getRepository(Spacecraft).findOneBy({ userId, name });
      if (!ship || (await manager.countBy(SpacecraftModule, { spacecraftId: ship.id })) > 0) return;
      const crewIds = (await manager.find(CrewAssignment, { where: { spacecraftId: ship.id } })).map((row) => row.crewId);
      await manager.delete(CrewAssignment, { spacecraftId: ship.id });
      if (crewIds.length) await manager.delete(Crew, crewIds);
      await manager.delete(Spacecraft, { id: ship.id });
      this.logger.log(`${name} had no modules and is spawned again`);
    });
  }

  /** Space location of a random passable galaxy field of the zone, optionally restricted to one layer. */
  private async randomZoneLocation(zone: string, layerId?: number): Promise<SpaceLocation | null> {
    const rows = (await this.dataSource.query(
      `SELECT sl."id" FROM "galaxy_fields" gf
         JOIN "galaxy_field_types" t ON t."id" = gf."fieldTypeId"
         JOIN "space_locations" sl ON sl."galaxyFieldId" = gf."id"
        WHERE gf."factionZone" = $1 AND t."passable" ${layerId != null ? 'AND gf."layerId" = $2' : ''}
        ORDER BY random() LIMIT 1`,
      layerId != null ? [zone, layerId] : [zone],
    )) as Array<{ id: number }>;
    return rows[0] ? this.dataSource.getRepository(SpaceLocation).findOneBy({ id: rows[0].id }) : null;
  }

  /**
   * Main tick: every patrol ship flies `stepsPerTick` fields through the passable fields of its zone, one field
   * per step and never straight back, and pays one hyperdrive point per field (refilled at the maintenance tick).
   * A ship that is somehow outside its zone is put back on a field of the zone first.
   */
  async movePatrols(): Promise<number> {
    let moved = 0;
    for (const patrol of NPC_PATROLS) {
      try {
        if (await this.movePatrol(patrol)) moved++;
      } catch (error) {
        this.logger.error(`NPC patrol ${patrol.shipClassKey} failed: ${error instanceof Error ? error.message : error}`);
      }
    }
    return moved;
  }

  private async movePatrol(patrol: NpcPatrolDef): Promise<boolean> {
    const owner = await this.npcAccounts.get(patrol.owner);
    const repo = this.dataSource.getRepository(Spacecraft);
    const ship = await repo.findOneBy({ userId: owner.id, name: patrol.name });
    if (!ship) return false;
    type Cell = { cx: number; cy: number; layerId: number; locationId: number };
    const cellOf = async (locationId: number): Promise<(Cell & { zone: string }) | null> => {
      const rows = (await this.dataSource.query(
        `SELECT gf."cx", gf."cy", gf."layerId", sl."id" AS "locationId", gf."factionZone" AS "zone"
           FROM "space_locations" sl
           LEFT JOIN "system_fields" sf ON sf."id" = sl."systemFieldId"
           LEFT JOIN "star_systems" ss ON ss."id" = sf."starSystemId"
           JOIN "galaxy_fields" gf ON (gf."id" = sl."galaxyFieldId")
             OR (ss."id" IS NOT NULL AND gf."cx" = ss."cx" AND gf."cy" = ss."cy" AND gf."layerId" = ss."layerId")
          WHERE sl."id" = $1 LIMIT 1`,
        [locationId],
      )) as Array<Cell & { zone: string }>;
      return rows[0] ?? null;
    };
    let here = await cellOf(ship.locationId);
    if (!here || here.zone !== patrol.zone) {
      const back = await this.randomZoneLocation(patrol.zone, here?.layerId);
      if (!back) return false;
      here = await cellOf(back.id);
      if (!here) return false;
    }
    const visited = new Set<string>([`${here.cx}|${here.cy}`]);
    let previous: string | null = null;
    let steps = 0;
    let warpdrive = ship.warpdrive;
    while (steps < patrol.stepsPerTick && warpdrive > 0) {
      const options = (await this.dataSource.query(
        `SELECT gf."cx", gf."cy", gf."layerId", sl."id" AS "locationId"
           FROM "galaxy_fields" gf
           JOIN "galaxy_field_types" t ON t."id" = gf."fieldTypeId"
           JOIN "space_locations" sl ON sl."galaxyFieldId" = gf."id"
          WHERE gf."layerId" = $1 AND gf."factionZone" = $2 AND t."passable"
            AND ((gf."cx" = $3 AND gf."cy" IN ($4 - 1, $4 + 1)) OR (gf."cy" = $4 AND gf."cx" IN ($3 - 1, $3 + 1)))`,
        [here.layerId, patrol.zone, here.cx, here.cy],
      )) as Cell[];
      const fresh = options.filter((cell) => !visited.has(`${cell.cx}|${cell.cy}`));
      const notBack = options.filter((cell) => `${cell.cx}|${cell.cy}` !== previous);
      const pool = fresh.length ? fresh : notBack.length ? notBack : options;
      if (!pool.length) break;
      const next = pool[Math.floor(Math.random() * pool.length)];
      previous = `${here.cx}|${here.cy}`;
      here = { ...next, zone: patrol.zone };
      visited.add(`${here.cx}|${here.cy}`);
      steps++;
      warpdrive--;
    }
    if (steps === 0 && here.locationId === ship.locationId) return false;
    await repo.update(ship.id, { locationId: here.locationId, warpdrive });
    return true;
  }

  private async seedOutpost(outpost: NpcOutpostDef): Promise<void> {
    const post = await this.dataSource
      .getRepository(TradePost)
      .findOneBy({ name: outpost.tradePostName });
    const location = post
      ? await this.dataSource
          .getRepository(SpaceLocation)
          .findOneBy({ id: post.locationId })
      : null;
    if (!location) {
      this.logger.warn(`Skipping ${outpost.tradePostName}: location not found`);
      return;
    }
    const owner = await this.npcAccounts.get(outpost.owner);
    const classes = this.dataSource.getRepository(ShipClassDef);
    const classByKey = async (key: string) => {
      const found = await classes.findOneBy({ key });
      if (!found) this.logger.warn(`Ship class ${key} not found`);
      return found;
    };

    const flagshipClass = await classByKey(outpost.flagship.shipClassKey);
    if (flagshipClass) {
      const cruiser = await this.spawnIfMissing(
        owner.id,
        location,
        flagshipClass,
        outpost.flagship.name,
      );
      await this.makeSupplyStation(cruiser, owner.factionId, post!, outpost.neutral === true);
    }

    for (const squadron of outpost.squadrons) {
      const hull = await classByKey(squadron.shipClassKey);
      if (!hull) continue;
      const ships: Spacecraft[] = [];
      for (let index = 0; index < squadron.count; index++) {
        ships.push(
          await this.spawnIfMissing(
            owner.id,
            location,
            hull,
            `${squadron.shipPrefix} ${shipNumber(index)}`,
          ),
        );
      }
      await this.ensureFleet(owner.id, squadron.fleetName, ships);
    }
  }

  /**
   * Turns the cruiser into the docking station of the supply post: it gets
   * berths, lets the owner's faction dock, and carries the trade post.
   */
  private async makeSupplyStation(
    cruiser: Spacecraft,
    factionId: number | null,
    post: TradePost,
    neutral: boolean,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Spacecraft);
      const ship = await repo.findOneByOrFail({ id: cruiser.id });
      ship.kind = SpacecraftKind.STATION;
      ship.stationRole = ship.stationRole ?? StationRole.OUTPOST;
      ship.dockCapacity = Math.max(ship.dockCapacity, CRUISER_DOCK_CAPACITY);
      this.calm(ship, neutral);
      await repo.save(ship);
      // A neutral port is open to every faction, a supply post only to its own.
      const dockingFactionIds = neutral
        ? (await manager.getRepository(FactionEntity).find()).map((faction) => faction.id)
        : factionId !== null
          ? [factionId]
          : [];
      const privileges = manager.getRepository(DockingPrivilege);
      for (const targetId of dockingFactionIds) {
        const rule = {
          stationId: ship.id,
          targetType: DockingPrivilegeType.FACTION,
          targetId,
          mode: DockingPrivilegeMode.ALLOW,
        };
        if (!(await privileges.existsBy(rule))) await privileges.save(privileges.create(rule));
      }
      await manager
        .getRepository(TradePost)
        .update({ id: post.id }, { stationId: ship.id });
    });
  }

  private async spawnIfMissing(
    userId: number,
    location: SpaceLocation,
    hull: ShipClassDef,
    name: string,
    moduleCommodityIds?: readonly number[],
  ): Promise<Spacecraft> {
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .getRepository(Spacecraft)
        .findOneBy({ userId, name });
      if (existing) {
        // Ships spawned before they were crewed: crew them and bring them online.
        if (existing.crew < Math.min(existing.crewRequired, existing.crewMax)) {
          await this.crew(manager, existing, userId);
          await this.bringOnline(manager, existing);
        }
        return existing;
      }
      const ship = await createSmallCraft(
        manager,
        hull,
        { name, userId, locationId: location.id, location },
        this.gameData,
        moduleCommodityIds,
      );
      await this.crew(manager, ship, userId);
      await this.bringOnline(manager, ship);
      return ship;
    });
  }

  private async ensureFleet(
    userId: number,
    name: string,
    ships: Spacecraft[],
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const fleetRepo = manager.getRepository(Fleet);
      const fleet =
        (await fleetRepo.findOneBy({ userId, name })) ??
        (await fleetRepo.save(
          fleetRepo.create({ userId, name, leaderId: ships[0].id }),
        ));
      const loose = ships.filter((ship) => ship.fleetId !== fleet.id).map((s) => s.id);
      if (loose.length)
        await manager.getRepository(Spacecraft).update(loose, { fleetId: fleet.id });
    });
  }

  private async crew(manager: EntityManager, ship: Spacecraft, userId: number) {
    const missing = Math.min(ship.crewRequired, ship.crewMax) - ship.crew;
    const rollSpecies = await loadCrewSpeciesRoller(manager, userId);
    for (let index = 0; index < missing; index++) {
      const member = await manager.getRepository(Crew).save(
        manager.getRepository(Crew).create({
          userId,
          name: `Besatzung ${ship.id}-${ship.crew + index + 1}`,
          type: CrewType.CREWMAN,
          ...rollSpecies(),
        }),
      );
      await manager.getRepository(CrewAssignment).save(
        manager.getRepository(CrewAssignment).create({
          crewId: member.id,
          userId,
          colonyId: null,
          spacecraftId: ship.id,
          slot: null,
        }),
      );
    }
    if (missing > 0) {
      ship.crew += missing;
      await manager.getRepository(Spacecraft).save(ship);
      await staffCrewPositions(manager, this.gameData, [ship.id]);
    }
  }

  /**
   * Ein NPC-Schiff, das nur `visibleTo` sieht (Auftrag des Hutten, z. B. Kurierschiff). Bemannt, einsatzbereit,
   * Alarmstufe Grün. Bei Zerstörung entsteht ein privates Wrack.
   */
  async spawnPrivateShip(input: {
    owner: NpcKey;
    hullKey: string;
    name: string;
    locationId: number;
    /** Nur dieser Spieler sieht das Schiff; `null` = für alle sichtbar (z. B. Jäger-Wellen). */
    visibleTo: number | null;
    cargo?: Array<{ commodityId: number; amount: number }>;
    /** Standardmäßig die Module des Standard-Bauplans der Klasse; `false` = ohne Module. */
    standardPlan?: boolean;
    /** Hülle, deren Standard-Bauplan die Module liefert, wenn die Klasse selbst keinen hat (Rumpfkopien). */
    planHullKey?: string;
    /** Alarmstufe; Standard Grün. */
    alert?: AlertState;
  }): Promise<Spacecraft> {
    const owner = await this.npcAccounts.get(input.owner);
    return this.dataSource.transaction(async (manager) => {
      const hull = await manager.getRepository(ShipClassDef).findOneByOrFail({ key: input.hullKey });
      const location = await manager.getRepository(SpaceLocation).findOneByOrFail({ id: input.locationId });
      const planRepo = manager.getRepository(AdminShipBuildplan);
      let plan =
        input.standardPlan === false
          ? null
          : await planRepo.findOneBy({ shipClassId: hull.id, isStandard: true });
      if (!plan && input.standardPlan !== false && input.planHullKey) {
        const planHull = await manager.getRepository(ShipClassDef).findOneBy({ key: input.planHullKey });
        plan = planHull ? await planRepo.findOneBy({ shipClassId: planHull.id, isStandard: true }) : null;
      }
      const ship = await createSmallCraft(
        manager,
        hull,
        { name: input.name, userId: owner.id, locationId: location.id, location },
        this.gameData,
        plan?.moduleSelections.map((selection) => selection.commodityId),
      );
      await this.crew(manager, ship, owner.id);
      await this.bringOnline(manager, ship);
      ship.alertState = input.alert ?? AlertState.GREEN;
      ship.privateToUserId = input.visibleTo;
      let used = 0;
      for (const item of input.cargo ?? []) {
        await manager.getRepository(CargoItem).save(
          manager.getRepository(CargoItem).create({ spacecraftId: ship.id, commodityId: item.commodityId, amount: item.amount }),
        );
        used += item.amount;
      }
      ship.cargoUsed = used;
      return manager.getRepository(Spacecraft).save(ship);
    });
  }

  /** Entfernt ein mit `spawnPrivateShip` angelegtes Schiff samt Besatzung (Fracht und Module fallen per Cascade). */
  async removePrivateShip(shipId: number, visibleTo: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const ship = await manager.getRepository(Spacecraft).findOneBy({ id: shipId, privateToUserId: visibleTo });
      if (ship) await this.deleteShip(manager, ship);
    });
  }

  /** Entfernt ein öffentliches, mit `spawnPrivateShip({ visibleTo: null })` angelegtes Schiff des NPC (z. B. Jäger-Wellen). */
  async removePublicNpcShip(shipId: number, owner: NpcKey): Promise<void> {
    const account = await this.npcAccounts.get(owner);
    await this.dataSource.transaction(async (manager) => {
      const ship = await manager.getRepository(Spacecraft).findOneBy({ id: shipId, userId: account.id });
      if (ship && ship.privateToUserId == null) await this.deleteShip(manager, ship);
    });
  }

  private async deleteShip(manager: EntityManager, ship: Spacecraft): Promise<void> {
    const assignments = await manager.getRepository(CrewAssignment).find({ where: { spacecraftId: ship.id } });
    await manager.getRepository(CrewAssignment).delete({ spacecraftId: ship.id });
    const crewIds = assignments.map((assignment) => assignment.crewId);
    if (crewIds.length) await manager.getRepository(Crew).delete(crewIds);
    await manager.getRepository(Spacecraft).delete({ id: ship.id });
  }

  /** Ready to fly: full shields, every installed system running, reactor full. */
  private async bringOnline(manager: EntityManager, ship: Spacecraft) {
    const systems = initializeSpacecraftRuntimeSystems(ship);
    for (const state of Object.values(systems)) {
      if (state) {
        state.active = true;
        state.integrity = 100;
        state.cooldown = 0;
      }
    }
    if (systems.WARPDRIVE) systems.WARPDRIVE = { ...systems.WARPDRIVE, active: false };
    ship.runtimeSystems = systems;
    ship.shields = ship.shieldsMax;
    ship.reactorFuel = ship.reactorFuelMax;
    ship.alertState = AlertState.YELLOW;
    await manager.getRepository(Spacecraft).save(ship);
  }
}

