import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import type {
  CombatReportDto,
  MovementResultDto,
  MovementStopReason,
} from '@swuniverse/shared';
import {
  MOVEMENT_REACTIONS,
  type MovementReaction,
  type MovementReactionContext,
} from './movement-reaction.port';
import type { Spacecraft } from './entities/spacecraft.entity';
import { resolveSpacecraftLocation, spacecraftSectorString } from './spacecraft-field';

export interface FieldCoordinate {
  x: number;
  y: number;
}

export interface TransitionParticipant {
  id: number;
  /** Losing a required participant ends the flight; fleets hand over instead. */
  required?: boolean;
  canPay(): boolean | Promise<boolean>;
  pay(): void | Promise<void>;
  isDestroyed(): boolean;
}

export interface FieldTransitionPlan<TField> {
  start: FieldCoordinate;
  target: FieldCoordinate;
  resolveField(x: number, y: number): Promise<TField | null>;
  isPassable(field: TField): boolean;
  /** Destroyed participants drop out; the others fly on (STU `FlightCompany`). */
  participants: TransitionParticipant[];
  enter(field: TField, coordinate: FieldCoordinate): void | Promise<void>;
  /** Context handed to the movement reactions after each entered field. */
  reactionContext(field: TField, coordinate: FieldCoordinate): MovementReactionContext;
  /** Reloads moving ships after losses or a reaction changed them. */
  refreshParticipants?(): void | Promise<void>;
}

@Injectable()
export class FieldTransitionExecutor {
  constructor(
    @Optional()
    @Inject(MOVEMENT_REACTIONS)
    private readonly reactions: MovementReaction[] = [],
  ) {}

  /** A discontinuous passage enters only its destination, never an invented route. */
  async enterDestination<TField>(
    field: TField,
    isPassable: (field: TField) => boolean,
    enter: (field: TField) => void | Promise<void>,
  ): Promise<void> {
    if (!isPassable(field)) throw new BadRequestException('Das Zielfeld ist nicht passierbar');
    await enter(field);
  }

  /**
   * Alert reaction for ships that become attackable on their current field
   * without a flight step (system or wormhole entry, hyperdrive/cloak off,
   * standby, interception, escape): STU `AlertReactionFacade::doItAll`.
   */
  async reactInPlace(leader: Spacecraft, participants: Spacecraft[] = [leader]): Promise<CombatReportDto[]> {
    const field = resolveSpacecraftLocation(leader);
    const fieldId = leader.location?.systemFieldId ?? leader.location?.galaxyFieldId;
    if (!field || fieldId == null) return [];
    const reports: CombatReportDto[] = [];
    await this.react(
      { scope: field.scope, fieldId, coordinate: { x: field.x, y: field.y }, leader, participants },
      reports,
    );
    return reports;
  }

  async execute<TField>(
    plan: FieldTransitionPlan<TField>,
  ): Promise<MovementResultDto> {
    const route = this.route(plan.start, plan.target);
    let completedSteps = 0;
    let reached: { field: TField; coordinate: FieldCoordinate } | null = null;
    const combatReports: CombatReportDto[] = [];
    const active = () => plan.participants.filter((participant) => !participant.isDestroyed());
    const lost = () =>
      active().length === 0 ||
      plan.participants.some((participant) => participant.required && participant.isDestroyed());
    // STU `reachedDestinationDestroyed`: where everybody was lost.
    const destroyedLine = () => {
      if (!reached || active().length > 0) return null;
      const { leader } = plan.reactionContext(reached.field, reached.coordinate);
      const name = plan.participants.length > 1 ? 'gesamte Flotte' : leader.name;
      return `Beim Einflug in Sektor ${spacecraftSectorString(leader)} wurde die ${name} zerstört`;
    };
    const result = (stopReason: MovementStopReason): MovementResultDto => {
      const destroyed = stopReason === 'DESTROYED' ? destroyedLine() : null;
      return {
        plannedSteps: route.length,
        completedSteps,
        stopReason,
        movedShipIds: completedSteps === 0 ? [] : active().map((participant) => participant.id),
        destroyedShipIds: plan.participants
          .filter((participant) => participant.isDestroyed())
          .map((participant) => participant.id),
        combatReports,
        ...(destroyed ? { information: [destroyed] } : {}),
      };
    };

    for (const coordinate of route) {
      const field = await plan.resolveField(coordinate.x, coordinate.y);
      if (!field) throw new BadRequestException('Das nächste Feld existiert nicht');
      if (!plan.isPassable(field)) {
        throw new BadRequestException('Das nächste Feld ist nicht passierbar');
      }
      if (lost()) return result('DESTROYED');
      const moving = active();
      const affordability = await Promise.all(moving.map((participant) => participant.canPay()));
      if (affordability.includes(false)) {
        return result('INSUFFICIENT_ENERGY');
      }
      await Promise.all(moving.map((participant) => participant.pay()));
      await plan.enter(field, coordinate);
      reached = { field, coordinate };
      completedSteps += 1;
      if (lost()) return result('DESTROYED');
      // A field consequence destroyed someone: hand over before reacting.
      if (active().length < moving.length) await plan.refreshParticipants?.();
      const reaction = await this.react(plan.reactionContext(field, coordinate), combatReports);
      if (reaction.changed) await plan.refreshParticipants?.();
      if (lost()) return result('DESTROYED');
      if (reaction.stop) return result('ALERT_COMBAT');
    }

    return result('ARRIVED');
  }

  /** Runs the reactions in order; the first requested stop ends the round. */
  private async react(
    context: MovementReactionContext,
    combatReports: CombatReportDto[],
  ): Promise<{ stop: boolean; changed: boolean }> {
    let changed = false;
    for (const reaction of this.reactions) {
      const outcome = await reaction.afterTransition(context);
      if (outcome?.reports) combatReports.push(...outcome.reports);
      changed ||= Boolean(outcome?.changedParticipants);
      if (outcome?.stop) return { stop: true, changed };
    }
    return { stop: false, changed };
  }

  private route(
    start: FieldCoordinate,
    target: FieldCoordinate,
  ): FieldCoordinate[] {
    const dx = target.x - start.x;
    const dy = target.y - start.y;
    if (dx !== 0 && dy !== 0) {
      throw new BadRequestException(
        'Nur waagerechte oder senkrechte Bewegung möglich',
      );
    }
    if (dx === 0 && dy === 0) {
      throw new BadRequestException('Das Schiff befindet sich bereits am Ziel');
    }
    const steps = Math.abs(dx || dy);
    const stepX = Math.sign(dx);
    const stepY = Math.sign(dy);
    return Array.from({ length: steps }, (_, index) => ({
      x: start.x + stepX * (index + 1),
      y: start.y + stepY * (index + 1),
    }));
  }
}
