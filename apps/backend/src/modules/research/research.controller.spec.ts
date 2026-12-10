import { GUARDS_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { BadRequestException, ParseEnumPipe } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard';
import { ResearchController } from './research.controller';

describe('ResearchController faction tree', () => {
  it('is restricted to admins', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ResearchController.prototype.getFactionTree),
    ).toContain(AdminGuard);
  });

  it('rejects unknown factions', async () => {
    const args: Record<string, { pipes: unknown[] }> = Reflect.getMetadata(
      ROUTE_ARGS_METADATA,
      ResearchController,
      'getFactionTree',
    );
    const pipe = Object.values(args)[0].pipes[0] as ParseEnumPipe<string>;
    const meta = { type: 'param' } as const;
    await expect(pipe.transform('DROIDS', meta)).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform('REBEL_ALLIANCE', meta)).resolves.toBe('REBEL_ALLIANCE');
  });
});
