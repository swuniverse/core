import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, EntityManager, FindManyOptions, Not } from 'typeorm';
import { User as UserEntity } from '../auth/user.entity';
import { ColonyShipBuildplan } from '../colony/entities/colony-ship-buildplan.entity';
import { ColonyTimingService } from '../colony/colony-timing.service';
import {
  ColonyShipBuildQueue,
  ColonyShipBuildQueueMode,
  ColonyShipBuildQueueStatus,
  ShipBuildSource,
} from '../colony/entities/colony-ship-build-queue.entity';
import {
  AlertState,
  Spacecraft,
  SpacecraftKind,
  SpacecraftStatus,
} from './entities/spacecraft.entity';
import { SpacecraftStatsService } from './spacecraft-stats.service';
import { initializeSpacecraftRuntimeSystems } from './spacecraft-runtime-state.service';
import type { ShipModuleSelection } from '@swuniverse/shared';
import type { User } from '../auth/user.entity';
import { ColonyFabricationQueueType } from '../colony/entities/colony-fabrication-queue.entity';
import { GameDataService } from '../game-data/game-data.service';
import { HANGAR_MODULE_NAMES, maxHangarModules, moduleCount } from '../game-data/ship-class-rules';
import { UnlockResolverService } from '../research/unlock-resolver.service';
import { ShipClassDef } from './entities/ship-class-def.entity';
import { calculateShipCrewRequired } from './ship-crew-required';
import { SpacecraftModule } from './entities/spacecraft-module.entity';

export { calculateShipCrewRequired };

/** Unscaled build seconds of a hull (STU: finish_date = time() + buildtime). */
export function shipBuildSeconds(hull: Pick<ShipClassDef, 'buildTimeTicks'>) {
  return Math.max(1, hull.buildTimeTicks || 1);
}

export interface PreparedShipModule {
  slotId: string;
  commodityId: number;
  moduleType: string;
  category: string;
  level: number;
}

export interface PreparedShipBuild {
  moduleSelections: ShipModuleSelection[];
  moduleCommodityIds: number[];
  moduleTypes: string[];
  modules: PreparedShipModule[];
  materialCosts: Array<{ commodityId: number; amount: number }>;
  crewRequired: number;
}

export interface ShipBuildRequest {
  userId: number;
  shipClassId?: number;
  name: string;
  moduleSelections?: ShipModuleSelection[];
  buildPlanId?: number;
  buildPlanName?: string;
}

export interface ShipbuildingSourceAdapter {
  source: ShipBuildSource;
  sourceId: number;
  reserve(
    manager: EntityManager,
    hull: ShipClassDef,
  ): Promise<{ buildingFunctionId: number | null }>;
  inventory(
    manager: EntityManager,
  ): Promise<Array<{ commodityId: number; amount: number }>>;
  consume(
    manager: EntityManager,
    costs: Array<{ commodityId: number; amount: number }>,
  ): Promise<void>;
  placement(
    manager: EntityManager,
  ): Promise<{ locationId: number; dockedAtId: number | null } | null>;
}

export type ShipbuildingCompletionHandler = (
  manager: EntityManager,
  ship: Spacecraft,
) => Promise<void>;

export const COLONIZER_LIMIT_MESSAGE =
  'Es kann nur ein Schiff mit Kolonisierungsfunktion genutzt werden';

/** Shared by shipyard build and hangar start: a player may own one non-destroyed colony ship. */
export async function ownsOperationalColonizer(
  count: (options: FindManyOptions<Spacecraft>) => Promise<number>,
  userId: number,
): Promise<boolean> {
  return (
    (await count({
      where: {
        userId,
        status: Not(SpacecraftStatus.DESTROYED),
        shipClass: { isColonizer: true },
      },
    })) > 0
  );
}

@Injectable()
export class ShipbuildingCoreService {
  constructor(
    private readonly gameData: GameDataService,
    private readonly unlocks: UnlockResolverService,
    private readonly dataSource: DataSource,
    private readonly stats: SpacecraftStatsService,
    private readonly timing: ColonyTimingService,
  ) {}

  signature(
    shipClassId: number,
    moduleSelections: ShipModuleSelection[],
  ): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          shipClassId,
          moduleSelections: [...moduleSelections].sort((a, b) =>
            a.slotId.localeCompare(b.slotId),
          ),
        }),
      )
      .digest('hex');
  }

  async startBuild(
    request: ShipBuildRequest,
    adapter: ShipbuildingSourceAdapter,
  ): Promise<ColonyShipBuildQueue> {
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(UserEntity, {
        where: { id: request.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Spieler nicht gefunden');
      const sourcePlan =
        request.buildPlanId == null
          ? null
          : await manager.findOne(ColonyShipBuildplan, {
              where: { id: request.buildPlanId, userId: request.userId },
            });
      if (request.buildPlanId != null && !sourcePlan)
        throw new NotFoundException('Bauplan nicht gefunden');
      const shipClassId = sourcePlan?.shipClassId ?? request.shipClassId;
      if (shipClassId == null)
        throw new BadRequestException('Schiffsklasse fehlt');
      const hull = await manager.findOne(ShipClassDef, {
        where: { id: shipClassId },
      });
      if (!hull || hull.isNpc)
        throw new BadRequestException('Unbekannte Schiffsklasse');
      if (this.gameData.getShipClassDefByKey(hull.key)?.station)
        throw new BadRequestException(
          'Station hulls require station construction',
        );
      if (!(await this.unlocks.isShipClassBuildable(request.userId, hull.id)))
        throw new BadRequestException('Diese Schiffsklasse ist noch nicht freigeschaltet');
      if (hull.isColonizer) {
        if (
          await ownsOperationalColonizer(
            (options) => manager.count(Spacecraft, options),
            request.userId,
          )
        ) {
          throw new BadRequestException(COLONIZER_LIMIT_MESSAGE);
        }
        if (
          await manager.count(ColonyShipBuildQueue, {
            where: {
              userId: request.userId,
              status: ColonyShipBuildQueueStatus.QUEUED,
              mode: ColonyShipBuildQueueMode.BUILD,
              shipClass: { isColonizer: true },
            },
          })
        ) {
          throw new BadRequestException(
            'Ein Kolonieschiff ist bereits im Bau',
          );
        }
      }
      const build = await this.prepare(
        request.userId,
        hull,
        sourcePlan?.moduleSelections ?? request.moduleSelections ?? [],
        user.faction,
      );
      const reservation = await adapter.reserve(manager, hull);
      const required = new Map<number, number>();
      for (const cost of build.materialCosts)
        required.set(
          cost.commodityId,
          (required.get(cost.commodityId) ?? 0) + cost.amount,
        );
      for (const id of build.moduleCommodityIds)
        required.set(id, (required.get(id) ?? 0) + 1);
      const inventory = await adapter.inventory(manager);
      const costs = [...required]
        .sort(([a], [b]) => a - b)
        .map(([commodityId, amount]) => ({ commodityId, amount }));
      for (const cost of costs) {
        const available =
          inventory.find((item) => item.commodityId === cost.commodityId)
            ?.amount ?? 0;
        if (available < cost.amount) {
          const name =
            this.gameData.getCommodity(cost.commodityId)?.name ??
            `Ware #${cost.commodityId}`;
          throw new BadRequestException(
            `Nicht genug ${name}: benötigt ${cost.amount}, vorhanden ${available}`,
          );
        }
      }
      const signature = this.signature(hull.id, build.moduleSelections);
      const plan =
        sourcePlan ??
        (await this.persistBuildplan(
          manager,
          request.userId,
          hull,
          build,
          request.buildPlanName,
          true,
        ));
      await adapter.consume(manager, costs);
      const queue = manager.create(ColonyShipBuildQueue, {
        source: adapter.source,
        colonyId:
          adapter.source === ShipBuildSource.COLONY ? adapter.sourceId : null,
        stationId:
          adapter.source === ShipBuildSource.STATION ? adapter.sourceId : null,
        userId: request.userId,
        shipClassId: hull.id,
        buildingFunctionId: reservation.buildingFunctionId,
        name: request.name?.trim() || hull.name,
        buildPlanId: plan.id,
        buildPlanName: plan.name,
        buildPlanSignature: signature,
        moduleSelections: build.moduleSelections,
        moduleTypes: build.moduleTypes,
        moduleCommodityIds: build.moduleCommodityIds,
        crewRequired: build.crewRequired,
        buildSnapshot: {
          version: 1,
          modules: build.modules,
          crewRequired: build.crewRequired,
        },
        mode: ColonyShipBuildQueueMode.BUILD,
        spacecraftId: null,
        repairSnapshot: null,
        retrofitSnapshot: null,
        // buildTimeTicks are seconds (STU: finish_date = time() + buildtime).
        finishesAt: await this.timing.dateAfterShipWorkSeconds(
          request.userId,
          shipBuildSeconds(hull),
        ),
        stoppedAt: null,
        status: ColonyShipBuildQueueStatus.QUEUED,
      });
      return manager.save(ColonyShipBuildQueue, queue);
    });
  }

  async completeBuild(
    jobId: number,
    adapter: ShipbuildingSourceAdapter,
    onCompleted?: ShipbuildingCompletionHandler,
  ): Promise<Spacecraft | null> {
    return this.dataSource.transaction(async (manager) => {
      const candidate = await manager.findOne(ColonyShipBuildQueue, {
        where: { id: jobId },
        select: { userId: true },
      });
      if (!candidate) return null;
      // Match admission's player/source/queue order, including ship foreign keys.
      const user = await manager.findOne(UserEntity, {
        where: { id: candidate.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) return null;
      const placement = await adapter.placement(manager);
      if (!placement) return null;
      const job = await manager.findOne(ColonyShipBuildQueue, {
        where: { id: jobId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !job ||
        job.source !== adapter.source ||
        (adapter.source === ShipBuildSource.COLONY
          ? job.colonyId
          : job.stationId) !== adapter.sourceId ||
        job.mode !== ColonyShipBuildQueueMode.BUILD ||
        job.status !== ColonyShipBuildQueueStatus.QUEUED ||
        job.finishesAt > new Date()
      )
        return null;
      const hull = await manager.findOne(ShipClassDef, {
        where: { id: job.shipClassId },
      });
      if (!hull) return null;
      const modules =
        job.buildSnapshot?.modules ??
        (job.moduleSelections ?? []).map((selection) => {
          const item = this.gameData.getFabricationItemByOutputCommodity(
            selection.commodityId,
          );
          if (!item?.moduleType)
            throw new BadRequestException(
              `Modul #${selection.commodityId} fehlt im Lager`,
            );
          return {
            ...selection,
            moduleType: item.moduleType,
            category: item.shipyardType ?? 'UNKNOWN',
            level: item.moduleLevel ?? 1,
          };
        });
      const crewRequired =
        job.buildSnapshot?.crewRequired ??
        job.crewRequired ??
        hull.crewMin +
          modules.reduce(
            (sum, module) =>
              sum +
              (this.gameData.getFabricationItemByOutputCommodity(
                module.commodityId,
              )?.shipyardModuleStats?.crew ?? 0),
            0,
          );
      const ship = await manager.save(
        Spacecraft,
        manager.create(Spacecraft, {
          name: job.name,
          shipClassId: hull.id,
          userId: job.userId,
          ...placement,
          kind: SpacecraftKind.SHIP,
          status: SpacecraftStatus.IDLE,
          alertState: AlertState.GREEN,
          hull: hull.hullBase,
          hullMax: hull.hullBase,
          shields: hull.shieldBase,
          shieldsMax: hull.shieldBase,
          energy: hull.epsBase,
          energyMax: hull.epsBase,
          epsMax: hull.epsBase,
          warpSpeed: hull.warpdriveBase,
          warpdrive: hull.warpdriveBase,
          warpdriveMax: hull.warpdriveBase,
          crew: 0,
          crewRequired,
          crewMax: hull.crewMax,
          cargoUsed: 0,
          cargoMax: hull.cargoCapacity,
          battery: hull.batteryBase,
          batteryMax: hull.batteryBase,
          reactorOutput: hull.reactorBase,
          reactorFuel: 0,
          reactorFuelMax: 0,
          evadeChance: hull.evadeBase,
          buildPlanId: job.buildPlanId,
        }),
      );
      const installed = this.createModules(ship.id, { modules });
      if (installed.length) await manager.save(SpacecraftModule, installed);
      this.stats.applyStats(
        ship,
        hull,
        installed,
        await this.stats.warpdriveFactor(ship.userId),
      );
      // A new hull leaves the yard undamaged, module hull points included.
      ship.hull = ship.hullMax;
      ship.crewRequired = crewRequired;
      ship.crewMax = Math.max(ship.crewMax, crewRequired);
      ship.modules = installed;
      ship.shipClass = hull;
      if (['SHUTTLE', 'WORKBEE'].includes(hull.role)) {
        ship.shuttleCommodityId =
          this.gameData.getHangarShipDef?.(hull.key)?.hangarCommodityId ?? null;
      }
      initializeSpacecraftRuntimeSystems(ship);
      await manager.save(Spacecraft, ship);
      job.status = ColonyShipBuildQueueStatus.COMPLETED;
      await manager.save(ColonyShipBuildQueue, job);
      await onCompleted?.(manager, ship);
      return ship;
    });
  }

  async createBuildplan(
    request: {
      userId: number;
      shipClassId: number;
      name: string;
      moduleSelections: ShipModuleSelection[];
    },
    reuseExisting = false,
  ): Promise<ColonyShipBuildplan> {
    const name = this.validateBuildplanName(request.name);
    return this.dataSource.transaction(async (manager) => {
      const user = await manager.findOne(UserEntity, {
        where: { id: request.userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Spieler nicht gefunden');
      const hull = await manager.findOne(ShipClassDef, {
        where: { id: request.shipClassId },
      });
      if (!hull || hull.isNpc)
        throw new BadRequestException('Unbekannte Schiffsklasse');
      const build = await this.prepare(
        request.userId,
        hull,
        request.moduleSelections,
        user.faction,
      );
      return this.persistBuildplan(
        manager,
        request.userId,
        hull,
        build,
        name,
        reuseExisting,
      );
    });
  }

  private async persistBuildplan(
    manager: EntityManager,
    userId: number,
    hull: ShipClassDef,
    build: PreparedShipBuild,
    requestedName: string | undefined,
    reuseExisting: boolean,
  ): Promise<ColonyShipBuildplan> {
    if (
      !reuseExisting &&
      (await manager.findOne(ColonyShipBuildplan, {
        where: { userId, name: requestedName },
      }))
    )
      throw new BadRequestException(
        'Ein Bauplan mit diesem Namen existiert bereits.',
      );
    const signature = this.signature(hull.id, build.moduleSelections);
    const existing = await manager.findOne(ColonyShipBuildplan, {
      where: { userId, signature },
    });
    if (existing) {
      if (reuseExisting) return existing;
      throw new BadRequestException(
        `Ein Bauplan mit dieser Konfiguration existiert bereits: ${existing.name}`,
      );
    }
    const baseName = this.validateBuildplanName(
      requestedName ?? `${hull.name} Buildplan`,
    );
    let name = baseName;
    let suffix = 2;
    while (
      reuseExisting &&
      (await manager.findOne(ColonyShipBuildplan, { where: { userId, name } }))
    ) {
      if (requestedName != null)
        throw new BadRequestException(
          'Ein Bauplan mit diesem Namen existiert bereits.',
        );
      const ending = ` (${suffix++})`;
      name = `${[...baseName].slice(0, 255 - ending.length).join('')}${ending}`;
    }
    return manager.save(
      ColonyShipBuildplan,
      manager.create(ColonyShipBuildplan, {
        userId,
        shipClassId: hull.id,
        name,
        signature,
        moduleSelections: build.moduleSelections,
        moduleCommodityIds: build.moduleCommodityIds,
        moduleTypes: build.moduleTypes,
      }),
    );
  }

  validateBuildplanName(name: string): string {
    const trimmed = name?.trim();
    if (!trimmed)
      throw new BadRequestException('Der Bauplanname darf nicht leer sein.');
    if (/\p{Cc}/u.test(trimmed))
      throw new BadRequestException(
        'Der Bauplanname enthält unzulässige Steuerzeichen.',
      );
    if ([...trimmed].length > 255)
      throw new BadRequestException(
        'Der Bauplanname ist zu lang (maximal 255 Zeichen).',
      );
    return trimmed;
  }

  async prepare(
    userId: number,
    shipClass: ShipClassDef,
    selections: ShipModuleSelection[],
    faction: User['faction'],
  ): Promise<PreparedShipBuild> {
    const layout =
      this.gameData.getShipClassSlotRuleForShipClass?.(shipClass) ??
      this.gameData.getShipClassSlotRule(shipClass.category);
    if (!layout) {
      throw new BadRequestException(
        `Kein Schiffslayout für ${shipClass.category} vorhanden`,
      );
    }

    const fighterLike =
      this.gameData.buildsLikeFighterInYard?.(shipClass) ??
      this.gameData.isDesignFighter?.(shipClass);
    const fixed =
      fighterLike && (selections.length > 0 || this.gameData.isDesignFighter?.(shipClass))
      ? undefined
      : this.gameData.getHangarShipDef?.(shipClass.key);
    if (fixed) {
      const free = new Map<string, string[]>();
      for (const slot of layout.slots)
        free.set(slot.moduleCategory, [
          ...(free.get(slot.moduleCategory) ?? []),
          slot.slotId,
        ]);
      const defaults = (fixed.defaultModuleCommodityIds ?? []).map(
        (commodityId) => {
          const item =
            this.gameData.getFabricationItemByOutputCommodity(commodityId);
          const slotId = free.get(item?.shipyardType ?? '')?.shift();
          if (!slotId)
            throw new BadRequestException('Fester Hangar-Modulslot fehlt');
          return { slotId, commodityId };
        },
      );
      if (
        selections.length &&
        this.signature(shipClass.id, selections) !==
          this.signature(shipClass.id, defaults)
      )
        throw new BadRequestException(
          `${shipClass.name} hat eine feste Modulbelegung und kann nicht angepasst werden`,
        );
      selections = defaults;
    }
    const slots = new Map(layout.slots.map((slot) => [slot.slotId, slot]));
    const seen = new Set<string>();
    const seenSlots = new Set<string>();
    const specialTypes = new Set<string>();
    const modules: PreparedShipModule[] = [];

    for (const selection of selections ?? []) {
      const slotId = String(selection?.slotId ?? '').trim();
      const commodityId = Number(selection?.commodityId);
      const slot = slots.get(slotId);
      if (!slot || !Number.isInteger(commodityId)) {
        throw new BadRequestException('Ungültige Modulauswahl');
      }
      if (
        seenSlots.has(slotId) ||
        (slot.moduleCategory !== 'SPECIAL' && seen.has(slot.moduleCategory))
      ) {
        throw new BadRequestException(
          `Duplicate module selection for ${slot.moduleCategory}`,
        );
      }

      const item =
        this.gameData.getFabricationItemByOutputCommodity(commodityId);
      if (
        !item ||
        item.queueType !== ColonyFabricationQueueType.MODULE ||
        !item.moduleType
      ) {
        throw new BadRequestException(
          `Ware #${commodityId} ist kein Schiffsmodul`,
        );
      }
      if (item.faction != null && item.faction !== faction) {
        throw new BadRequestException('Dieses Modul ist einer anderen Fraktion vorbehalten');
      }
      if ((item.shipyardType ?? 'UNKNOWN') !== slot.moduleCategory) {
        throw new BadRequestException(
          `${item.displayName ?? `Module #${commodityId}`} does not fit ${slot.label}`,
        );
      }
      if (!this.gameData.isShipyardModuleAllowedForShipClass(item, shipClass)) {
        throw new BadRequestException(
          `${item.displayName ?? `Module #${commodityId}`} is not allowed for ${shipClass.name}`,
        );
      }
      if (
        item.researchId != null &&
        !(await this.unlocks.hasTech(userId, item.researchId))
      ) {
        throw new BadRequestException(
          `Forschung erforderlich: ${item.researchRequired || item.researchId}`,
        );
      }

      // A special module may appear only once per hull, the ship hangar is the exception.
      if (slot.moduleCategory === 'SPECIAL' && !HANGAR_MODULE_NAMES.has(item.moduleType.toLowerCase())) {
        if (specialTypes.has(item.moduleType)) {
          throw new BadRequestException(`${item.displayName ?? item.moduleType} darf nur einmal im Rumpf verbaut werden`);
        }
        specialTypes.add(item.moduleType);
      }

      seen.add(slot.moduleCategory);
      seenSlots.add(slotId);
      modules.push({
        slotId,
        commodityId,
        moduleType: item.moduleType,
        category: item.shipyardType ?? 'UNKNOWN',
        level: item.moduleLevel ?? 1,
      });
    }

    const hangars = modules.filter((module) => HANGAR_MODULE_NAMES.has(module.moduleType.toLowerCase())).length;
    const hangarLimit = maxHangarModules(shipClass.sizeClass, shipClass.role);
    if (hangars > hangarLimit) {
      throw new BadRequestException(
        hangarLimit === 0
          ? `${shipClass.name} kann keinen Schiffshangar aufnehmen`
          : `${shipClass.name} nimmt höchstens ${hangarLimit} Schiffshangar auf`,
      );
    }

    // Without sensors a ship is blind and without a target computer its weapons are useless: both are mandatory.
    if (!fixed) {
      for (const [category, message] of [
        ['SENSORS', 'Ohne Sensoren ist das Schiff blind: ein Sensormodul ist Pflicht'],
        ['COMPUTER', 'Ohne Zielcomputer keine Waffen: der Zielcomputer ist Pflicht'],
      ] as const) {
        if (layout.slots.some((slot) => slot.moduleCategory === category) && !modules.some((module) => module.category === category)) {
          throw new BadRequestException(message);
        }
      }
    }

    const special = modules.filter(
      (module) => slots.get(module.slotId)?.moduleCategory === 'SPECIAL',
    ).length;
    if (special > (layout.moduleSlots.SPECIAL ?? 0)) {
      throw new BadRequestException(
        'Mehr Spezialmodule gewählt, als die Hülle erlaubt',
      );
    }

    const crewRequired = calculateShipCrewRequired(
      this.gameData,
      shipClass,
      modules.map((module) => module.commodityId),
    );
    if (crewRequired > Math.max(shipClass.crewMax, fighterLike ? 1 : 0)) {
      throw new BadRequestException(
        `Crew-Maximum überschritten: der Bau benötigt ${crewRequired}, die Hülle erlaubt ${shipClass.crewMax}`,
      );
    }

    return {
      moduleSelections: modules.map(({ slotId, commodityId }) => ({
        slotId,
        commodityId,
      })),
      // What the build consumes: base modules come several times (see moduleCount); the ship carries each once.
      moduleCommodityIds: modules.flatMap((module) =>
        Array<number>(moduleCount(shipClass.sizeClass, module.category)).fill(module.commodityId),
      ),
      moduleTypes: modules.flatMap((module) =>
        Array<string>(moduleCount(shipClass.sizeClass, module.category)).fill(module.moduleType),
      ),
      modules,
      materialCosts: (
        this.gameData.getShipClassDefByKey(shipClass.key)?.buildCosts ?? []
      ).filter(
        (cost) =>
          cost.amount > 0 &&
          !modules.some((module) => module.commodityId === cost.commodityId),
      ),
      crewRequired,
    };
  }

  createModules(
    spacecraftId: number,
    build: Pick<PreparedShipBuild, 'modules'>,
  ): SpacecraftModule[] {
    return build.modules.map((module) =>
      Object.assign(new SpacecraftModule(), {
        spacecraftId,
        slotId: module.slotId,
        moduleType: module.moduleType,
        category: module.category,
        level: module.level,
        integrity: 100,
        cooldown: 0,
        isActive: true,
      }),
    );
  }
}
