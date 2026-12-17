jest.mock('../starmap/entities/space-location.entity', () => ({ SpaceLocation: class SpaceLocation {} }));
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WsEventType } from '@swuniverse/shared';
import { TickService } from './tick.service';

function fixture(colonyOverride: Record<string, unknown> | null = {}, ship: Record<string, unknown> | null = null) {
  const user = { id: 1, vacationMode: false, vacationStartedAt: null, faction: 'REBEL_ALLIANCE' };
  const colony =
    colonyOverride === null ? null : { id: 10, userId: 1, isAbandoned: false, name: 'Hoth', ...colonyOverride };
  const spacecraft = ship ?? { id: 20, userId: 1, name: 'Falke', location: null };
  const production = new Map([[5, 12]]);
  const completionEvent = { type: 'BUILDING_FINISHED', fieldIndex: 43 };
  const pendingMessageEvents = [{ type: 'STORAGE_FULL' }, { type: 'BUILDING_DEACTIVATED' }];
  const events = [completionEvent, ...pendingMessageEvents];
  const colonyService = {
    processTick: jest.fn(async () => ({ researchPoints: 3, productionDelta: production, events, pendingMessageEvents })),
  };
  const spacecraftService = { processTick: jest.fn() };
  const research = { processTick: jest.fn() };
  const gateway = { emitToAll: jest.fn(), emitToUser: jest.fn() };
  const colonyEvents = { createTickEvents: jest.fn() };
  const colonyRepo = { find: jest.fn(async () => (colony ? [colony] : [])), findOne: jest.fn(async () => colony) };
  const shipRepo = { find: jest.fn(async () => [spacecraft]), findOne: jest.fn(async () => ship ?? null) };
  const userRepo = { find: jest.fn(async () => [user]), findOne: jest.fn(async () => user) };
  const settings = { getBoolean: jest.fn(async () => false) };
  const service = new TickService(
    colonyRepo as never, {} as never, shipRepo as never, userRepo as never,
    { findOne: jest.fn(async () => null), create: (value: unknown) => value, save: jest.fn(async (value) => value) } as never,
    colonyService as never, colonyEvents as never, spacecraftService as never,
    research as never, gateway as never,
    { get: jest.fn() } as never, { recordSnapshot: jest.fn() } as never, { recordSnapshots: jest.fn() } as never,
    { deleteExpired: jest.fn() } as never, { enforceGlobalCrewLimit: jest.fn(async () => 0) } as never,
    undefined, settings as never,
  );
  return { service, colony, spacecraft, colonyService, spacecraftService, research, gateway, colonyEvents, colonyRepo, shipRepo, production };
}

describe('single ticks (STU ManualColonyTick, DoManualSpacecraftTick)', () => {
  it('runs the same colony step as the main tick, with events and research', async () => {
    const main = fixture();
    await main.service.handleTick(1000);
    const single = fixture();
    await expect(single.service.runColonyTick(10)).resolves.toEqual({ message: 'Kolonie-Tick für Hoth (10) ausgeführt' });

    for (const f of [main, single]) {
      expect(f.colonyService.processTick).toHaveBeenCalledWith(f.colony, expect.any(Number), undefined);
      expect(f.gateway.emitToUser).toHaveBeenCalledWith(1, WsEventType.COLONY_UPDATED, { colonyId: 10 });
      // storage_notification off: the storage warning is filtered in both paths.
      expect(f.colonyEvents.createTickEvents).toHaveBeenCalledWith(10, 1, [{ type: 'BUILDING_DEACTIVATED' }], expect.any(Number));
      expect(f.gateway.emitToUser).toHaveBeenCalledWith(1, WsEventType.COLONY_TICK_REPORT, {
        colonyId: 10, tick: expect.any(Number),
        events: [{ type: 'BUILDING_FINISHED', fieldIndex: 43 }, { type: 'BUILDING_DEACTIVATED' }],
      });
      expect(f.research.processTick).toHaveBeenCalledWith(1, 3, f.production, 'REBEL_ALLIANCE');
    }
    expect(single.colonyRepo.findOne).toHaveBeenCalledWith({
      where: { id: 10 },
      relations: ['fields', 'stats', 'changeable', 'celestialObject'],
    });
    expect(single.spacecraftService.processTick).not.toHaveBeenCalled();
  });

  it('rejects unknown and abandoned colonies', async () => {
    await expect(fixture(null).service.runColonyTick(10)).rejects.toBeInstanceOf(NotFoundException);
    const abandoned = fixture({ userId: null, isAbandoned: true });
    await expect(abandoned.service.runColonyTick(10)).rejects.toBeInstanceOf(BadRequestException);
    expect(abandoned.colonyService.processTick).not.toHaveBeenCalled();
  });

  it('runs the same spacecraft step as the main tick', async () => {
    const ship = { id: 20, userId: 1, name: 'Falke', location: null };
    const main = fixture({}, ship);
    await main.service.handleTick(1000);
    const single = fixture({}, ship);
    await expect(single.service.runSpacecraftTick(20)).resolves.toEqual({ message: 'Schiffstick für Falke (20) ausgeführt' });

    for (const f of [main, single]) {
      expect(f.spacecraftService.processTick).toHaveBeenCalledWith(ship);
      expect(f.gateway.emitToUser).toHaveBeenCalledWith(1, WsEventType.SHIP_MOVED, {
        shipId: 20,
        locationId: null,
        location: null,
      });
    }
    expect(single.shipRepo.findOne).toHaveBeenCalledWith({
      where: { id: 20 },
      relations: ['shipClass', 'location', 'location.galaxyField', 'location.systemField'],
    });
    expect(single.colonyService.processTick).not.toHaveBeenCalled();
  });

  it('rejects unknown spacecraft', async () => {
    await expect(fixture().service.runSpacecraftTick(20)).rejects.toBeInstanceOf(NotFoundException);
  });
});
