import { Injectable, Inject, Optional } from '@nestjs/common';
import type { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import type { SystemField } from '../starmap/entities/system-field.entity';
import type { Spacecraft } from './entities/spacecraft.entity';
import type { TransactionalNotifications } from '../messaging/messaging.service';

export type FlightConsequenceField = GalaxyField | SystemField;
const DESTROYED_STATUS = 'DESTROYED';

/**
 * Per-ship context of a field entry. A towed ship (sc-WP-TRACT-1a) runs the
 * consequences again without its own flight or deflector costs.
 */
export interface FlightConsequenceContext {
  towed?: boolean;
  /** The coil activation pays the complete jump cost; no per-field deflector charge. */
  navicomputerJump?: boolean;
}

export interface FlightConsequence {
  onEnterField(
    ship: Spacecraft,
    field: FlightConsequenceField,
    messages: string[],
    transaction?: TransactionalNotifications,
    context?: FlightConsequenceContext,
  ): Promise<void> | void;
  onTick(ship: Spacecraft, field: FlightConsequenceField): Promise<void> | void;
}

export const ARRIVAL_CONSEQUENCES = Symbol('ARRIVAL_CONSEQUENCES');

/** Effect of a starting flight on one ship, inside the transaction of the field it enters. */
export type DepartureConsequence = (
  ship: Spacecraft,
  transaction: TransactionalNotifications,
) => Promise<void>;

export const DEPARTURE_CONSEQUENCES = Symbol('DEPARTURE_CONSEQUENCES');

@Injectable()
export class FlightConsequencePipeline {
  constructor(
    @Optional()
    @Inject(ARRIVAL_CONSEQUENCES)
    private readonly consequences: FlightConsequence[] = [],
    @Optional()
    @Inject(DEPARTURE_CONSEQUENCES)
    private readonly departures: DepartureConsequence[] = [],
  ) {}

  async onDeparture(ship: Spacecraft, transaction: TransactionalNotifications): Promise<void> {
    for (const departure of this.departures) await departure(ship, transaction);
  }

  async onEnterField(
    ship: Spacecraft,
    field: FlightConsequenceField,
    transaction?: TransactionalNotifications,
    context?: FlightConsequenceContext,
  ): Promise<string[]> {
    const messages: string[] = [];
    for (const consequence of this.consequences) {
      if (ship.status === DESTROYED_STATUS) break;
      await consequence.onEnterField(ship, field, messages, transaction, context);
    }
    return messages;
  }

  async onTick(ship: Spacecraft, field: FlightConsequenceField): Promise<void> {
    for (const consequence of this.consequences) {
      if (ship.status === DESTROYED_STATUS) break;
      await consequence.onTick(ship, field);
    }
  }
}
