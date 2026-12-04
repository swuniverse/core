import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ShipHangarDto } from '@swuniverse/shared';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { GameDataService } from '../game-data/game-data.service';
import {
  HANGAR_LAUNCH_ENERGY,
  HANGAR_LAUNCH_HYPERMATTER,
  hangarCapacity,
  hangarEscapeOdds,
  hangarPointsForSize,
} from '../game-data/ship-class-rules';
import { Spacecraft, SpacecraftKind } from './entities/spacecraft.entity';

const writeLock = { mode: 'pessimistic_write' as const, onLocked: 'nowait' as const };

/** Module type names of the hangar; the old name stays until existing modules are renamed in the game data. */
const HANGAR_MODULE_TYPES = new Set(['schiffshangar', 'shuttlerampe']);

export type HangarStatus = ShipHangarDto;

/**
 * Ship hangar: a carried ship stays a full ship row (hull, cargo, crew, own hangar) with `carriedById` set. Only the
 * outermost layer counts against the carrier: points of the direct children, crew of the whole tree. Launching
 * costs energy and hypermatter (reactor fuel) per ship; landing is free.
 */
@Injectable()
export class ShipHangarService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gameData: GameDataService,
  ) {}

  /** Intact hangar modules of a ship; `ship` needs `modules`. */
  hangarModuleCount(ship: Spacecraft): number {
    return (ship.modules ?? []).filter(
      (module) =>
        module.category === 'SPECIAL' && module.integrity > 0 && HANGAR_MODULE_TYPES.has(module.moduleType.toLowerCase()),
    ).length;
  }

  /** Hangar points a ship takes up; `ship` needs `shipClass`. 0 means it cannot be carried. */
  pointsOf(ship: Spacecraft): number {
    return hangarPointsForSize(this.gameData.getShipClassDefByKey(ship.shipClass.key)?.sizeClass);
  }

  async status(carrierId: number, userId: number): Promise<HangarStatus> {
    const manager = this.dataSource.manager;
    const carrier = await this.load(manager, carrierId, userId);
    const children = await this.children(manager, carrierId);
    const modules = this.hangarModuleCount(carrier);
    const blockReason =
      carrier.carriedById != null
        ? 'Ein getragenes Schiff muss zuerst starten'
        : modules < 1
          ? 'Kein intakter Schiffshangar'
          : carrier.status !== 'IDLE'
            ? 'Träger ist nicht einsatzbereit'
            : null;
    const launchBlock = blockReason ?? this.launchReason(carrier);
    const nearby: HangarStatus['nearby'] = [];
    if (!blockReason) {
      const candidates = await manager.find(Spacecraft, {
        where: { userId, locationId: carrier.locationId, carriedById: IsNull(), kind: SpacecraftKind.SHIP },
        relations: ['shipClass'],
        order: { id: 'ASC' },
      });
      for (const candidate of candidates) {
        if (candidate.id === carrier.id || this.pointsOf(candidate) < 1) continue;
        nearby.push({
          id: candidate.id,
          name: candidate.name,
          points: this.pointsOf(candidate),
          blockReason: await this.storeReason(manager, carrier, candidate),
        });
      }
    }
    return {
      hangarModules: modules,
      capacity: hangarCapacity(modules),
      used: children.reduce((sum, child) => sum + this.pointsOf(child), 0),
      crewFree: carrier.crewMax - carrier.crew - (await this.carriedCrew(manager, carrierId)),
      launchEnergy: HANGAR_LAUNCH_ENERGY,
      launchHypermatter: HANGAR_LAUNCH_HYPERMATTER,
      blockReason,
      carried: children.map((child) => ({
        id: child.id,
        name: child.name,
        points: this.pointsOf(child),
        crew: child.crew,
        hull: child.hull,
        hullMax: child.hullMax,
        blockReason: launchBlock,
      })),
      nearby,
    };
  }

  /** Why `target` cannot be taken in by `carrier` right now, or null. */
  async storeReason(manager: EntityManager, carrier: Spacecraft, target: Spacecraft): Promise<string | null> {
    if (carrier.id === target.id) return 'Ein Schiff kann sich nicht selbst aufnehmen';
    if (carrier.carriedById != null) return 'Ein getragenes Schiff kann keine Schiffe aufnehmen';
    if (carrier.userId !== target.userId) return 'Fremde Schiffe müssen gekapert werden';
    if (target.kind !== SpacecraftKind.SHIP) return 'Ziel ist kein Schiff';
    if (target.carriedById != null) return 'Schiff ist bereits in einem Hangar';
    if (carrier.locationId !== target.locationId) return 'Schiff ist nicht am selben Feld';
    if (this.hangarModuleCount(carrier) < 1) return 'Kein intakter Schiffshangar';
    if (carrier.status !== 'IDLE') return 'Träger ist nicht einsatzbereit';
    if (target.status !== 'IDLE') return 'Schiff ist nicht einsatzbereit';
    if (target.dockedAtId != null && target.dockedAtId !== carrier.id) return 'Schiff ist angedockt';
    if (target.tractoredShipId != null || (await manager.existsBy(Spacecraft, { tractoredShipId: target.id })))
      return 'Schiff ist an einen Traktorstrahl gebunden';

    const points = this.pointsOf(target);
    if (points < 1) return 'Schiff ist zu groß für einen Hangar';
    const children = await this.children(manager, carrier.id);
    const used = children.reduce((sum, child) => sum + this.pointsOf(child), 0);
    if (used + points > hangarCapacity(this.hangarModuleCount(carrier))) return 'Nicht genug Hangarpunkte frei';

    // The whole tree of the target comes along: its own crew and everything it carries.
    const incoming = target.crew + (await this.carriedCrew(manager, target.id));
    const present = carrier.crew + (await this.carriedCrew(manager, carrier.id));
    if (present + incoming > carrier.crewMax) return 'Nicht genügend Crew-Quartiere frei';
    return null;
  }

  async store(carrierId: number, userId: number, targetId: number): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.find(Spacecraft, { where: { id: In([carrierId, targetId]) }, order: { id: 'ASC' }, lock: writeLock });
      const carrier = await this.load(manager, carrierId, userId);
      const target = await this.load(manager, targetId, userId);
      const reason = await this.storeReason(manager, carrier, target);
      if (reason) throw new BadRequestException(reason);
      target.carriedById = carrier.id;
      target.dockedAtId = null;
      await manager.update(Spacecraft, target.id, { carriedById: carrier.id, dockedAtId: null });
    });
  }

  /** Launches one carried ship; costs energy and hypermatter of the carrier. */
  async launch(carrierId: number, userId: number, targetId: number): Promise<{ shipId: number }> {
    return this.dataSource.transaction(async (manager) => {
      await manager.find(Spacecraft, { where: { id: In([carrierId, targetId]) }, order: { id: 'ASC' }, lock: writeLock });
      const carrier = await this.load(manager, carrierId, userId);
      const target = await this.load(manager, targetId, userId);
      if (target.carriedById !== carrier.id) throw new BadRequestException('Schiff ist nicht in diesem Hangar');
      if (carrier.carriedById != null) throw new BadRequestException('Ein getragenes Schiff muss zuerst selbst starten');
      if (carrier.status !== 'IDLE') throw new BadRequestException('Träger ist nicht einsatzbereit');
      const reason = this.launchReason(carrier);
      if (reason) throw new BadRequestException(reason);
      this.release(carrier, target);
      await this.persistLaunch(manager, carrier, [target]);
      return { shipId: target.id };
    });
  }

  /**
   * Combat launch: every direct child starts, largest first, as long as energy and hypermatter last.
   * Returns the launched ships; nested ships stay inside until their own carrier launches them in a later round.
   */
  async launchForCombat(manager: EntityManager, carrier: Spacecraft): Promise<Spacecraft[]> {
    if (carrier.carriedById != null) return [];
    const children = (await this.children(manager, carrier.id)).sort((a, b) => this.pointsOf(b) - this.pointsOf(a) || a.id - b.id);
    const launched: Spacecraft[] = [];
    for (const child of children) {
      if (this.launchReason(carrier)) break;
      this.release(carrier, child);
      launched.push(child);
    }
    if (launched.length) await this.persistLaunch(manager, carrier, launched);
    return launched;
  }

  /**
   * The carrier is destroyed: every direct child escapes unharmed with chance 1:X (by size), the others are lost.
   * `roll(odds)` returns true with chance 1:odds. The caller destroys `lost`; their own carried ships go with them.
   */
  async resolveCarrierDestroyed(
    manager: EntityManager,
    carrier: Spacecraft,
    roll: (odds: number) => boolean,
  ): Promise<{ escaped: Spacecraft[]; lost: Spacecraft[] }> {
    const escaped: Spacecraft[] = [];
    const lost: Spacecraft[] = [];
    for (const child of await this.children(manager, carrier.id)) {
      const odds = hangarEscapeOdds(this.gameData.getShipClassDefByKey(child.shipClass.key)?.sizeClass);
      if (odds != null && roll(odds)) {
        child.carriedById = null;
        child.locationId = carrier.locationId;
        escaped.push(child);
      } else lost.push(child);
    }
    for (const child of escaped) {
      await manager.update(Spacecraft, child.id, { carriedById: null, locationId: carrier.locationId });
    }
    return { escaped, lost };
  }

  private launchReason(carrier: Spacecraft): string | null {
    if (carrier.energy < HANGAR_LAUNCH_ENERGY) return `${HANGAR_LAUNCH_ENERGY} Energie erforderlich`;
    if (carrier.reactorFuel < HANGAR_LAUNCH_HYPERMATTER) return `${HANGAR_LAUNCH_HYPERMATTER} Hypermaterie erforderlich`;
    return null;
  }

  /** Column updates only: the loaded ships carry relations that a save would cascade. */
  private async persistLaunch(manager: EntityManager, carrier: Spacecraft, launched: Spacecraft[]): Promise<void> {
    await manager.update(Spacecraft, carrier.id, { energy: carrier.energy, reactorFuel: carrier.reactorFuel });
    for (const ship of launched) {
      await manager.update(Spacecraft, ship.id, { carriedById: null, locationId: carrier.locationId });
    }
  }

  private release(carrier: Spacecraft, target: Spacecraft): void {
    carrier.energy -= HANGAR_LAUNCH_ENERGY;
    carrier.reactorFuel -= HANGAR_LAUNCH_HYPERMATTER;
    target.carriedById = null;
    target.locationId = carrier.locationId;
  }

  private children(manager: EntityManager, carrierId: number): Promise<Spacecraft[]> {
    return manager.find(Spacecraft, { where: { carriedById: carrierId }, relations: ['shipClass'], order: { id: 'ASC' } });
  }

  /** Crew of everything below a ship, nested ships included. */
  private async carriedCrew(manager: EntityManager, carrierId: number): Promise<number> {
    let total = 0;
    for (const child of await manager.find(Spacecraft, { where: { carriedById: carrierId } })) {
      total += child.crew + (await this.carriedCrew(manager, child.id));
    }
    return total;
  }

  private async load(manager: EntityManager, id: number, userId: number): Promise<Spacecraft> {
    const ship = await manager.findOne(Spacecraft, { where: { id, userId }, relations: ['shipClass', 'modules'] });
    if (!ship) throw new NotFoundException('Raumschiff nicht gefunden');
    return ship;
  }
}

/** Ships that are on a field, i.e. not inside a hangar. Use in `where` of location queries. */
export const notCarried = { carriedById: IsNull() } as const;
