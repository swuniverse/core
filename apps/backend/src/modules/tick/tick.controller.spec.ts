import { BadRequestException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AdminGuard } from '../auth/admin.guard';
import { TickController } from './tick.controller';

describe('TickController', () => {
  it('offers an explicit read-only idle user preview', async () => {
    const preview = jest.fn(async () => 'Trockenlauf: 1 Warnungen, 2 Löschungen');
    const controller = new TickController({} as never, {} as never, { preview } as never);
    await expect(controller.previewIdleUsers()).resolves.toEqual({ summary: 'Trockenlauf: 1 Warnungen, 2 Löschungen' });
    expect(preview).toHaveBeenCalledWith(expect.any(Date));
  });
  it('is restricted to admins and runs single colony and spacecraft ticks', async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, TickController)).toContain(AdminGuard);
    const tickService = {
      runColonyTick: jest.fn(async () => ({ message: 'Kolonie' })),
      runSpacecraftTick: jest.fn(async () => ({ message: 'Schiff' })),
    };
    const controller = new TickController(tickService as never, {} as never, {} as never);
    await expect(controller.runColonyTick(10)).resolves.toEqual({ message: 'Kolonie' });
    await expect(controller.runSpacecraftTick(20)).resolves.toEqual({ message: 'Schiff' });
    expect(tickService.runColonyTick).toHaveBeenCalledWith(10);
    expect(tickService.runSpacecraftTick).toHaveBeenCalledWith(20);
  });
  it('no longer knows the removed warp arrival run (sc-WP-NAV-3b)', () => {
    const run = jest.fn();
    const controller = new TickController({} as never, { run } as never, {} as never);

    expect(() => controller.run('WARP_ARRIVAL')).toThrow(BadRequestException);
    controller.run('MAIN');
    expect(run).toHaveBeenCalledWith('MAIN');
    expect(run).toHaveBeenCalledTimes(1);
  });
});
