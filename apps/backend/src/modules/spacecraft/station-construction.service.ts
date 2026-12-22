import { initializeSpacecraftRuntimeSystems } from './spacecraft-runtime-state.service';
import { commissionShip } from './ship-commissioning';
import { prepareSmallCraft } from './small-craft-launch';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  Faction,
  FieldEffect,
  type StationConstructionProgressDto,
  type StationExpansionOptionDto,
} from '@swuniverse/shared';
import { DataSource, EntityManager } from 'typeorm';
import { GameDataService, type ShipClassYamlDef } from '../game-data/game-data.service';
import { FieldEffectQuery } from '../starmap/field-effect-query';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { CargoItem } from './entities/cargo-item.entity';
import { SpacecraftModule } from './entities/spacecraft-module.entity';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { PlayerTradePostService } from '../trade/player-trade-post.service';
import {
  AlertState,
  Spacecraft,
  SpacecraftKind,
  SpacecraftOperatingMode,
  SpacecraftStatus,
  StationRole,
} from './entities/spacecraft.entity';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';
import { takeFromHold } from './ship-hold';

const WORKBEE_COMMODITY_IDS = [800000278, 800000279, 800000280, 800000281, 800000282];

function stationLocationAllowed(
  ship: Partial<Pick<Spacecraft, 'location'>>,
  rule: NonNullable<ShipClassYamlDef['station']>['location'],
): boolean {
  if (rule === 'EVERYWHERE') return true;
  const inside = ship.location?.kind === 'SYSTEM_FIELD';
  const over = ship.location?.kind === 'GALAXY_FIELD' && Boolean(ship.location.galaxyField?.starSystem);
  if (rule === 'INSIDE_SYSTEM') return inside;
  if (rule === 'OVER_SYSTEM') return over;
  return !inside && !over;
}

/**
 * STU `StationUtility::canShipBuildConstruction`: whether the ship view offers
 * "Konstrukt errichten". `build()` still runs every check with its own message.
 */
export function canShipBuildConstruction(
  ship: Pick<Spacecraft, 'kind' | 'runtimeSystems'> & Partial<Pick<Spacecraft, 'location'>>,
  cargo: Pick<CargoItem, 'commodityId' | 'amount'>[],
  definition: Pick<ShipClassYamlDef, 'station' | 'buildCosts'> | undefined,
): boolean {
  if (!definition?.station || !definition.buildCosts) return false;
  const amount = (ids: number[]) =>
    cargo.filter((item) => ids.includes(item.commodityId)).reduce((sum, item) => sum + item.amount, 0);
  const shuttleRamp = ship.runtimeSystems?.SHUTTLE_RAMP as { integrity?: number } | undefined;
  return (
    ship.kind !== SpacecraftKind.STATION &&
    stationLocationAllowed(ship, definition.station.location) &&
    (shuttleRamp?.integrity ?? 0) > 0 &&
    amount(WORKBEE_COMMODITY_IDS) >= definition.station.requiredWorkbees &&
    definition.buildCosts.every(cost => amount([cost.commodityId]) >= cost.amount)
  );
}

@Injectable()
export class StationConstructionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
    private readonly fieldEffectQuery: FieldEffectQuery = new FieldEffectQuery(),
    @Optional() private readonly playerTradePosts?: PlayerTradePostService,
    @Optional() private readonly crewEnhancement?: CrewEnhancementService,
  ) {}

  async build(shipId: number, userId: number) {
    return this.dataSource.transaction(async (manager) => {
      const shipRepo = manager.getRepository(Spacecraft);
      const ship = await shipRepo.findOne({
        where: { id: shipId, userId },
        relations: [
          'location',
          'location.systemField',
          'location.systemField.fieldType',
          'location.systemField.starSystem',
          'location.galaxyField',
          'location.galaxyField.fieldType',
          'user',
          'modules',
        ],
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!ship) throw new NotFoundException('Schiff nicht gefunden');
      initializeSpacecraftRuntimeSystems(ship);
      this.assertShipCanBuild(ship);
      if (this.isWormhole(ship)) {
        throw new BadRequestException('In Wurmlöchern können keine Stationen errichtet werden');
      }
      if (this.fieldBlocksConstruction(ship)) {
        throw new BadRequestException('In diesem Sektor kann keine Station errichtet werden');
      }
      const stations = await shipRepo.find({
        where: { locationId: ship.locationId, kind: SpacecraftKind.STATION },
      });
      if (stations.length > 0) {
        throw new BadRequestException('Hier ist bereits eine Station errichtet');
      }

      const classRepo = manager.getRepository(ShipClassDef);
      const factionPrefix = ship.user?.faction === Faction.GALACTIC_EMPIRE ? 'EMPIRE' : 'REBEL';
      const workbeeClass = await classRepo.findOneBy({ key: `${factionPrefix}_WORKBEE_DROID` });
      const constructionClass = await classRepo.findOneBy({ key: `${factionPrefix}_CONSTRUCTION` });
      if (!workbeeClass || !constructionClass) {
        throw new BadRequestException('Stationsklassen sind nicht verfügbar');
      }
      const constructionDefinition = this.getStationDefinition(constructionClass);
      if (!stationLocationAllowed(ship, constructionDefinition.location)) {
        throw new BadRequestException(`Dieses Konstrukt kann ${this.locationMessage(constructionDefinition.location)} errichtet werden`);
      }
      const workbeeCount = constructionDefinition.requiredWorkbees;
      if (constructionDefinition.buildLimit !== null && (await shipRepo.countBy({
        userId, kind: SpacecraftKind.STATION, stationRole: StationRole.CONSTRUCTION,
      })) >= constructionDefinition.buildLimit) {
        throw new BadRequestException(`Es können nur ${constructionDefinition.buildLimit} Konstrukte errichtet werden`);
      }
      const constructionCosts = this.getBuildCosts(constructionClass);

      const cargoRepo = manager.getRepository(CargoItem);
      const cargo = await cargoRepo.find({ where: { spacecraftId: ship.id } });
      const workbeeCargo = cargo.filter((item) => WORKBEE_COMMODITY_IDS.includes(item.commodityId));
      if (workbeeCargo.reduce((sum, item) => sum + item.amount, 0) < workbeeCount) {
        throw new BadRequestException(`Es werden ${workbeeCount} Arbeitsdroiden im Lager benötigt`);
      }
      for (const cost of constructionCosts) {
        this.requireCargo(cargo, cost.commodityId, cost.amount, `${cost.amount} ${this.moduleName(cost.commodityId)} werden benötigt`);
      }
      const launch = prepareSmallCraft(workbeeClass, this.gameData);
      const energyCost = launch.energyCost * workbeeCount;
      if (ship.energy < energyCost) {
        throw new BadRequestException(`Es wird insgesamt ${energyCost} Energie für den Start der ${workbeeCount} Arbeitsdroiden benötigt`);
      }
      const requiredCrew = launch.crewRequired * workbeeCount;
      const assignedCrew = await manager.getRepository(CrewAssignment).find({
        where: { spacecraftId: ship.id },
      });
      const excessCrew = Math.max(0, assignedCrew.length - (ship.crewRequired ?? 0));
      if (excessCrew < requiredCrew) {
        throw new BadRequestException(`Nicht genügend Crew für den Start der ${workbeeCount} Arbeitsdroiden vorhanden, benötigt wird ${requiredCrew}`);
      }

      ship.energy -= energyCost;
      await shipRepo.save(ship);
      for (const cost of constructionCosts) await takeFromHold(manager, ship.id, cost.commodityId, cost.amount);
      const launchedCommodities = workbeeCargo.flatMap((row) => Array.from(
        { length: Math.min(workbeeCount, Math.max(0, row.amount)) },
        () => row.commodityId,
      )).slice(0, workbeeCount);
      for (const commodityId of launchedCommodities) await takeFromHold(manager, ship.id, commodityId, 1);

      const station = await shipRepo.save(
        shipRepo.create({
          name: 'Konstrukt',
          shipClassId: constructionClass.id,
          userId,
          locationId: ship.locationId,
          location: ship.location,
          kind: SpacecraftKind.STATION,
          stationRole: StationRole.CONSTRUCTION,
          dockCapacity: constructionDefinition.dockCapacity,
          status: SpacecraftStatus.IDLE,
          alertState: AlertState.GREEN,
          operatingMode: SpacecraftOperatingMode.NORMAL,
          hull: constructionClass.hullBase,
          hullMax: constructionClass.hullBase,
          shields: 0,
          shieldsMax: constructionClass.shieldBase,
          energy: 0,
          energyMax: constructionClass.epsBase,
          crew: 0,
          crewMax: constructionClass.crewMax,
          cargoMax: constructionClass.cargoCapacity,
          battery: 0,
          batteryMax: constructionClass.batteryBase,
          reactorFuel: 0,
          reactorFuelMax: constructionClass.reactorBase * 10,
          warpSpeed: 0,
          warpdrive: 0,
          warpdriveMax: 0,
          runtimeSystems: {},
        }),
      );

      const workbees: Spacecraft[] = [];
      const workbeeCrew = requiredCrew ? assignedCrew.slice(-requiredCrew) : [];
      for (let index = 0; index < workbeeCount; index++) {
        workbees.push(
          await commissionShip(manager, this.gameData, {
            hull: workbeeClass,
            name: `${workbeeClass.name} ${index + 1}`,
            userId,
            locationId: ship.locationId,
            location: ship.location,
            dockedAtId: station.id,
            shuttleCommodityId: launchedCommodities[index],
            fit: launch.fit,
            load: 'LAUNCH',
            crew: workbeeCrew.splice(0, launch.crewRequired),
          }),
        );
      }
      initializeSpacecraftRuntimeSystems(ship);
      ship.crew = assignedCrew.length - requiredCrew;
      await shipRepo.save(ship);
      await this.crewEnhancement?.enhanceSpacecraft(ship.id, CrewEnhancementEvent.CONSTRUCTION_CREATED, manager);
      return { station, workbees };
    });
  }

  async getExpansionOptions(
    stationId: number,
    userId: number,
  ): Promise<StationExpansionOptionDto[]> {
    return this.dataSource.transaction(async (manager) => {
      const station = await this.findConstruction(manager, stationId, userId);
      const prefix = this.factionPrefix(station);
      const classes = await manager.getRepository(ShipClassDef).find({
        where: { category: 'STATION' },
        order: { id: 'ASC' },
      });
      const available = classes.filter(
        (shipClass) =>
          shipClass.key.startsWith(`${prefix}_`) &&
          shipClass.role !== StationRole.CONSTRUCTION,
      );
      const [cargo, workbees] = await Promise.all([
        manager.getRepository(CargoItem).find({ where: { spacecraftId: station.id } }),
        this.getDockedWorkbees(manager, station.id),
      ]);
      return Promise.all(
        available.map((shipClass) =>
          this.toExpansionOption(manager, station, shipClass, cargo, workbees.length),
        ),
      );
    });
  }

  async expand(
    stationId: number,
    userId: number,
    classKey: string,
    specialModuleCommodityIds: number[] = [],
  ): Promise<Spacecraft> {
    return this.dataSource.transaction(async (manager) => {
      const station = await this.findConstruction(manager, stationId, userId, true);
      const prefix = this.factionPrefix(station);
      if (!classKey.startsWith(`${prefix}_`)) {
        throw new BadRequestException('Stationsklasse gehört nicht zur eigenen Fraktion');
      }
      const shipClass = await manager.getRepository(ShipClassDef).findOneBy({ key: classKey });
      if (!shipClass || shipClass.category !== 'STATION' || shipClass.role === StationRole.CONSTRUCTION) {
        throw new BadRequestException('Stationsklasse ist nicht verfügbar');
      }
      const [cargo, workbees] = await Promise.all([
        manager.getRepository(CargoItem).find({ where: { spacecraftId: station.id } }),
        this.getDockedWorkbees(manager, station.id),
      ]);
      const option = await this.toExpansionOption(
        manager,
        station,
        shipClass,
        cargo,
        workbees.length,
      );
      if (!option.location.allowed) {
        throw new BadRequestException(
          `Diese Station kann ${this.locationMessage(option.location.rule)} errichtet werden`,
        );
      }
      if (option.limit.reached) throw new BadRequestException('Stationslimit erreicht');
      if (
        shipClass.role === StationRole.OUTPOST &&
        this.playerTradePosts &&
        (await this.playerTradePosts.locationTaken(manager, station.locationId))
      ) {
        throw new BadRequestException('An diesem Ort befindet sich bereits ein Handelsposten');
      }
      if (!option.workbees.sufficient) throw new BadRequestException('Nicht genügend Arbeitsdroiden angedockt');
      const missing = option.modules.find((module) => !module.sufficient);
      if (missing) throw new BadRequestException(`Nicht genügend ${missing.name} geladen`);
      const specials = this.chosenSpecialModules(option, specialModuleCommodityIds);

      for (const cost of option.modules) {
        await takeFromHold(manager, station.id, cost.commodityId, cost.required);
      }
      for (const special of specials) await takeFromHold(manager, station.id, special.commodityId, 1);
      station.constructionModuleCommodityIds = specials.map((special) => special.commodityId);
      station.name = `${shipClass.name} im Bau`;
      station.shipClassId = shipClass.id;
      station.stationRole = shipClass.role as StationRole;
      station.status = SpacecraftStatus.UNDER_CONSTRUCTION;
      station.constructionTicksRemaining = shipClass.buildTimeTicks;
      station.hullMax = shipClass.hullBase;
      station.hull = Math.floor(shipClass.hullBase / 2);
      return manager.getRepository(Spacecraft).save(station);
    });
  }

  async processTick(stationId: number): Promise<{
    paused: boolean;
    completed: boolean;
    station: Spacecraft | null;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Spacecraft);
      const station = await repository.findOne({
        where: { id: stationId },
        relations: ['shipClass'],
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (
        !station ||
        station.kind !== SpacecraftKind.STATION ||
        station.status !== SpacecraftStatus.UNDER_CONSTRUCTION ||
        station.constructionTicksRemaining <= 0
      ) {
        return { paused: false, completed: false, station: station ?? null };
      }
      const definition = this.getStationDefinition(station.shipClass);
      const workbees = await this.getDockedWorkbees(manager, station.id);
      if (workbees.length < definition.requiredWorkbees) {
        return { paused: true, completed: false, station };
      }
      station.constructionTicksRemaining -= 1;
      if (station.constructionTicksRemaining > 0) {
        station.hull = Math.min(
          station.hullMax,
          station.hull + Math.ceil(station.hullMax / (2 * station.shipClass.buildTimeTicks)),
        );
        await repository.save(station);
        return { paused: false, completed: false, station };
      }
      this.finishExpansion(station, station.shipClass, definition.dockCapacity);
      await this.installSpecialModules(manager, station);
      await repository.save(station);
      if (station.stationRole === StationRole.OUTPOST) {
        // STU `StationUtility#createTradepostAndLicense`, in the completion transaction.
        await this.playerTradePosts?.createForStation(manager, station);
      }
      return { paused: false, completed: true, station };
    });
  }

  /** STU `control_right.twig` "Baufortschritt": remaining ticks and docked/needed Workbees. */
  async getProgress(stationId: number, userId: number): Promise<StationConstructionProgressDto> {
    return this.dataSource.transaction(async (manager) => {
      const station = await manager.getRepository(Spacecraft).findOne({
        where: { id: stationId, userId },
        relations: ['shipClass'],
      });
      if (!station || station.kind !== SpacecraftKind.STATION) {
        throw new NotFoundException('Station nicht gefunden');
      }
      if (station.status !== SpacecraftStatus.UNDER_CONSTRUCTION) {
        throw new BadRequestException('Station ist nicht im Bau');
      }
      const required = this.getStationDefinition(station.shipClass).requiredWorkbees;
      const docked = (await this.getDockedWorkbees(manager, station.id)).length;
      return {
        remainingTicks: station.constructionTicksRemaining,
        workbees: { docked, required, sufficient: docked >= required },
      };
    });
  }

  async remove(stationId: number, userId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Spacecraft);
      const station = await repository.findOne({
        where: { id: stationId, userId },
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!station || station.kind !== SpacecraftKind.STATION || station.stationRole !== StationRole.CONSTRUCTION) {
        throw new NotFoundException('Konstrukt nicht gefunden');
      }
      const workbees = await repository.find({ where: { dockedAtId: station.id } });
      for (const workbee of workbees) workbee.dockedAtId = null;
      if (workbees.length > 0) await repository.save(workbees);
      await repository.remove(station);
    });
  }

  private async findConstruction(
    manager: EntityManager,
    stationId: number,
    userId: number,
    lock = false,
  ): Promise<Spacecraft> {
    const station = await manager.getRepository(Spacecraft).findOne({
      where: { id: stationId, userId },
      relations: ['location', 'location.systemField', 'location.systemField.starSystem', 'location.galaxyField', 'location.galaxyField.starSystem', 'user'],
      ...(lock ? { lock: { mode: 'pessimistic_write' as const, tables: ['spacecraft'] } } : {}),
    });
    if (
      !station ||
      station.kind !== SpacecraftKind.STATION ||
      station.stationRole !== StationRole.CONSTRUCTION ||
      station.status !== SpacecraftStatus.IDLE
    ) {
      throw new NotFoundException('Konstrukt nicht gefunden');
    }
    return station;
  }

  private factionPrefix(station: Spacecraft): 'REBEL' | 'EMPIRE' {
    return station.user?.faction === Faction.GALACTIC_EMPIRE ? 'EMPIRE' : 'REBEL';
  }

  private async getDockedWorkbees(manager: EntityManager, stationId: number): Promise<Spacecraft[]> {
    const docked = await manager.getRepository(Spacecraft).find({
      where: { dockedAtId: stationId },
      relations: ['shipClass'],
    });
    return docked.filter((ship) => ship.shipClass?.role === 'WORKBEE');
  }

  private async toExpansionOption(
    manager: EntityManager,
    station: Spacecraft,
    shipClass: ShipClassDef,
    cargo: CargoItem[],
    dockedWorkbees: number,
  ): Promise<StationExpansionOptionDto> {
    const definition = this.getStationDefinition(shipClass);
    const current = await manager.getRepository(Spacecraft).countBy({
      userId: station.userId,
      kind: SpacecraftKind.STATION,
      stationRole: shipClass.role as StationRole,
    });
    const modules = this.getBuildCosts(shipClass).map((cost) => {
      const stored = cargo.find((item) => item.commodityId === cost.commodityId)?.amount ?? 0;
      return {
        commodityId: cost.commodityId,
        name: this.gameData.getCommodity(cost.commodityId)?.name ?? `Modul #${cost.commodityId}`,
        level: null,
        stored,
        required: cost.amount,
        sufficient: stored >= cost.amount,
      };
    });
    const specialModules = definition.specialModuleCommodityIds.map((commodityId) => ({
      commodityId,
      name: this.moduleName(commodityId),
      stored: cargo.find((item) => item.commodityId === commodityId)?.amount ?? 0,
    }));
    const locationAllowed = this.isExpansionLocationAllowed(station, definition.location);
    const reached = definition.buildLimit != null && current >= definition.buildLimit;
    const enoughWorkbees = dockedWorkbees >= definition.requiredWorkbees;
    return {
      classKey: shipClass.key,
      name: shipClass.name,
      role: shipClass.role,
      buildTimeTicks: shipClass.buildTimeTicks,
      workbees: { docked: dockedWorkbees, required: definition.requiredWorkbees, sufficient: enoughWorkbees },
      location: { rule: definition.location, allowed: locationAllowed },
      limit: { maximum: definition.buildLimit, current, reached },
      modules,
      specialModules,
      canStart: locationAllowed && !reached && enoughWorkbees && modules.every((module) => module.sufficient),
    };
  }

  /** STU `BuildStation`: allowed for the rump, each once, at least one in storage. */
  private chosenSpecialModules(
    option: StationExpansionOptionDto,
    commodityIds: number[],
  ): StationExpansionOptionDto['specialModules'] {
    if (new Set(commodityIds).size !== commodityIds.length) {
      throw new BadRequestException('Spezialmodul ist für diese Station nicht verfügbar');
    }
    return commodityIds.map((commodityId) => {
      const special = option.specialModules.find((module) => module.commodityId === commodityId);
      if (!special) throw new BadRequestException('Spezialmodul ist für diese Station nicht verfügbar');
      if (special.stored < 1) throw new BadRequestException(`Nicht genügend ${special.name} geladen`);
      return special;
    });
  }

  private async installSpecialModules(manager: EntityManager, station: Spacecraft): Promise<void> {
    const modules = (station.constructionModuleCommodityIds ?? []).flatMap((commodityId) => {
      const item = this.gameData.getFabricationItemByOutputCommodity(commodityId);
      return item?.moduleType
        ? [Object.assign(new SpacecraftModule(), {
            spacecraftId: station.id,
            slotId: null,
            moduleType: item.moduleType,
            category: item.shipyardType ?? 'SPECIAL',
            level: item.moduleLevel ?? 1,
            integrity: 100,
            cooldown: 0,
            isActive: true,
          })]
        : [];
    });
    if (modules.length > 0) await manager.getRepository(SpacecraftModule).save(modules);
    station.constructionModuleCommodityIds = [];
  }

  private moduleName(commodityId: number): string {
    return this.gameData.getFabricationItemByOutputCommodity(commodityId)?.displayName ??
      this.gameData.getCommodity(commodityId)?.name ??
      `Modul #${commodityId}`;
  }

  private getStationDefinition(shipClass: ShipClassDef): NonNullable<ShipClassYamlDef['station']> {
    const definition = this.gameData.getShipClassDefByKey(shipClass.key)?.station;
    if (definition && Array.isArray(definition.specialModuleCommodityIds)) return definition;
    throw new BadRequestException(`Stationsdaten fehlen: ${shipClass.key}`);
  }

  private getBuildCosts(shipClass: ShipClassDef): Array<{ commodityId: number; amount: number }> {
    const definition = this.gameData.getShipClassDefByKey(shipClass.key);
    if (!definition?.buildCosts) throw new BadRequestException(`Stationsbaukosten fehlen: ${shipClass.key}`);
    return definition.buildCosts;
  }

  private isExpansionLocationAllowed(
    station: Spacecraft,
    rule: NonNullable<ShipClassYamlDef['station']>['location'],
  ): boolean {
    return stationLocationAllowed(station, rule);
  }

  private locationMessage(rule: NonNullable<ShipClassYamlDef['station']>['location']): string {
    return ({
      EVERYWHERE: 'überall',
      OVER_SYSTEM: 'nur über einem System',
      INSIDE_SYSTEM: 'nur innerhalb eines Systems',
      OUTSIDE_SYSTEM: 'nur außerhalb eines Systems',
    })[rule];
  }

  private finishExpansion(station: Spacecraft, shipClass: ShipClassDef, dockCapacity: number): void {
    station.name = shipClass.name;
    station.status = SpacecraftStatus.IDLE;
    station.hull = shipClass.hullBase;
    station.hullMax = shipClass.hullBase;
    station.shields = shipClass.shieldBase;
    station.shieldsMax = shipClass.shieldBase;
    station.energy = shipClass.epsBase;
    station.energyMax = shipClass.epsBase;
    station.crew = 0;
    station.crewMax = shipClass.crewMax;
    station.cargoMax = shipClass.cargoCapacity;
    station.battery = shipClass.batteryBase;
    station.batteryMax = shipClass.batteryBase;
    station.reactorFuel = shipClass.reactorBase * 10;
    station.reactorFuelMax = shipClass.reactorBase * 10;
    station.warpdrive = 0;
    station.warpdriveMax = 0;
    station.dockCapacity = dockCapacity;
  }

  private assertShipCanBuild(ship: Spacecraft): void {
    if (ship.kind === SpacecraftKind.STATION || ship.status !== SpacecraftStatus.IDLE) {
      throw new BadRequestException('Schiff muss betriebsbereit sein');
    }
    const shuttleRamp = ship.runtimeSystems?.SHUTTLE_RAMP as { integrity?: number } | undefined;
    if (!shuttleRamp || (shuttleRamp.integrity ?? 0) <= 0) throw new BadRequestException('Die Shuttle-Rampe ist zerstört');
    if ((ship.runtimeSystems?.SHIELDS as { active?: boolean })?.active) throw new BadRequestException('Die Schilde sind aktiviert');
    const cloak = ship.runtimeSystems?.CLOAK as { active?: boolean } | undefined;
    if ((ship.runtimeSystems?.WARPDRIVE as { active?: boolean })?.active) throw new BadRequestException('Hyperantrieb ist aktiviert');
    if (cloak?.active) throw new BadRequestException('Die Tarnung ist aktiviert');
  }

  private fieldBlocksConstruction(ship: Spacecraft): boolean {
    const field = ship.location?.systemField ?? ship.location?.galaxyField;
    return this.fieldEffectQuery.has(field, FieldEffect.NO_STATION_CONSTRUCTION);
  }

  private isWormhole(ship: Spacecraft): boolean {
    return Boolean((ship.location?.systemField?.starSystem as { isWormhole?: boolean } | undefined)?.isWormhole);
  }

  private requireCargo(cargo: CargoItem[], commodityId: number, amount: number, message: string): void {
    if ((cargo.find((item) => item.commodityId === commodityId)?.amount ?? 0) < amount) throw new BadRequestException(message);
  }
}
