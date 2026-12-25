jest.mock('../auth/user.entity', () => ({ User: class User {} }));
jest.mock('./entities/prestige-history-entry.entity', () => ({
  PrestigeHistoryEntry: class PrestigeHistoryEntry {},
}));

import { PrestigeService } from './prestige.service';

describe('PrestigeService', () => {
  it('does not award prestige to an NPC', async () => {
    const manager = {
      getRepository: jest.fn().mockReturnValue({
        findOneBy: jest.fn().mockResolvedValue({ id: 7, isNpc: true }),
        create: jest.fn(),
        save: jest.fn(),
      }),
      increment: jest.fn(),
    };
    const service = new PrestigeService({ manager } as never);

    await service.change(7, 5, 'Entdeckung', manager as never);

    expect(manager.increment).not.toHaveBeenCalled();
  });

  it('records the change and updates the total with the same manager', async () => {
    const entry = { userId: 7, amount: 5, description: 'Entdeckung' };
    const repository = {
      create: jest.fn().mockReturnValue(entry),
      save: jest.fn().mockResolvedValue(entry),
      findOneBy: jest.fn().mockResolvedValue({ id: 7, isNpc: false }),
    };
    const manager = {
      getRepository: jest.fn().mockReturnValue(repository),
      increment: jest.fn().mockResolvedValue(undefined),
    };
    const service = new PrestigeService({ manager } as never);

    await service.change(7, 5, 'Entdeckung', manager as never);

    expect(repository.save).toHaveBeenCalledWith(entry);
    expect(manager.increment).toHaveBeenCalledWith(
      expect.anything(),
      { id: 7 },
      'prestige',
      5,
    );
  });
});

describe('PrestigeService rank promotion', () => {
  function setup(lifetimeAfter: number, faction: string | null = 'GALACTIC_EMPIRE') {
    const repository = {
      create: jest.fn().mockReturnValue({}),
      save: jest.fn().mockResolvedValue({}),
      findOneBy: jest.fn().mockResolvedValue({ id: 7, isNpc: false, faction }),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ total: String(lifetimeAfter) }),
      }),
    };
    const savepoint = { getRepository: jest.fn().mockReturnValue(repository) };
    const manager = {
      getRepository: jest.fn().mockReturnValue(repository),
      increment: jest.fn().mockResolvedValue(undefined),
      transaction: jest.fn((work: (nested: unknown) => Promise<void>) => work(savepoint)),
    };
    const service = new PrestigeService({ manager } as never);
    const listener = jest.fn().mockResolvedValue(undefined);
    service.registerPromotionListener(listener);
    return { service, manager, savepoint, listener };
  }

  it('notifies when the gain crosses a rank threshold', async () => {
    const { service, manager, savepoint, listener } = setup(910);
    await service.change(7, 20, 'Entdeckung', manager as never);
    expect(listener).toHaveBeenCalledWith({
      userId: 7,
      rank: expect.objectContaining({ level: 2, name: 'Jr. Lieutenant' }),
      manager: savepoint,
    });
  });

  it('stays silent inside the same rank, for losses and without faction', async () => {
    const same = setup(500);
    await same.service.change(7, 20, 'x', same.manager as never);
    const loss = setup(2000);
    await loss.service.change(7, -50, 'x', loss.manager as never);
    const none = setup(2000, null);
    await none.service.change(7, 50, 'x', none.manager as never);
    expect(same.listener).not.toHaveBeenCalled();
    expect(loss.listener).not.toHaveBeenCalled();
    expect(none.listener).not.toHaveBeenCalled();
  });

  it('keeps the booking when a listener fails', async () => {
    const { service, manager, listener } = setup(910);
    listener.mockRejectedValue(new Error('boom'));
    await expect(service.change(7, 20, 'x', manager as never)).resolves.toBeUndefined();
    expect(manager.increment).toHaveBeenCalled();
  });
});
