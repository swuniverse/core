import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  type ColonyTickEvent,
  MessageTargetKind,
} from '@swuniverse/shared';
import { EntityManager, QueryDeepPartialEntity, Repository } from 'typeorm';
import { Message } from './entities/message.entity';
import { MessageFolder } from './message-folder';
import {
  ColonyEventSeverity,
  ColonyEventType,
  CreateColonyEventInput,
} from './colony-event.types';

/** STU `%s auf Feld %d …`: several buildings of one kind finish in the same tick. */
const onField = (event: ColonyTickEvent) =>
  event.fieldIndex == null ? '' : ` auf Feld ${event.fieldIndex}`;

/** Some measures keep the terrain name (a cleared meadow stays "Wiese"), so those name the measure instead. */
const terraformingMessage = (event: ColonyTickEvent) => {
  const { fieldIndex = '?', fromTerrain, toTerrain, measure } = event;
  if (fromTerrain && toTerrain && fromTerrain !== toTerrain)
    return `Geoengineering auf Feld ${fieldIndex} abgeschlossen: ${fromTerrain} wurde in ${toTerrain} umgewandelt.`;
  if (toTerrain && measure)
    return `Geoengineering auf Feld ${fieldIndex} abgeschlossen: ${measure} (${toTerrain}).`;
  return `Geoengineering auf Feld ${fieldIndex} wurde abgeschlossen.`;
};

@Injectable()
export class ColonyEventService {
  constructor(
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
  ) {}

  async createTickEvents(
    colonyId: number,
    userId: number,
    events: ColonyTickEvent[],
    tickId?: number | null,
    manager?: EntityManager,
  ): Promise<Message[]> {
    const created: Message[] = [];
    for (const event of events) {
      created.push(
        await this.createActionEvent(
          {
            colonyId,
            userId,
            tickId: tickId ?? null,
            ...this.formatTickEvent(event),
          },
          manager,
        ),
      );
    }
    return created;
  }

  async createActionEvent(
    input: CreateColonyEventInput,
    manager?: EntityManager,
  ): Promise<Message> {
    const repository = manager?.getRepository(Message) ?? this.messageRepo;
    const deliveryKey =
      input.originEventId == null
        ? null
        : `colony-event:${input.originEventId}`;
    const values = {
      senderId: input.userId,
      recipientId: input.userId,
      body: input.message,
      isSystem: true,
      folder: MessageFolder.COLONY,
      deliveryKey,
      originKind: 'COLONY_EVENT',
      originEventId: input.originEventId ?? null,
      originEventType: input.type,
      originSeverity: input.severity ?? ColonyEventSeverity.INFO,
      originColonyId: input.colonyId,
      targetKind: MessageTargetKind.COLONY,
      targetId: input.colonyId,
      originPayload: input.payload ?? {},
      originTickId: input.tickId ?? null,
    };
    if (!deliveryKey) return repository.save(repository.create(values));

    const inserted = await repository
      .createQueryBuilder()
      .insert()
      .into(Message)
      .values(values as QueryDeepPartialEntity<Message>)
      .orIgnore()
      .returning('*')
      .execute();
    const insertedId = inserted.identifiers[0]?.id as number | undefined;
    if (insertedId !== undefined) {
      const message = await repository.findOneBy({ id: insertedId });
      if (message) return message;
    }
    const existing = await repository.findOneBy({ deliveryKey });
    if (!existing) {
      throw new Error('Colony event delivery key was not persisted');
    }
    return existing;
  }

  private formatTickEvent(
    event: ColonyTickEvent,
  ): Omit<CreateColonyEventInput, 'colonyId' | 'userId'> {
    switch (event.type) {
      case 'BUILDING_DEACTIVATED':
        return {
          type: ColonyEventType.BUILDING_DEACTIVATED,
          severity: ColonyEventSeverity.WARNING,
          message: `${event.buildingName ?? 'Gebäude'}${onField(event)} wurde deaktiviert (${event.reason ?? 'Mangel'}).`,
          payload: { ...event },
        };
      case 'STORAGE_FULL':
        return {
          type: ColonyEventType.STORAGE_FULL,
          severity: ColonyEventSeverity.WARNING,
          message: 'Das Lager der Kolonie ist voll.',
          payload: { ...event },
        };
      case 'BUILDING_FINISHED':
        return {
          type: ColonyEventType.BUILDING_FINISHED,
          severity: ColonyEventSeverity.INFO,
          message:
            (event.activated
              ? `${event.buildingName ?? 'Gebäude'}${onField(event)} wurde fertiggestellt und aktiviert.`
              : `${event.buildingName ?? 'Gebäude'}${onField(event)} wurde fertiggestellt, aber nicht aktiviert (${event.reason ?? 'Grund unbekannt'}).`) +
            ((event.reactivatedCount ?? 0) > 0
              ? ` Es wurden ${event.reactivatedCount} Orbitalgebäude reaktiviert.`
              : ''),
          payload: { ...event },
        };
      case 'TERRAFORMING_FINISHED':
        return {
          type: ColonyEventType.TERRAFORMING_FINISHED,
          severity: ColonyEventSeverity.INFO,
          message: terraformingMessage(event),
          payload: { ...event },
        };
      case 'WRECK_REPAIRED':
        return {
          type: ColonyEventType.WRECK_REPAIRED,
          severity: ColonyEventSeverity.INFO,
          message: `Das Wrack auf Feld ${event.fieldIndex ?? '?'} wurde repariert${event.reason ? `: ${event.reason} liegt im Inventar` : ''}${event.amount ? `, dazu ${event.amount} Droiden als Besatzung` : ''}.`,
          payload: { ...event },
        };
      case 'DOME_FINISHED':
        return {
          type: ColonyEventType.DOME_FINISHED,
          severity: ColonyEventSeverity.INFO,
          message: `Die Kuppel auf Feld ${event.fieldIndex ?? '?'} wurde fertiggestellt.`,
          payload: { ...event },
        };
      case 'CREW_LIMIT_EXCEEDED':
        return {
          type: ColonyEventType.CREW_LIMIT_EXCEEDED,
          severity: ColonyEventSeverity.WARNING,
          message: `${event.amount ?? 0} Crew hat die Kolonie wegen Limitüberschreitung verlassen.`,
          payload: { ...event },
        };
      default:
        return {
          type: event.type as ColonyEventType,
          severity: ColonyEventSeverity.INFO,
          message: event.reason ?? event.type,
          payload: { ...event },
        };
    }
  }
}
