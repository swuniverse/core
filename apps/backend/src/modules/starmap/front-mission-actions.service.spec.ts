import { ConflictException } from '@nestjs/common';
import { FrontMissionActionsService } from './front-mission-actions.service';

describe('FrontMissionActionsService', () => {
  const missions = { scanned: jest.fn(), deliver: jest.fn(), removeShip: jest.fn(), sightings: jest.fn(), removeLeftovers: jest.fn() };
  const gateway = { emitToUser: jest.fn() };
  let sectorScan: (info: object) => Promise<void>;
  let targetScan: (info: object) => Promise<void>;
  let targetSource: (userId: number, systemId: number) => Promise<unknown[]>;
  let delivery: (manager: object, info: object) => Promise<(() => Promise<void>) | null>;
  const service = new FrontMissionActionsService(
    missions as never,
    { registerSectorScanListener: (l: typeof sectorScan) => (sectorScan = l) } as never,
    {
      registerTargetScanListener: (l: typeof targetScan) => (targetScan = l),
      registerMissionTargetSource: (l: typeof targetSource) => (targetSource = l),
    } as never,
    { registerPrivateDeliveryListener: (l: typeof delivery) => (delivery = l) } as never,
    gateway as never,
  );
  beforeEach(() => {
    jest.resetAllMocks();
    service.onModuleInit();
  });

  it('reports a mission fulfilled by a sector or ship scan to its player', async () => {
    missions.scanned.mockResolvedValueOnce({ id: 'a' }).mockResolvedValueOnce(null);
    await sectorScan({ userId: 1, locationId: 9 });
    await targetScan({ userId: 1, targetShipId: 5 });
    expect(missions.scanned.mock.calls).toEqual([
      [1, { locationId: 9 }],
      [1, { shipId: 5 }],
    ]);
    expect(gateway.emitToUser.mock.calls).toEqual([
      [1, 'FRONT_MISSION_UPDATED', { result: { id: 'a' }, error: null }],
    ]);
  });

  it('never lets a refused mission fail the scan, but says why it did not count', async () => {
    missions.scanned.mockRejectedValueOnce(new ConflictException('Limit'));
    await sectorScan({ userId: 1, locationId: 9 });
    expect(gateway.emitToUser).toHaveBeenCalledWith(1, 'FRONT_MISSION_UPDATED', { result: null, error: 'Limit' });
  });

  it('hands the targets to the sensors, which keep working when that fails', async () => {
    missions.sightings.mockResolvedValueOnce([{ id: 'a' }]).mockRejectedValueOnce(new Error('db'));
    expect(await targetSource(1, 226)).toEqual([{ id: 'a' }]);
    expect(missions.sightings).toHaveBeenCalledWith(1, 226);
    jest.spyOn(service['logger'], 'error').mockImplementation();
    expect(await targetSource(1, 226)).toEqual([]);
  });

  it('reports a delivery only after the transfer is committed', async () => {
    const info = { userId: 1, targetShipId: 5, commodityId: 7, amount: 3 };
    missions.deliver.mockResolvedValueOnce(null);
    expect(await delivery({}, info)).toBeNull();

    missions.deliver.mockResolvedValueOnce({ result: { id: 'a' } });
    const afterCommit = await delivery({}, info);
    expect(gateway.emitToUser).not.toHaveBeenCalled();
    await afterCommit?.();
    expect(gateway.emitToUser).toHaveBeenCalledTimes(1);
    expect(missions.removeShip).toHaveBeenCalledWith(5, 1);

    missions.deliver.mockRejectedValueOnce(new ConflictException('nur Doonium'));
    await expect(delivery({}, info)).rejects.toThrow('nur Doonium');
  });
});
