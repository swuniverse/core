import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { CombatReportDto } from '@swuniverse/shared';
import { In, Not, Repository } from 'typeorm';
import type { TransactionalNotifications } from '../messaging/messaging.service';
import type { SpaceLocation } from '../starmap/entities/space-location.entity';
import { DOCK_EPS_COST } from './docking.constants';
import type { FlightDirection } from './entities/flight-signature.entity';
import { Spacecraft, SpacecraftStatus } from './entities/spacecraft.entity';
import { FieldTransitionExecutor } from './field-transition-executor';
import {
  FlightConsequencePipeline,
  type FlightConsequenceContext,
  type FlightConsequenceField,
} from './flight-consequence-pipeline';
import { FlightSignatureService } from './flight-signature.service';
import { isSpacecraftDestroyed } from './spacecraft-status.util';

export interface FlightStepInput {
  /** Locked rows that already stand on the entered field. */
  ships: Spacecraft[];
  /** Locked rows pulled along by the beam of `puller`; they leave no signature. */
  towed?: Spacecraft[];
  puller?: Spacecraft;
  field: FlightConsequenceField;
  origins: Map<number, SpaceLocation | null>;
  /** Null without a cardinal direction (wormhole, jump). */
  direction: FlightDirection | null;
  context?: (ship: Spacecraft) => FlightConsequenceContext;
}

/** A docked ship leaves its station when a flight starts; the undocking costs 1 EPS (STU `DockConsequence`). */
export function undockForFlight(ship: Spacecraft): void {
  if (ship.dockedAtId == null) return;
  if (ship.energy < DOCK_EPS_COST) {
    throw new BadRequestException(
      `${ship.name} konnte wegen Energiemangels nicht abgedockt werden`,
    );
  }
  ship.energy -= DOCK_EPS_COST;
  ship.dockedAtId = null;
  ship.dockedAt = null;
}

/** What every flight route does when ships enter a field, inside the caller's transaction. */
@Injectable()
export class FlightStep {
  constructor(
    private readonly consequences: FlightConsequencePipeline,
    private readonly signatures: FlightSignatureService,
    private readonly transitions: FieldTransitionExecutor,
    @InjectRepository(Spacecraft)
    private readonly shipRepo: Repository<Spacecraft>,
  ) {}

  async enter(step: FlightStepInput, transaction: TransactionalNotifications): Promise<void> {
    const { ships, towed = [], puller, field, origins, direction } = step;
    const { manager } = transaction;
    for (const ship of [...ships, ...towed]) {
      await this.consequences.onDeparture(ship, transaction);
      await manager.save(ship);
    }
    for (const ship of ships) {
      await this.signatures.createMovement(
        ship,
        origins.get(ship.id) ?? null,
        ship.location,
        direction,
        manager,
      );
    }
    const arrive = async (ship: Spacecraft, context?: FlightConsequenceContext) => {
      await this.consequences.onEnterField(ship, field, transaction, context);
      // A destroyed ship is already removed; saving would recreate it.
      if (!isSpacecraftDestroyed(ship)) await manager.save(ship);
    };
    for (const ship of ships) await arrive(ship, step.context?.(ship));
    // The beam breaks when its puller is lost.
    if (puller && isSpacecraftDestroyed(puller)) return;
    for (const ship of towed) await arrive(ship, { towed: true });
  }

  /** STU `ShipMover`: the alert check on the exit of a wormhole or jump, after its commit. */
  async reactOnExit(leaderId: number, shipIds: number[]): Promise<CombatReportDto[]> {
    const arrived = await this.shipRepo.find({
      where: { id: In(shipIds), status: Not(SpacecraftStatus.DESTROYED) },
      relations: ['location', 'location.galaxyField', 'location.systemField'],
      order: { id: 'ASC' },
    });
    const leader = arrived.find((ship) => ship.id === leaderId);
    if (!leader) return [];
    return this.transitions.reactInPlace(
      leader,
      arrived.filter(
        (ship) => ship === leader || (leader.fleetId != null && ship.fleetId === leader.fleetId),
      ),
    );
  }
}
