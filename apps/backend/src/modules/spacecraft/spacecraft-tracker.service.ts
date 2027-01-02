import { isCloaked } from './spacecraft-cloak';
import { isRpgHidden } from './rpg-visibility';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { SpacecraftTrackerDto } from '@swuniverse/shared';
import { DataSource, EntityManager } from 'typeorm';
import { Spacecraft } from './entities/spacecraft.entity';
import { InteractionContextService } from './interaction-context.service';
import { checkInteraction, InteractionRule } from './interaction-policy';
import { SpacecraftRuntimeStateService, type SpacecraftRuntimeSystems } from './spacecraft-runtime-state.service';

export const TRACKER_MAX_TICKS = 70;
export const TRACKER_ACTIVATION_ENERGY = 15;
export const TRACKER_TICK_ENERGY = 7;

export function stopTracking(systems: SpacecraftRuntimeSystems): void {
  const tracker = systems.TRACKER;
  if (!tracker) return;
  systems.TRACKER = {
    ...tracker,
    active: false,
    cooldown: Math.max(1, tracker.cooldown ?? 0),
    targetId: undefined,
    ticksRemaining: undefined,
  };
}

const TRACKING_RULES = [
  InteractionRule.POSITION,
  InteractionRule.SOURCE_CREW,
  InteractionRule.SOURCE_UNSHIELDED,
  InteractionRule.SOURCE_UNCLOAKED,
  InteractionRule.SOURCE_UNHYPERSPACED,
  InteractionRule.TARGET_UNHYPERSPACED,
  InteractionRule.TARGET_UNCLOAKED,
  InteractionRule.TARGET_UNSHIELDED,
  InteractionRule.TARGET_INTACT,
] as const;

@Injectable()
export class SpacecraftTrackerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly runtimeState: SpacecraftRuntimeStateService,
    private readonly interactionContext: InteractionContextService,
  ) {}

  async track(
    sourceId: number,
    targetId: number,
    userId: number,
  ): Promise<SpacecraftTrackerDto> {
    if (sourceId === targetId) throw new BadRequestException('Ungültiges Ziel');
    return this.dataSource.transaction(async (manager) => {
      const ships = await manager.find(Spacecraft, {
        where: [{ id: sourceId }, { id: targetId }],
        relations: { modules: true, shipClass: true, location: { galaxyField: true, systemField: true } },
        lock: { mode: 'pessimistic_write', tables: ['spacecraft'] },
      });
      const source = ships.find((ship) => ship.id === sourceId);
      const target = ships.find((ship) => ship.id === targetId);
      if (!source || source.userId !== userId) {
        throw new NotFoundException('Schiff nicht gefunden');
      }
      if (!target || target.userId === userId) {
        throw new BadRequestException('Zielschiff nicht gefunden');
      }
      const decision = checkInteraction(
        await this.interactionContext.load(source.id, target.id),
        TRACKING_RULES,
      );
      if (!decision.allowed) {
        throw new BadRequestException(decision.reason ?? 'Ziel muss sich auf demselben Feld befinden');
      }
      const systems = this.runtimeState.initialize(source);
      const tracker = systems.TRACKER;
      if (!tracker) throw new BadRequestException('Peilsender nicht verfügbar');
      if (tracker.active || tracker.targetId != null) {
        throw new BadRequestException('Es wird bereits ein Ziel verfolgt');
      }
      if (tracker.integrity <= 0) throw new BadRequestException('Peilsender zerstört');
      if (tracker.cooldown > 0) throw new BadRequestException('Peilsender kühlt noch ab');
      const lrs = systems.LONG_RANGE_SENSORS;
      const nbs = systems.SHORT_RANGE_SENSORS;
      if (!lrs?.active || lrs.integrity <= 0 || !nbs?.active || nbs.integrity <= 0) {
        throw new BadRequestException(
          'Peilsender benötigt aktive intakte Kurz- und Langstreckensensoren',
        );
      }
      if (source.energy < TRACKER_ACTIVATION_ENERGY) {
        throw new BadRequestException('Nicht genug Energie');
      }
      source.energy -= TRACKER_ACTIVATION_ENERGY;
      systems.TRACKER = {
        ...tracker,
        active: true,
        targetId: target.id,
        ticksRemaining: TRACKER_MAX_TICKS,
      };
      source.runtimeSystems = systems;
      await manager.save(source);
      return this.toDto(source, target);
    });
  }

  async deactivate(sourceId: number, userId: number): Promise<void> {
    const source = await this.dataSource.manager.findOne(Spacecraft, {
      where: { id: sourceId, userId },
      relations: { modules: true },
    });
    if (!source || isRpgHidden(source)) throw new NotFoundException('Schiff nicht gefunden');
    this.clearTracker(source);
    await this.dataSource.manager.save(source);
  }

  async get(sourceId: number, userId: number): Promise<SpacecraftTrackerDto | null> {
    const source = await this.dataSource.manager.findOne(Spacecraft, {
      where: { id: sourceId, userId },
      relations: { modules: true },
    });
    if (!source || isRpgHidden(source)) throw new NotFoundException('Schiff nicht gefunden');
    const tracker = this.runtimeState.initialize(source).TRACKER;
    if (!tracker?.active || tracker.targetId == null) return null;
    const target = await this.dataSource.manager.findOne(Spacecraft, {
      where: { id: tracker.targetId },
      relations: { shipClass: true, location: { galaxyField: true, systemField: true } },
    });
    if (!target || isRpgHidden(target)) return null;
    return this.toDto(source, target);
  }

  async processTick(source: Spacecraft): Promise<void> {
    const systems = this.runtimeState.initialize(source);
    const tracker = systems.TRACKER;
    if (!tracker?.active || tracker.targetId == null) return;
    const target = await this.dataSource.manager.findOne(Spacecraft, {
      where: { id: tracker.targetId },
      relations: { location: { galaxyField: true, systemField: true } },
    });
    if (!target || isRpgHidden(target)) {
      this.clearTracker(source);
      return;
    }
    if (source.energy < TRACKER_TICK_ENERGY || (tracker.ticksRemaining ?? 0) <= 1) {
      this.clearTracker(source);
      return;
    }
    source.energy -= TRACKER_TICK_ENERGY;
    systems.TRACKER = { ...tracker, ticksRemaining: (tracker.ticksRemaining ?? 1) - 1 };
    source.runtimeSystems = systems;
  }

  async clearTrackingTarget(manager: EntityManager, targetId: number): Promise<void> {
    const ships = await manager.find(Spacecraft, { relations: { modules: true } });
    for (const source of ships) {
      const tracker = this.runtimeState.initialize(source).TRACKER;
      if (tracker?.targetId !== targetId) continue;
      this.clearTracker(source);
      await manager.save(source);
    }
  }

  assertTrackedTarget(source: Spacecraft, targetId: number): void {
    const tracker = this.runtimeState.initialize(source).TRACKER;
    if (!tracker?.active || tracker.targetId !== targetId) {
      throw new BadRequestException('Ziel wird nicht verfolgt');
    }
  }

  private clearTracker(source: Spacecraft): void {
    const systems = this.runtimeState.initialize(source);
    stopTracking(systems);
    source.runtimeSystems = systems;
  }

  private toDto(source: Spacecraft, target: Spacecraft): SpacecraftTrackerDto {
    const tracker = this.runtimeState.initialize(source).TRACKER!;
    const location = target.location;
    const field = location?.systemField ?? location?.galaxyField;
    return {
      targetId: target.id,
      targetName: target.name,
      ticksRemaining: tracker.ticksRemaining ?? 0,
      // Only the tracker owner reaches this; STU shows the marked target's condition.
      hull: target.hull,
      hullMax: target.hullMax,
      shields: target.shields,
      shieldsMax: target.shieldsMax,
      energy: target.energy,
      energyMax: target.energyMax,
      shipClassId: target.shipClassId,
      shipClassKey: target.shipClass?.key ?? null,
      // STU TrackerSystemData::canAttackCloakedTarget: same location and the target is cloaked.
      canAttack: source.locationId === target.locationId && isCloaked(target),
      location: location
        ? {
            scope: location.systemField ? 'SYSTEM' : 'GALAXY',
            x: location.systemField?.sx ?? location.galaxyField?.cx ?? 0,
            y: location.systemField?.sy ?? location.galaxyField?.cy ?? 0,
            fieldId: field?.id ?? 0,
          }
        : null,
    };
  }
}
