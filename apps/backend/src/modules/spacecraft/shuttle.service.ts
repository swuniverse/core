import { staffCrewPositions } from './crew-positions';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Faction,
  type ShuttleManagementDto,
  type SpacecraftRuntimeSystemsDto,
} from '@swuniverse/shared';
import { DataSource, EntityManager, In, QueryFailedError } from 'typeorm';
import { GameDataService } from '../game-data/game-data.service';
import { HANGAR_MODULE_NAMES } from '../game-data/ship-class-rules';
import { User } from '../auth/user.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { ColonyStatsService } from '../colony/colony-stats.service';
import { COLONY_FUNCTION_IDS } from '../colony/colony.constants';
import { ColonyEconomyService } from '../colony/colony-economy.service';
import { ColonyCrewService } from '../colony/colony-crew.service';
import {
  MessagingService,
  type TransactionalNotifications,
} from '../messaging/messaging.service';
import { MessageFolder } from '../messaging/message-folder';
import { Spacecraft, SpacecraftKind } from './entities/spacecraft.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { matchesColonyOrbit } from './spacecraft-field';
import { assertStationCanManageShips } from './station-ship-management.policy';
import {
  initializeSpacecraftRuntimeSystems,
  isCoolingDown,
} from './spacecraft-runtime-state.service';
import { commissionShip } from './ship-commissioning';
import { prepareSmallCraft } from './small-craft-launch';
import { spacecraftMessageTarget } from './spacecraft-status.util';
import { type LandedShip, landedBuildPlan, newHulls, pickLandedShip, restoreTorpedoes, takeSurplusShips, toLandedShip } from './landed-ship';
import { putInHold, takeShuttles } from './ship-hold';

const readLock = {
  mode: 'pessimistic_read' as const,
  onLocked: 'nowait' as const,
};
const writeLock = {
  mode: 'pessimistic_write' as const,
  onLocked: 'nowait' as const,
};

@Injectable()
export class ShuttleService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly colonyStats: ColonyStatsService,
    private readonly colonyEconomy: ColonyEconomyService,
    private readonly colonyCrew: ColonyCrewService,
    private readonly messaging: MessagingService,
  ) {}

  async get(id: number, userId: number): Promise<ShuttleManagementDto> {
    const manager = this.dataSource.manager;
    const ship = await this.load(manager, id, userId);
    const cargo = await this.cargo(manager, id);
    const roster = await this.crew(manager, id);
    const blockReason =
      this.rampReason(ship) ?? this.actorReason(ship, roster.length);
    const stored: ShuttleManagementDto['stored'] = [];
    for (const row of cargo.filter(
      (row) =>
        row.amount > 0 && this.gameData.isSmallCraftCommodity(row.commodityId),
    )) {
      const hull = await this.classForCommodity(
        manager,
        row.commodityId,
        userId,
      );
      if (!hull) continue;
      const entry = (landed: LandedShip | null, amount: number) => {
        const plan = prepareSmallCraft(hull, this.gameData, landed);
        return {
          commodityId: row.commodityId,
          landedKey: landed?.key,
          name: landed?.name ?? this.gameData.getCommodity(row.commodityId)?.name ?? hull.name,
          amount,
          energyCost: plan.energyCost,
          crewRequired: plan.crewRequired,
          blockReason:
            blockReason ??
            (ship.energy < plan.energyCost
              ? `${plan.energyCost} Energie erforderlich`
              : roster.filter((member) => member.userId === userId).length - ship.crewRequired < plan.crewRequired
                ? 'Nicht genug freie Crew'
                : null),
        };
      };
      stored.push(...(row.landedShips ?? []).map((landed) => entry(landed, 1)));
      if (newHulls(row) > 0) stored.push(entry(null, newHulls(row)));
    }
    const nearby: ShuttleManagementDto['nearby'] = [];
    if (!this.rampReason(ship)) {
      const candidates = await manager.find(Spacecraft, {
        where: { locationId: ship.locationId, userId },
        order: { id: 'ASC' },
      });
      for (const candidate of candidates) {
        if (candidate.id === ship.id) continue;
        const target = await this.load(manager, candidate.id, userId);
        if (!this.isShuttle(target)) continue;
        nearby.push({
          id: target.id,
          name: target.name,
          blockReason: await this.storeReason(
            manager,
            ship,
            target,
            cargo,
            roster,
          ),
        });
      }
    }
    const colonies: ShuttleManagementDto['colonies'] = [];
    if (this.isShuttle(ship)) {
      const candidates = await manager.find(Colony, {
        where: { userId, isAbandoned: false },
        relations: ['systemField'],
        order: { id: 'ASC' },
      });
      for (const candidate of candidates) {
        if (!matchesColonyOrbit(ship, candidate)) continue;
        const colony = await this.colony(manager, candidate.id, userId);
        colonies.push({
          id: colony.id,
          name: colony.name,
          blockReason: await this.landReason(
            manager,
            ship,
            colony,
            cargo,
            roster,
          ),
        });
      }
    }
    return {
      isShuttle: this.isShuttle(ship),
      capacity: this.capacity(ship),
      storedCount: this.storedCount(cargo),
      blockReason,
      stored,
      nearby,
      colonies,
    };
  }

  /** Existing colony ramp transfers share the same locks and slot accounting. */
  async transferStored(
    colonyId: number,
    userId: number,
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ): Promise<{ message: string }> {
    return this.transaction(async ({ manager }) => {
      const colony = await this.colony(manager, colonyId, userId, true);
      const ship = await this.load(manager, shipId, userId, true);
      if (!matchesColonyOrbit(ship, colony))
        throw new BadRequestException('Schiff ist nicht im Kolonieorbit');
      const amounts = this.transferAmounts(ship, items);
      const cargo = await this.cargo(manager, shipId, true);
      const storage = await manager.find(ColonyStorage, {
        where: { colonyId },
        order: { id: 'ASC' },
        lock: writeLock,
      });
      const lines = await this.moveStored(manager, ship, cargo, amounts, {
        rows: storage,
        max: this.colonyStats.calculateSummary(colony).effectiveStorageMax,
        label: 'Kolonie',
        create: (commodityId) =>
          manager.create(ColonyStorage, { colonyId, commodityId, amount: 0 }),
      });
      return { message: lines.join('\n') || 'Keine Änderung' };
    });
  }

  /**
   * STU `B_MANAGE_SHUTTLES` at a station: shuttles move between station cargo and
   * a docked ship. Foreign ships may only receive shuttles; their owner gets a PM.
   */
  async transferStationStored(
    stationId: number,
    userId: number,
    shipId: number,
    items: Array<{ commodityId: number; amount: number }>,
  ): Promise<{ message: string }> {
    return this.transaction(async (transaction) => {
      const { manager } = transaction;
      const station = await manager.findOne(Spacecraft, {
        where: { id: stationId, userId, kind: SpacecraftKind.STATION },
        lock: writeLock,
      });
      if (!station) throw new NotFoundException('Station nicht gefunden');
      assertStationCanManageShips(station);
      const ship = await this.load(manager, shipId, null, true);
      const systems = ship.runtimeSystems as SpacecraftRuntimeSystemsDto;
      if (ship.dockedAtId !== station.id || systems.CLOAK?.active)
        throw new BadRequestException(
          'Schiff ist nicht an der Station angedockt',
        );
      const foreign = ship.userId !== station.userId;
      const amounts = this.transferAmounts(ship, items);
      if (foreign && [...amounts.values()].some((amount) => amount < 0))
        throw new BadRequestException(
          'Von fremden Schiffen können keine Shuttles entnommen werden',
        );
      const [stationCargo, cargo] = [
        await this.cargo(manager, station.id, true),
        await this.cargo(manager, shipId, true),
      ];
      const lines = await this.moveStored(manager, ship, cargo, amounts, {
        rows: stationCargo,
        max: station.cargoMax,
        label: 'Station',
        create: (commodityId) =>
          manager.create(CargoItem, {
            spacecraftId: station.id,
            commodityId,
            amount: 0,
          }),
      });
      if (foreign && lines.length)
        await this.messaging.sendSystem(
          ship.userId,
          `Die Station ${station.name} transferiert Shuttles\n${lines.join('\n')}`,
          undefined,
          MessageFolder.SHIP,
          spacecraftMessageTarget(ship),
          false,
          transaction,
        );
      return { message: lines.join('\n') || 'Keine Änderung' };
    });
  }

  private transferAmounts(
    ship: Spacecraft,
    items: Array<{ commodityId: number; amount: number }>,
  ): Map<number, number> {
    const reason = this.rampReason(ship);
    if (reason) throw new BadRequestException(reason);
    const amounts = new Map<number, number>();
    for (const item of items ?? []) {
      if (
        !Number.isInteger(item?.commodityId) ||
        !Number.isInteger(item?.amount) ||
        !this.gameData.isSmallCraftCommodity(item.commodityId)
      )
        throw new BadRequestException('Ungültige Shuttle-Ware oder Menge');
      amounts.set(
        item.commodityId,
        (amounts.get(item.commodityId) ?? 0) + item.amount,
      );
    }
    return amounts;
  }

  /**
   * Positive amounts move from the depot (colony/station) to the ship. Like STU
   * `ManageShuttles`, slots and source stock reject the request, while missing
   * storage space shortens each transfer in order; returns one line per type.
   */
  private async moveStored<T extends { commodityId: number; amount: number; landedShips?: LandedShip[] }>(
    manager: EntityManager,
    ship: Spacecraft,
    cargo: CargoItem[],
    amounts: Map<number, number>,
    depot: {
      rows: T[];
      max: number;
      label: string;
      create: (commodityId: number) => T;
    },
  ): Promise<string[]> {
    const delta = [...amounts.values()].reduce(
      (sum, amount) => sum + amount,
      0,
    );
    if (this.storedCount(cargo) + delta > this.capacity(ship))
      throw new BadRequestException('Shuttleplätze sind belegt');
    for (const [commodityId, amount] of amounts) {
      const source =
        amount > 0
          ? depot.rows.find((row) => row.commodityId === commodityId)
          : cargo.find((row) => row.commodityId === commodityId);
      if ((source?.amount ?? 0) < Math.abs(amount))
        throw new BadRequestException('Nicht genug Shuttles im Quelllager');
    }
    let shipFree = ship.cargoMax - this.cargoUsed(cargo);
    let depotFree = depot.max - this.cargoUsed(depot.rows);
    const lines: string[] = [];
    for (const [commodityId, wanted] of amounts) {
      if (!wanted) continue;
      const name =
        this.gameData.getCommodity(commodityId)?.name ?? `Ware #${commodityId}`;
      const direction = wanted > 0 ? 'zur' : 'von der';
      const free = wanted > 0 ? shipFree : depotFree;
      if (free <= 0) {
        lines.push(
          `Transfer von ${Math.abs(wanted)} ${name} ${direction} ${ship.name} nicht möglich - kein freier Lagerplatz${wanted > 0 ? '' : ` auf ${depot.label}`} vorhanden`,
        );
        continue;
      }
      const amount = Math.sign(wanted) * Math.min(Math.abs(wanted), free);
      shipFree -= amount;
      depotFree += amount;
      lines.push(
        Math.abs(amount) < Math.abs(wanted)
          ? `Es wurden nur ${Math.abs(amount)} ${name} ${direction} ${ship.name} transferiert (Lagerplatz begrenzt)`
          : `Es wurden ${Math.abs(amount)} ${name} ${direction} ${ship.name} transferiert`,
      );
      let depotRow = depot.rows.find((row) => row.commodityId === commodityId);
      if (!depotRow) {
        depotRow = depot.create(commodityId);
        depot.rows.push(depotRow);
      }
      depotRow.amount -= amount;
      if (amount > 0) await putInHold(manager, ship.id, commodityId, amount, undefined, takeSurplusShips(depotRow));
      else {
        const landed = await takeShuttles(manager, ship.id, commodityId, -amount);
        if (landed.length) depotRow.landedShips = [...(depotRow.landedShips ?? []), ...landed];
      }
    }
    await manager.save(depot.rows);
    return lines;
  }

  async launch(
    id: number,
    userId: number,
    commodityId: number,
    landedKey?: string,
  ): Promise<{ shipId: number }> {
    return this.transaction(async (transaction) => {
      const manager = transaction.manager;
      const carrier = await this.load(manager, id, userId, true);
      const roster = await this.crew(manager, id, true);
      const reason =
        this.rampReason(carrier) ?? this.actorReason(carrier, roster.length);
      if (reason) throw new BadRequestException(reason);
      const hull = await this.classForCommodity(manager, commodityId, userId);
      if (!hull)
        throw new BadRequestException('Diese Ware ist kein startbares Shuttle');
      const cargo = await this.cargo(manager, id, true);
      const row = cargo.find((row) => row.commodityId === commodityId);
      if (!row || row.amount < 1)
        throw new BadRequestException('Kein Shuttle im Lager');
      const landed = pickLandedShip(row, landedKey);
      const plan = prepareSmallCraft(hull, this.gameData, landed);
      const own = roster.filter((row) => row.userId === userId);
      if (own.length - carrier.crewRequired < plan.crewRequired)
        throw new BadRequestException('Nicht genug freie Crew');
      if (carrier.energy < plan.energyCost)
        throw new BadRequestException(`${plan.energyCost} Energie erforderlich`);
      const shuttle = await commissionShip(manager, this.gameData, {
        hull,
        name: landed?.name ?? hull.name,
        userId,
        locationId: carrier.locationId,
        buildPlanId: landed ? await landedBuildPlan(manager, landed, userId) : null,
        crewRequired: plan.crewRequired,
        shuttleCommodityId: commodityId,
        fit: plan.fit,
        load: 'LAUNCH',
        crew: plan.crewRequired ? own.slice(-plan.crewRequired) : [],
      });
      carrier.energy -= plan.energyCost;
      carrier.crew = roster.length - plan.crewRequired;
      initializeSpacecraftRuntimeSystems(carrier);
      if (landed) await restoreTorpedoes(manager, shuttle, landed);
      await takeShuttles(manager, id, commodityId, 1, landed?.key);
      await manager.save(carrier);
      await this.notify(
        carrier,
        `${shuttle.name} wurde gestartet.`,
        transaction,
      );
      return { shipId: shuttle.id };
    });
  }

  async store(id: number, userId: number, targetId: number): Promise<void> {
    await this.transaction(async (transaction) => {
      const manager = transaction.manager;
      if (id === targetId)
        throw new BadRequestException(
          'Ein Shuttle kann sich nicht selbst aufnehmen',
        );
      // Stable ship lock order; all following locks fail fast to avoid colony/ship inversions.
      await manager.find(Spacecraft, {
        where: { id: In([id, targetId]) },
        order: { id: 'ASC' },
        lock: writeLock,
      });
      const carrier = await this.load(manager, id, userId, true);
      const target = await this.load(manager, targetId, userId, true);
      const cargo = await this.cargo(manager, id, true);
      const roster = await this.crew(manager, id, true);
      const reason = await this.storeReason(
        manager,
        carrier,
        target,
        cargo,
        roster,
        true,
      );
      if (reason) throw new BadRequestException(reason);
      const targetCargo = await this.cargo(manager, targetId, true);
      const targetCrew = await this.crew(manager, targetId, true);
      const commodityId = this.commodityForShip(target)!;
      const landed = await toLandedShip(manager, this.gameData, target.shipClass, target, target.modules);
      for (const row of [...targetCargo, { commodityId, amount: 1, landedShips: landed ? [landed] : [] }])
        await putInHold(manager, id, row.commodityId, Math.max(0, row.amount), undefined, row.landedShips);
      for (const assignment of targetCrew) {
        assignment.spacecraftId = id;
        assignment.slot = null;
      }
      if (targetCrew.length) await manager.save(targetCrew);
      await staffCrewPositions(manager, this.gameData, [id]);
      carrier.crew = roster.length + targetCrew.length;
      await manager.save(carrier);
      await manager.delete(Spacecraft, targetId);
      await this.notify(
        carrier,
        `${target.name} wurde aufgenommen.`,
        transaction,
      );
    });
  }

  async land(id: number, userId: number, colonyId: number): Promise<void> {
    await this.transaction(async (transaction) => {
      const manager = transaction.manager;
      const colony = await this.colony(manager, colonyId, userId, true);
      const shuttle = await this.load(manager, id, userId, true);
      const cargo = await this.cargo(manager, id, true);
      const roster = await this.crew(manager, id, true);
      const reason = await this.landReason(
        manager,
        shuttle,
        colony,
        cargo,
        roster,
        true,
      );
      if (reason) throw new BadRequestException(reason);
      const storage = await manager.find(ColonyStorage, {
        where: { colonyId },
        order: { id: 'ASC' },
        lock: writeLock,
      });
      const landed = await toLandedShip(manager, this.gameData, shuttle.shipClass, shuttle, shuttle.modules);
      const items = [
        ...cargo,
        { commodityId: this.commodityForShip(shuttle)!, amount: 1, landedShips: landed ? [landed] : [] },
      ];
      for (const item of items) {
        let row = storage.find((row) => row.commodityId === item.commodityId);
        if (!row) {
          row = manager.create(ColonyStorage, {
            colonyId,
            commodityId: item.commodityId,
            amount: 0,
          });
          storage.push(row);
        }
        row.amount += item.amount;
        if (item.landedShips?.length) row.landedShips = [...(row.landedShips ?? []), ...item.landedShips];
      }
      await manager.save(storage);
      for (const assignment of roster) {
        assignment.spacecraftId = null;
        assignment.colonyId = colonyId;
        assignment.slot = null;
      }
      if (roster.length) await manager.save(roster);
      if (colony.changeable) {
        colony.changeable.trainedCrew = await manager.countBy(CrewAssignment, {
          colonyId,
        });
        await manager.save(colony.changeable);
      }
      await manager.delete(Spacecraft, id);
      await this.notify(shuttle, `Auf ${colony.name} gelandet.`, transaction);
    });
  }

  /** Ramp capacity and block reason; `ship` needs `modules` and `shipClass`. */
  rampStatus(ship: Spacecraft): { capacity: number; blockReason: string | null } {
    return { capacity: this.capacity(ship), blockReason: this.rampReason(ship) };
  }

  private actorReason(ship: Spacecraft, crew: number): string | null {
    const systems = ship.runtimeSystems as SpacecraftRuntimeSystemsDto;
    if (ship.status !== 'IDLE' || ship.operatingMode === 'STANDBY')
      return 'Raumschiff ist nicht einsatzbereit';
    if (crew < ship.crewRequired) return 'Nicht genug Besatzung';
    if (systems.CLOAK?.active) return 'Tarnung ist aktiviert';
    if (systems.SHIELDS?.active) return 'Schilde sind aktiviert';
    if (systems.WARPDRIVE?.active) return 'Hyperantrieb ist aktiviert';
    return null;
  }
  private rampReason(ship: Spacecraft): string | null {
    const ramp = (ship.runtimeSystems as SpacecraftRuntimeSystemsDto)
      .SHUTTLE_RAMP;
    const modules = ship.modules.filter(
      (module) =>
        module.category === 'SPECIAL' &&
        HANGAR_MODULE_NAMES.has(module.moduleType.toLowerCase()),
    );
    if (
      !ramp ||
      ramp.integrity <= 0 ||
      !modules.some((module) => module.integrity > 0)
    )
      return 'Kein intakter Schiffshangar';
    if (isCoolingDown(ramp) || modules.some((module) => isCoolingDown(module)))
      return 'Schiffshangar kühlt ab';
    return this.capacity(ship) > 0 ? null : 'Keine Shuttleplätze';
  }
  private capacity(ship: Spacecraft): number {
    const ramp = this.gameData
      .getAllModules()
      .find((module) => HANGAR_MODULE_NAMES.has(module.name.toLowerCase()));
    const capacity = Number(ramp?.secret['shuttleLaunchCapacity'] ?? 0);
    const fromModules = ship.modules
      .filter(
        (module) =>
          module.category === 'SPECIAL' &&
          HANGAR_MODULE_NAMES.has(module.moduleType.toLowerCase()) &&
          module.integrity > 0,
      )
      .reduce(
        (sum, module) => sum + Math.max(0, Math.floor(capacity * module.level)),
        0,
      );
    return Math.max(ship.shipClass.shuttleSlots, fromModules);
  }
  private isShuttle(ship: Spacecraft): boolean {
    return (
      ship.kind === SpacecraftKind.SHIP &&
      ['SHUTTLE', 'WORKBEE'].includes(ship.shipClass.role) &&
      this.commodityForShip(ship) != null
    );
  }
  private commodityForShip(ship: Spacecraft): number | null {
    const original = ship.shuttleCommodityId;
    if (original != null && this.gameData.isSmallCraftCommodity(original))
      return original;
    return (
      this.gameData.getHangarShipDef(ship.shipClass.key)?.hangarCommodityId ??
      null
    );
  }
  private async classForCommodity(
    manager: EntityManager,
    id: number,
    userId: number,
  ): Promise<ShipClassDef | null> {
    if (!this.gameData.isSmallCraftCommodity(id)) return null;
    let key = this.gameData.getHangarShipDefByCommodity(id)?.shipClassKey;
    if (!key && this.gameData.getCommodity(id)?.isWorkbee) {
      const user = await manager.findOneByOrFail(User, { id: userId });
      key = `${user.faction === Faction.GALACTIC_EMPIRE ? 'EMPIRE' : 'REBEL'}_WORKBEE_DROID`;
    }
    return key ? manager.findOneBy(ShipClassDef, { key }) : null;
  }
  private storedCount(cargo: CargoItem[]): number {
    return cargo
      .filter((row) => this.gameData.isSmallCraftCommodity(row.commodityId))
      .reduce((sum, row) => sum + Math.max(0, row.amount), 0);
  }
  private cargoUsed(cargo: Array<{ amount: number }>): number {
    return cargo.reduce((sum, row) => sum + Math.max(0, row.amount), 0);
  }

  private async storeReason(
    manager: EntityManager,
    carrier: Spacecraft,
    target: Spacecraft,
    cargo: CargoItem[],
    roster: CrewAssignment[],
    locked = false,
  ): Promise<string | null> {
    const reason =
      this.rampReason(carrier) ?? this.actorReason(carrier, roster.length);
    if (reason) return reason;
    if (!this.isShuttle(target)) return 'Ziel ist kein Shuttle';
    if (carrier.locationId !== target.locationId)
      return 'Shuttle ist nicht am selben Feld';
    if (target.dockedAtId != null && target.dockedAtId !== carrier.id)
      return 'Shuttle ist an einer anderen Station angedockt';
    const unavailable = await this.targetReason(manager, target);
    if (unavailable) return unavailable;
    if (this.storedCount(cargo) >= this.capacity(carrier))
      return 'Schiffshangar ist belegt';
    const targetCrew = await this.crew(manager, target.id, locked);
    if (roster.length + targetCrew.length > carrier.crewMax)
      return 'Nicht genügend Crew-Quartiere frei';
    const targetCargo = await this.cargo(manager, target.id, locked);
    if (
      this.storedCount(cargo) + this.storedCount(targetCargo) + 1 >
      this.capacity(carrier)
    )
      return 'Schiffshangar ist belegt';
    if (
      this.cargoUsed(cargo) + this.cargoUsed(targetCargo) + 1 >
      carrier.cargoMax
    )
      return 'Nicht genug Lagerraum';
    return null;
  }
  private async targetReason(
    manager: EntityManager,
    ship: Spacecraft,
  ): Promise<string | null> {
    const systems = ship.runtimeSystems as SpacecraftRuntimeSystemsDto;
    if (ship.status !== 'IDLE' || ship.operatingMode === 'STANDBY')
      return 'Shuttle ist nicht einsatzbereit';
    if (
      systems.SHIELDS?.active ||
      systems.WARPDRIVE?.active ||
      systems.CLOAK?.active
    )
      return 'Shuttle muss Schilde, Hyperantrieb und Tarnung deaktivieren';
    if (ship.fleetId != null) return 'Shuttle muss seine Flotte verlassen';
    if (
      ship.tractoredShipId != null ||
      (await manager.existsBy(Spacecraft, { tractoredShipId: ship.id }))
    )
      return 'Shuttle ist an einen Traktorstrahl gebunden';
    if (
      Object.values(systems).some(
        (state) => state?.ticksRemaining && state.ticksRemaining > 0,
      )
    )
      return 'Shuttle hat einen laufenden Systemauftrag';
    return null;
  }
  private async landReason(
    manager: EntityManager,
    ship: Spacecraft,
    colony: Colony,
    cargo: CargoItem[],
    crew: CrewAssignment[],
    locked = false,
  ): Promise<string | null> {
    if (!this.isShuttle(ship)) return 'Schiff ist kein Shuttle';
    if (!matchesColonyOrbit(ship, colony))
      return 'Shuttle ist nicht im Kolonieorbit';
    const reason =
      (await this.targetReason(manager, ship)) ??
      this.actorReason(ship, crew.length);
    if (reason) return reason;
    if (ship.dockedAtId != null) return 'Shuttle muss zuerst abdocken';
    if (!this.colonyEconomy.hasActiveFunction(colony, COLONY_FUNCTION_IDS.AIRFIELD))
      return 'Aktiver Landeplatz erforderlich';
    const assigned = await manager.find(CrewAssignment, {
      where: { colonyId: colony.id },
      order: { crewId: 'ASC' },
      ...(locked ? { lock: readLock } : {}),
    });
    if (
      assigned.length + crew.length >
      (await this.colonyCrew.getLocalCrewLimit(colony))
    )
      return 'Nicht genug Crewplätze auf der Kolonie';
    const storage = await manager.find(ColonyStorage, {
      where: { colonyId: colony.id },
      order: { id: 'ASC' },
      ...(locked ? { lock: writeLock } : {}),
    });
    if (
      this.cargoUsed(storage) + this.cargoUsed(cargo) + 1 >
      this.colonyStats.calculateSummary(colony).effectiveStorageMax
    )
      return 'Nicht genug Kolonielager frei';
    return null;
  }

  /** `userId` null loads any owner's ship (station management of foreign ships). */
  private async load(
    manager: EntityManager,
    id: number,
    userId: number | null,
    locked = false,
  ): Promise<Spacecraft> {
    const ship = await manager.findOne(Spacecraft, {
      where: userId == null ? { id } : { id, userId },
      ...(locked ? { lock: writeLock } : {}),
    });
    if (!ship) throw new NotFoundException('Raumschiff nicht gefunden');
    ship.modules = await manager.find(SpacecraftModule, {
      where: { spacecraftId: id },
      order: { id: 'ASC' },
      ...(locked ? { lock: readLock } : {}),
    });
    const hydrated = await manager.findOneOrFail(Spacecraft, {
      where: { id },
      relations: ['shipClass', 'location', 'location.systemField'],
    });
    ship.shipClass = hydrated.shipClass;
    ship.location = hydrated.location;
    initializeSpacecraftRuntimeSystems(ship);
    return ship;
  }
  private cargo(manager: EntityManager, id: number, locked = false) {
    return manager.find(CargoItem, {
      where: { spacecraftId: id },
      order: { id: 'ASC' },
      ...(locked ? { lock: writeLock } : {}),
    });
  }
  private crew(manager: EntityManager, id: number, locked = false) {
    return manager.find(CrewAssignment, {
      where: { spacecraftId: id },
      order: { crewId: 'ASC' },
      ...(locked ? { lock: writeLock } : {}),
    });
  }
  private async colony(
    manager: EntityManager,
    id: number,
    userId: number,
    locked = false,
  ): Promise<Colony> {
    const colony = await manager.findOne(Colony, {
      where: { id, userId, isAbandoned: false },
      ...(locked ? { lock: writeLock } : {}),
    });
    if (!colony) throw new NotFoundException('Kolonie nicht gefunden');
    const hydrated = await manager.findOneOrFail(Colony, {
      where: { id },
      relations: ['stats', 'changeable', 'celestialObject', 'systemField'],
    });
    Object.assign(colony, {
      stats: hydrated.stats,
      changeable: hydrated.changeable,
      celestialObject: hydrated.celestialObject,
      systemField: hydrated.systemField,
    });
    colony.fields = await manager.find(ColonyField, {
      where: { colonyId: id },
      order: { id: 'ASC' },
      ...(locked ? { lock: readLock } : {}),
    });
    if (locked && colony.changeable)
      colony.changeable = await manager.findOneOrFail(ColonyChangeable, {
        where: { colonyId: id },
        lock: writeLock,
      });
    return colony;
  }
  private notify(
    ship: Spacecraft,
    text: string,
    transaction: TransactionalNotifications,
  ) {
    return this.messaging.sendSystem(
      ship.userId,
      `${ship.name}: ${text}`,
      undefined,
      ship.kind === 'STATION' ? MessageFolder.STATION : MessageFolder.SHIP,
      spacecraftMessageTarget(ship),
      false,
      transaction,
    );
  }
  private async transaction<T>(
    work: (transaction: TransactionalNotifications) => Promise<T>,
  ): Promise<T> {
    const afterCommit: Array<() => void> = [];
    const result = await this.dataSource
      .transaction('READ COMMITTED', (manager) =>
        work({ manager, afterCommit }),
      )
      .catch((error: unknown) => {
        if (
          error instanceof QueryFailedError &&
          error.driverError.code === '55P03'
        )
          throw new BadRequestException(
            'Shuttle-Zustand ist gesperrt; bitte erneut versuchen',
          );
        throw error;
      });
    for (const callback of afterCommit) callback();
    return result;
  }
}
