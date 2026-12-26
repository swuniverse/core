import { FrontMissionsController } from './front-missions.controller';
import type { FrontMissionsService } from './front-missions.service';
import type { MessagingService } from '../messaging/messaging.service';

describe('Front access', () => {
  const request = { user: { sub: 41 } };
  const access = jest.fn();
  const sendSystem = jest.fn();
  const controller = new FrontMissionsController(
    { access } as unknown as FrontMissionsService,
    { sendSystem } as unknown as MessagingService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    sendSystem.mockResolvedValue({});
  });
  it('unlocks even when the message fails', async () => {
    access.mockResolvedValue({ unlocked: true, notify: 'front-unlocked:41' });
    sendSystem.mockRejectedValue(new Error('down'));
    expect(await controller.access(request)).toEqual({ unlocked: true });
  });
  it.each([true, false])(
    'keeps existing access %s without another notification',
    async (unlocked) => {
      access.mockResolvedValue({ unlocked, notify: null });
      expect(await controller.access(request)).toEqual({ unlocked });
      expect(sendSystem).not.toHaveBeenCalled();
    },
  );
  it('uses the same delivery key for simultaneous first visits', async () => {
    access.mockResolvedValue({ unlocked: true, notify: 'front-unlocked:41' });
    await Promise.all([controller.access(request), controller.access(request)]);
    expect(access).toHaveBeenCalledWith(41);
    expect(sendSystem).toHaveBeenCalledTimes(2);
    for (const args of sendSystem.mock.calls)
      expect(args).toEqual([
        41,
        expect.stringContaining('Lagezentrum'),
        'front-unlocked:41',
      ]);
  });
});
