jest.mock('./entities/spacecraft.entity', () => ({
  Spacecraft: class Spacecraft {},
  SpacecraftStatus: { IDLE: 'IDLE', DESTROYED: 'DESTROYED' },
}));
jest.mock('../events/game-event.service', () => ({
  GameEventService: class GameEventService {},
}));
jest.mock('../events/entities/game-event.entity', () => ({
  GameEventType: { HYPERSPACE_INTERCEPTED: 'HYPERSPACE_INTERCEPTED' },
}));
jest.mock('../websocket/game.gateway', () => ({
  GameGateway: class GameGateway {},
}));

import { BadRequestException } from '@nestjs/common';
import { HyperdriveDisruptionService } from './hyperdrive-disruption.service';

const galaxyField = (id: number) => ({
  id,
  userId: id,
  name: `Ship ${id}`,
  status: 'IDLE',
  locationId: 42,
  location: {
    id: 42,
    kind: 'GALAXY_FIELD',
    galaxyField: { layerId: 1, cx: 2, cy: 3 },
  },
  runtimeSystems: {
    WARPDRIVE: { active: true, integrity: 100, cooldown: 0 },
  },
});

function setup(target: any = galaxyField(2)) {
  const shipRepo = {
    findOne: jest.fn().mockResolvedValue(target),
    find: jest.fn(async () => []),
    save: jest.fn(async (ship) => ship),
  };
  const runtimeState = {
    initialize: jest.fn((ship) => ship.runtimeSystems),
  };
  const gateway = { emitToUser: jest.fn() };
  const gameEvents = { recordSpacecraft: jest.fn(async () => undefined) };
  const interactionContext = {
    load: jest.fn(async () => ({ targetOnVacation: false })),
  };
  const messaging = { sendFromPlayer: jest.fn(async () => undefined) };
  const transitions = { reactInPlace: jest.fn(async () => []) };
  return {
    service: new HyperdriveDisruptionService(
      shipRepo as never,
      runtimeState as never,
      gateway as never,
      gameEvents as never,
      interactionContext as never,
      messaging as never,
      transitions as never,
    ),
    shipRepo,
    interactionContext,
    messaging,
    transitions,
  };
}

describe('HyperdriveDisruptionService', () => {
  it('uses canonical galaxy scope and loads target location relations', async () => {
    const target = galaxyField(2);
    const interceptor = galaxyField(1);
    const { service, shipRepo } = setup(target);

    await expect(
      service.intercept(interceptor as never, 2),
    ).resolves.toMatchObject({
      intercepted: true,
      field: { scope: 'GALAXY', layerId: 1, x: 2, y: 3 },
    });
    expect(shipRepo.findOne).toHaveBeenCalledWith({
      where: { id: 2 },
      relations: ['location', 'location.galaxyField', 'location.systemField', 'fleet'],
    });
  });

  describe('interception message (STU InterceptShipCore)', () => {
    it('tells the target owner in the name of the interceptor owner', async () => {
      const { service, messaging } = setup(galaxyField(2));

      await service.intercept(galaxyField(1) as never, 2);

      expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
        1,
        2,
        'Die Ship 2 wurde von der Ship 1 abgefangen',
        'SHIP',
        { kind: 'SPACECRAFT', id: 2 },
      );
    });

    it('names the intercepted fleet', async () => {
      const target = { ...galaxyField(2), fleetId: 7, fleet: { name: 'Rotte Blau' } };
      const { service, shipRepo, messaging } = setup(target);
      shipRepo.find.mockResolvedValueOnce([target] as never);

      await service.intercept(galaxyField(1) as never, 2);

      expect(messaging.sendFromPlayer).toHaveBeenCalledWith(
        1,
        2,
        'Die Flotte Rotte Blau wurde von der Ship 1 abgefangen',
        'SHIP',
        { kind: 'SPACECRAFT', id: 2 },
      );
    });

    it('decloaks the interceptor and reports it', async () => {
      const interceptor = galaxyField(1);
      (interceptor.runtimeSystems as Record<string, unknown>).CLOAK = { active: true, cooldown: 0, integrity: 100 };
      const { service, shipRepo } = setup(galaxyField(2));

      const result = await service.intercept(interceptor as never, 2);

      expect((interceptor.runtimeSystems as Record<string, { active: boolean }>).CLOAK.active).toBe(false);
      expect(shipRepo.save).toHaveBeenCalledWith(interceptor);
      expect(result.message).toContain('Ship 1: System Tarnung deaktiviert');
    });
  });

  it.each([
    ['effective vacation', true, true],
    ['pending vacation', false, false],
    ['no vacation', false, false],
  ])('protects interception targets during %s', async (_label, effective, rejected) => {
    const target = galaxyField(2);
    const interceptor = galaxyField(1);
    const { service, interactionContext } = setup(target);
    interactionContext.load.mockResolvedValue({ targetOnVacation: effective });

    const action = service.intercept(interceptor as never, 2);

    if (rejected) {
      await expect(action).rejects.toThrow(
        'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!',
      );
    } else {
      await expect(action).resolves.toMatchObject({ intercepted: true });
    }
  });

  describe('alert check (STU InterceptShipCore::intercept)', () => {
    it('exposes the target fleet and the interceptor fleet that left hyperspace', async () => {
      const target = { ...galaxyField(2), fleetId: 7 };
      const targetWing = { ...galaxyField(3), fleetId: 7 };
      const interceptor = { ...galaxyField(1), fleetId: 8 };
      const interceptorWing = { ...galaxyField(4), fleetId: 8 };
      const { service, shipRepo, transitions } = setup(target);
      shipRepo.find
        .mockResolvedValueOnce([target, targetWing] as never)
        .mockResolvedValueOnce([interceptor, interceptorWing] as never);

      await service.intercept(interceptor as never, 2);

      expect(transitions.reactInPlace).toHaveBeenCalledTimes(2);
      expect(transitions.reactInPlace).toHaveBeenCalledWith(target, [target, targetWing]);
      expect(transitions.reactInPlace).toHaveBeenCalledWith(interceptor, [interceptor, interceptorWing]);
    });

    it('returns the alert fights of the interception', async () => {
      const target = galaxyField(2);
      const interceptor = galaxyField(1);
      const { service, transitions } = setup(target);
      const report = { rounds: [] };
      transitions.reactInPlace.mockResolvedValueOnce([report] as never);

      const result = await service.intercept(interceptor as never, 2);

      expect(result.combatReports).toEqual([report]);
    });

    it('leaves out an interceptor that waited outside hyperspace', async () => {
      const target = galaxyField(2);
      const interceptor = galaxyField(1);
      interceptor.runtimeSystems.WARPDRIVE.active = false;
      const { service, transitions } = setup(target);

      await service.intercept(interceptor as never, 2);

      expect(transitions.reactInPlace).toHaveBeenCalledTimes(1);
      expect(transitions.reactInPlace).toHaveBeenCalledWith(target, [target]);
    });
  });

  it('pulls both co-located fleets out of hyperspace', async () => {
    const target = { ...galaxyField(2), fleetId: 7 };
    const targetWing = { ...galaxyField(3), fleetId: 7 };
    const interceptor = { ...galaxyField(1), fleetId: 8 };
    const interceptorWing = { ...galaxyField(4), fleetId: 8 };
    const { service, shipRepo } = setup(target);
    shipRepo.find
      .mockResolvedValueOnce([target, targetWing] as never)
      .mockResolvedValueOnce([interceptor, interceptorWing] as never);

    await service.intercept(interceptor as never, 2);

    expect(target.runtimeSystems.WARPDRIVE.active).toBe(false);
    expect(targetWing.runtimeSystems.WARPDRIVE.active).toBe(false);
    expect(interceptor.runtimeSystems.WARPDRIVE.active).toBe(false);
    expect(interceptorWing.runtimeSystems.WARPDRIVE.active).toBe(false);
    expect(shipRepo.save).toHaveBeenCalledWith(targetWing);
    expect(shipRepo.save).toHaveBeenCalledWith(interceptorWing);
  });

  it('rejects canonical system scope', async () => {
    const target = {
      ...galaxyField(2),
      location: {
        id: 43,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 4, sx: 5, sy: 6 },
      },
    };
    const { service } = setup(target);

    await expect(service.intercept(galaxyField(1) as never, 2)).rejects.toThrow(
      'Ziel befindet sich nicht im Hyperraum',
    );
  });

  it('requires the interceptor canonical scope to be galaxy', async () => {
    const interceptor = {
      ...galaxyField(1),
      location: {
        id: 43,
        kind: 'SYSTEM_FIELD',
        systemField: { starSystemId: 4, sx: 5, sy: 6 },
      },
    };
    const { service } = setup();

    await expect(
      service.intercept(interceptor as never, 2),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
