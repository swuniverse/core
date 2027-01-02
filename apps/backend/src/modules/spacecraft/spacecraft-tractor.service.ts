import { BadRequestException, HttpException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { isVacationEffective, type SpacecraftTractorResultDto } from '@swuniverse/shared';
import { DataSource, EntityManager } from 'typeorm';
import { MessageFolder } from '../messaging/message-folder';
import { MessagingService } from '../messaging/messaging.service';
import { getRuntimeSystemsForModule, SpacecraftRuntimeStateService } from './spacecraft-runtime-state.service';
import { Spacecraft, SpacecraftKind, SpacecraftStatus } from './entities/spacecraft.entity';
import { reactToThreat, THREAT_REACTIONS, type ThreatReaction } from './threat-reaction.port';
import { spacecraftMessageTarget } from './spacecraft-status.util';
import { SpacecraftDestructionService } from './spacecraft-destruction.service';
import { SpacecraftDestructionCause } from './spacecraft-destruction-cause';
import { spacecraftSectorString } from './spacecraft-field';
import { FieldTransitionExecutor } from './field-transition-executor';
import { CrewEnhancementService } from './crew-enhancement.service';
import { CrewEnhancementEvent } from './crew-expertise';
import { releaseTractorBeam, sendTractorReleaseNotices, tractorReleaseNotice } from './tractor-beam-release';

const TRACTOR_ACTIVATION_EPS = 2;
const TRACTOR_ESCAPE_EPS = 20;
const LOCK_RELATIONS = [
  'modules',
  'user',
  'location',
  'location.galaxyField',
  'location.systemField',
  'location.systemField.starSystem',
];

type TractorEscapeOutcome = 'ESCAPED' | 'SHIELD_DAMAGE' | 'HULL_DAMAGE';

@Injectable()
export class SpacecraftTractorService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly messaging: MessagingService,
    private readonly destruction: SpacecraftDestructionService,
    @Inject(THREAT_REACTIONS)
    private readonly threatReactions: ThreatReaction[] = [],
    private readonly transitions: FieldTransitionExecutor = new FieldTransitionExecutor(),
    @Optional() private readonly crewEnhancement?: CrewEnhancementService,
  ) {}

  /**
   * STU `ActivateTractorBeam`: an alerted target reacts before the beam locks
   * (`ThreatReaction`), then every check runs again on the survivors.
   */
  async activate(
    sourceId: number,
    userId: number,
    targetId: number,
  ): Promise<SpacecraftTractorResultDto> {
    await this.dataSource.transaction((manager) => this.check(manager, sourceId, userId, targetId, false));
    const threatReport = await reactToThreat(this.threatReactions, sourceId, targetId, 'ACTIVATE_TRACTOR');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const { source, target, systems, tractor } = await this.check(manager, sourceId, userId, targetId, true);
        source.energy -= TRACTOR_ACTIVATION_EPS;
        source.tractoredShipId = target.id;
        source.tractoredShip = target;
        tractor.active = true;
        source.runtimeSystems = systems;
        await manager.save(source);
        await this.crewEnhancement?.enhanceSpacecraft(source.id, CrewEnhancementEvent.ACTIVATE_TRACTOR_BEAM, manager);
        await this.messaging.sendFromPlayer(
          source.userId,
          target.userId,
          `Die ${target.name} wurde in Sektor ${spacecraftSectorString(source)} vom Traktorstrahl der ${source.name} erfasst`,
          MessageFolder.SHIP,
          spacecraftMessageTarget(target),
        );
        return { message: `Der Traktorstrahl wurde auf die ${target.name} gerichtet`, threatReport };
      });
    } catch (error) {
      // The reaction is already persisted; report it together with the abort.
      if (!threatReport || !(error instanceof HttpException)) throw error;
      return { message: error.message, threatReport };
    }
  }

  private async check(
    manager: EntityManager,
    sourceId: number,
    userId: number,
    targetId: number,
    afterThreat: boolean,
  ) {
    const [source, target] = await Promise.all([
      this.lock(manager, sourceId),
      this.lock(manager, targetId),
    ]);
    // Destroyed ships are removed; before the reaction the first check proved both existed.
    if (afterThreat && (!source || source.status === SpacecraftStatus.DESTROYED)) {
      throw new BadRequestException('Das Schiff wurde bei dem Angriff zerstört');
    }
    if (afterThreat && (!target || target.status === SpacecraftStatus.DESTROYED)) {
      throw new BadRequestException('Das Ziel wurde bei dem Angriff zerstört');
    }
    if (!source || source.userId !== userId) {
      throw new NotFoundException('Schiff nicht gefunden');
    }
    if (!target) throw new BadRequestException('Ziel nicht gefunden');
    // STU `ActivateTractorBeam` only tractors ships; stations (and their trade posts) stay put.
    if (target.kind === SpacecraftKind.STATION) throw new BadRequestException('Das Ziel kann nicht erfasst werden');
    if (target.user && isVacationEffective(target.user)) {
      throw new BadRequestException('Der Spieler befindet sich im Urlaubsmodus');
    }
    if (source.id === target.id || source.locationId !== target.locationId) {
      throw new BadRequestException('Das Ziel befindet sich nicht am selben Feld');
    }
    if (
      source.status !== SpacecraftStatus.IDLE ||
      target.status !== SpacecraftStatus.IDLE
    ) {
      throw new BadRequestException('Traktorstrahl nur zwischen einsatzbereiten Schiffen möglich');
    }
    const [sourceTractor, targetTractor] = await Promise.all([
      manager.findOneBy(Spacecraft, { tractoredShipId: source.id }),
      manager.findOneBy(Spacecraft, { tractoredShipId: target.id }),
    ]);
    if (source.tractoredShipId || targetTractor || target.tractoredShipId) {
      throw new BadRequestException('Ein beteiligtes Schiff verwendet bereits einen Traktorstrahl');
    }
    const systems = this.runtimeState.initialize(source);
    const tractor = systems.TRACTOR_BEAM;
    if (!tractor) throw new BadRequestException('Kein Traktorstrahl installiert');
    if (tractor.integrity <= 0) {
      throw new BadRequestException(afterThreat ? 'Der Traktorstrahl wurde bei dem Angriff zerstört' : 'Traktorstrahl zerstört');
    }
    if (tractor.cooldown > 0) throw new BadRequestException(`Cooldown ${tractor.cooldown}`);
    // STU `TractorBeamShipSystem::checkActivationConditions`, in STU order.
    const blocked = systems.CLOAK?.active
      ? 'die Tarnung aktiviert ist'
      : systems.SHIELDS?.active
        ? 'die Schilde aktiviert sind'
        : source.dockedAtId != null
          ? 'das Schiff angedockt ist'
          : sourceTractor
            ? `das Schiff selbst von dem Traktorstrahl der ${sourceTractor.name} erfasst ist`
            : null;
    if (blocked) {
      throw new BadRequestException(
        `${source.name}: System Traktorstrahl konnte nicht aktiviert werden, weil ${blocked}`,
      );
    }
    // STU checks the target shields only after the threat reaction.
    if (afterThreat && this.runtimeState.initialize(target).SHIELDS?.active) {
      throw new BadRequestException(`Die ${target.name} kann aufgrund der aktiven Schilde nicht erfasst werden`);
    }
    if (source.energy < TRACTOR_ACTIVATION_EPS) {
      throw new BadRequestException('Nicht genug Energie für den Traktorstrahl');
    }
    return { source, target, systems, tractor };
  }

  async escape(
    targetId: number,
    userId: number,
    roll: (min: number, max: number) => number = randomInt,
  ) {
    const escape = await this.dataSource.transaction(async (manager) => {
      const target = await this.lock(manager, targetId);
      if (!target || target.userId !== userId) {
        throw new NotFoundException('Schiff nicht gefunden');
      }
      const source = await manager.findOne(Spacecraft, {
        where: { tractoredShipId: target.id },
        relations: LOCK_RELATIONS,
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      if (!source) throw new BadRequestException('Das Schiff wird nicht festgehalten');
      if (target.energy < TRACTOR_ESCAPE_EPS) {
        throw new BadRequestException('Nicht genug Energie für Fluchtversuch (20 benötigt)');
      }

      const targetSystems = this.runtimeState.initialize(target);
      const shields = targetSystems.SHIELDS;
      if (!shields || shields.integrity <= 0) {
        throw new BadRequestException('Deflektorschilde sind nicht funktionsfähig');
      }
      target.energy -= TRACTOR_ESCAPE_EPS;

      // STU `EscapeTractorBeam::escape`: read before the beam breaks.
      const sourceWarped = this.runtimeState.initialize(source).WARPDRIVE?.active === true;
      let outcome: TractorEscapeOutcome;
      let message: string;
      const chance = roll(1, 100);
      if (chance < 11) {
        outcome = 'ESCAPED';
        message = 'Der Fluchtversuch ist gelungen';
        // STU `EscapeTractorBeam::escape`: the beam system is destroyed (status 0).
        const sourceSystems = this.runtimeState.initialize(source);
        if (sourceSystems.TRACTOR_BEAM) sourceSystems.TRACTOR_BEAM.integrity = 0;
        const beamModules = (source.modules ?? []).filter((module) =>
          getRuntimeSystemsForModule(module).includes('TRACTOR_BEAM'),
        );
        for (const module of beamModules) {
          module.integrity = 0;
          module.isActive = false;
        }
        if (beamModules.length) await manager.save(beamModules);
        await this.release(manager, source);
        await this.crewEnhancement?.enhanceSpacecraft(target.id, CrewEnhancementEvent.ESCAPE_TRACTOR_BEAM, manager);
      } else if (chance < 55) {
        outcome = 'SHIELD_DAMAGE';
        const damage = roll(5, 25);
        shields.integrity = Math.max(0, shields.integrity - damage);
        if (shields.integrity === 0) shields.active = false;
        target.runtimeSystems = targetSystems;
        message = `Der Fluchtversuch ist fehlgeschlagen: Schilde ${damage} % beschädigt`;
      } else {
        outcome = 'HULL_DAMAGE';
        const damagePercent = roll(10, 25);
        const damage = Math.ceil(target.hullMax * damagePercent / 100);
        target.hull = Math.max(0, target.hull - damage);
        message = `Der Fluchtversuch ist fehlgeschlagen: Hülle ${damage} beschädigt`;
      }
      await manager.save(target);
      // STU `EscapeTractorBeam::escapeFailed`: a broken hull runs the destruction pipeline in the same transaction.
      const destruction =
        target.hull === 0
          ? await this.destruction.destroyFromCombatInManager(
              manager,
              target.id,
              { userId: source.userId, name: source.name },
              SpacecraftDestructionCause.ESCAPE_TRACTOR,
            )
          : null;
      return { outcome, message, energy: target.energy, source, target, sourceWarped, destruction };
    });
    const { source, target, sourceWarped, destruction, ...result } = escape;
    const destroyed = destruction !== null;
    await destruction?.afterCommit();
    const folder = source.kind === SpacecraftKind.STATION ? MessageFolder.STATION : MessageFolder.SHIP;
    if (result.outcome === 'ESCAPED') await this.reportRelease(source, target);
    // STU `EscapeTractorBeam`: every outcome is reported in the escaping owner's name.
    await this.messaging.sendFromPlayer(
      target.userId,
      source.userId,
      result.outcome === 'ESCAPED'
        ? `Bei dem Fluchtversuch der ${target.name} wurde der Traktorstrahl der ${source.name} in Sektor ${spacecraftSectorString(target)} zerstört`
        : destroyed
          ? `Die ${target.name} wurde beim Fluchtversuch zerstört`
          : `Der Fluchtversuch der ${target.name} ist gescheitert`,
      folder,
      destroyed ? undefined : spacecraftMessageTarget(source),
    );
    // STU: a ship that leaves a puller in hyperspace is out of it now.
    const combatReports = result.outcome === 'ESCAPED' && sourceWarped ? await this.transitions.reactInPlace(target) : [];
    if (!combatReports.length) return { ...result, combatReports: undefined };
    // The alert fight spent energy after the escape transaction.
    const after = await this.dataSource.manager.findOne(Spacecraft, { where: { id: target.id } });
    return { ...result, energy: after?.energy ?? 0, combatReports };
  }

  async deactivate(sourceId: number, userId: number) {
    const { source, target } = await this.dataSource.transaction(async (manager) => {
      const source = await this.lock(manager, sourceId);
      if (!source || source.userId !== userId) {
        throw new NotFoundException('Schiff nicht gefunden');
      }
      if (this.runtimeState.initialize(source).WARPDRIVE?.active)
        throw new BadRequestException('Der Hyperantrieb ist aktiviert');
      const target = source.tractoredShipId
        ? await manager.findOne(Spacecraft, { where: { id: source.tractoredShipId } })
        : null;
      return { source: await this.release(manager, source), target };
    });
    if (target) await this.reportRelease(source, target);
    return source;
  }

  private release(manager: EntityManager, source: Spacecraft) {
    releaseTractorBeam(source);
    return manager.save(source);
  }

  private reportRelease(source: Spacecraft, target: Spacecraft) {
    return sendTractorReleaseNotices(this.messaging, [tractorReleaseNotice(source, target)]);
  }

  private lock(manager: EntityManager, id: number) {
    return manager.findOne(Spacecraft, {
      where: { id },
      relations: LOCK_RELATIONS,
      // Postgres rejects FOR UPDATE on the nullable side of the relation joins.
      lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
    });
  }
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
