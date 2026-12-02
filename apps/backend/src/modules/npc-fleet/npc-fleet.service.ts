import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager } from 'typeorm';
import { NpcAccountService } from '../auth/npc-account.service';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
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
  shipNumber,
  type NpcOutpostDef,
} from './npc-fleet.definitions';
import { loadCrewSpeciesRoller } from '../spacecraft/crew-species';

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

  async refuel(): Promise<number> {
    const owners = await Promise.all(
      NPC_FLEET_OWNERS.map((key) => this.npcAccounts.get(key)),
    );
    const [, count] = (await this.dataSource.query(
      `UPDATE "spacecraft" SET "reactorFuel" = "reactorFuelMax"
        WHERE "userId" = ANY($1) AND "reactorFuel" < "reactorFuelMax"`,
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
    await this.raiseAlert();
    await this.parkInRealSpace();
    await this.calmCruisers();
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
          slot: CrewType.CREWMAN,
        }),
      );
    }
    if (missing > 0) {
      ship.crew += missing;
      await manager.getRepository(Spacecraft).save(ship);
    }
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
    if (systems.SHIELDS)
      systems.SHIELDS = { ...systems.SHIELDS, current: ship.shieldsMax };
    ship.reactorFuel = ship.reactorFuelMax;
    ship.alertState = AlertState.YELLOW;
    await manager.getRepository(Spacecraft).save(ship);
  }
}

