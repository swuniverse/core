import { GameStatusService } from './game-status.service';

describe('GameStatusService', () => {
  it('returns the standard maintenance message when no message was configured', async () => {
    const repository = {
      findOneBy: jest
        .fn()
        .mockResolvedValue({ id: 1, status: 'MAINTENANCE', message: '' }),
      create: jest.fn(),
      save: jest.fn(),
    };
    const service = new GameStatusService(
      repository as never,
      { findOneBy: jest.fn().mockResolvedValue({ number: 7 }) } as never,
      { findOne: jest.fn().mockResolvedValue({ id: 3 }) } as never,
    );

    await expect(service.getPublicStatus()).resolves.toEqual({
      status: 'MAINTENANCE',
      message: 'Das Spiel befindet sich derzeit in Wartung.',
      round: 7,
      version: 'dev',
      changelogNewsId: 3,
    });
  });

  it('reports the build version from APP_VERSION', async () => {
    const previous = process.env.APP_VERSION;
    process.env.APP_VERSION = 'v1.4.0';
    try {
      const service = new GameStatusService(
        { findOneBy: jest.fn().mockResolvedValue({ id: 1, status: 'ONLINE', message: '' }) } as never,
        { findOneBy: jest.fn().mockResolvedValue(null) } as never,
        { findOne: jest.fn().mockResolvedValue(null) } as never,
      );
      await expect(service.getPublicStatus()).resolves.toMatchObject({
        version: 'v1.4.0',
        changelogNewsId: null,
      });
    } finally {
      if (previous === undefined) delete process.env.APP_VERSION;
      else process.env.APP_VERSION = previous;
    }
  });
});
