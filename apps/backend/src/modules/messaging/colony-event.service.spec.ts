import { MessageTargetKind } from '@swuniverse/shared';
import { ColonyEventService } from './colony-event.service';
import { ColonyEventType } from './colony-event.types';
import { Message } from './entities/message.entity';

describe('ColonyEventService', () => {
  it('delivers a durable origin once and preserves its structured metadata', async () => {
    const saved: Partial<Message>[] = [];
    let pendingValues: Partial<Message> | undefined;
    const repository = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      createQueryBuilder: jest.fn(() => {
        const queryBuilder = {
          insert: jest.fn().mockReturnThis(),
          into: jest.fn().mockReturnThis(),
          values: jest.fn((value) => {
            pendingValues = value;
            return queryBuilder;
          }),
          orIgnore: jest.fn().mockReturnThis(),
          returning: jest.fn().mockReturnThis(),
          execute: jest.fn(async () => {
            if (saved.length) return { identifiers: [] };
            saved.push({ ...pendingValues, id: 31 });
            return { identifiers: [{ id: 31 }] };
          }),
        } as {
          insert: () => unknown;
          into: () => unknown;
          values: (value: Partial<Message>) => typeof queryBuilder;
          orIgnore: () => unknown;
          returning: () => unknown;
          execute: () => Promise<{ identifiers: Array<{ id?: number }> }>;
        };
        return queryBuilder;
      }),
      findOneBy: jest.fn(async (where: Partial<Message>) => {
        if (where.id === 31 || where.deliveryKey === 'colony-event:91') {
          return saved[0] as Message;
        }
        return null;
      }),
    };
    const service = new ColonyEventService(repository as never);
    const input = {
      originEventId: 91,
      colonyId: 7,
      userId: 4,
      type: ColonyEventType.BUILDING_FINISHED,
      title: 'Fabrication complete',
      message: 'The factory completed its work.',
      payload: { buildingId: 12, output: { amount: 3 } },
      tickId: 123456,
    };

    const first = await service.createActionEvent(input);
    const second = await service.createActionEvent(input);

    expect(first).toBe(second);
    expect(saved).toEqual([
      expect.objectContaining({
        deliveryKey: 'colony-event:91',
        originKind: 'COLONY_EVENT',
        originEventId: 91,
        originEventType: ColonyEventType.BUILDING_FINISHED,
        originColonyId: 7,
        targetKind: MessageTargetKind.COLONY,
        targetId: 7,
        originPayload: { buildingId: 12, output: { amount: 3 } },
        originTickId: 123456,
      }),
    ]);
  });

  it('says what geoengineering turned into what', async () => {
    const repository = { create: jest.fn((value) => value), save: jest.fn(async (value) => value) };
    const service = new ColonyEventService(repository as never);
    const created = await service.createTickEvents(7, 4, [
      { type: 'TERRAFORMING_FINISHED', fieldIndex: 23, fromTerrain: 'Bewachsene Felsplatte', toTerrain: 'Felsplatte', measure: 'Roden' },
      { type: 'TERRAFORMING_FINISHED', fieldIndex: 24, fromTerrain: 'Wiese', toTerrain: 'Wiese', measure: 'Roden' },
      { type: 'TERRAFORMING_FINISHED', fieldIndex: 25 },
    ]);
    expect(created.map((message) => message.body)).toEqual([
      'Geoengineering auf Feld 23 abgeschlossen: Bewachsene Felsplatte wurde in Felsplatte umgewandelt.',
      'Geoengineering auf Feld 24 abgeschlossen: Roden (Wiese).',
      'Geoengineering auf Feld 25 wurde abgeschlossen.',
    ]);
  });

  it('names the field like STU, so several buildings of one kind finishing together stay distinguishable', async () => {
    const repository = { create: jest.fn((value) => value), save: jest.fn(async (value) => value) };
    const service = new ColonyEventService(repository as never);
    const created = await service.createTickEvents(7, 4, [
      { type: 'BUILDING_FINISHED', buildingName: 'Bantha-Farm', fieldIndex: 14, activated: true },
      { type: 'BUILDING_FINISHED', buildingName: 'Bantha-Farm', fieldIndex: 15, activated: true },
      { type: 'BUILDING_DEACTIVATED', buildingName: 'Mine', fieldIndex: 3, reason: 'Energie' },
      { type: 'BUILDING_FINISHED', buildingName: 'Altbau', activated: true },
    ]);
    expect(created.map((message) => message.body)).toEqual([
      'Bantha-Farm auf Feld 14 wurde fertiggestellt und aktiviert.',
      'Bantha-Farm auf Feld 15 wurde fertiggestellt und aktiviert.',
      'Mine auf Feld 3 wurde deaktiviert (Energie).',
      'Altbau wurde fertiggestellt und aktiviert.',
    ]);
  });
});
