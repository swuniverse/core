import { Injectable, Module, OnModuleInit } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import path from 'node:path';
import { AdminGuard } from '../auth/admin.guard';
import { AdminGameDataController } from './admin-game-data.controller';
import { GameDataChangeLogService } from './game-data-change-log.service';
import { GameDataModule } from './game-data.module';
import { GameDataDomain, GameDataService } from './game-data.service';

process.env.GAME_DATA_PATH = path.resolve(
  process.cwd(),
  process.cwd().endsWith('apps/backend') ? '../../game-data/data' : 'game-data/data',
);

// No area is in the database yet (02c adds the first); a test area stands in for it.
const TEST_DOMAIN = 'test' as GameDataDomain;

function serviceWithTestDomain(load: () => Promise<() => void>) {
  const service = new GameDataService({ manager: {} } as never);
  service['dbLoaders'].set(TEST_DOMAIN, load);
  return service;
}

describe('GameDataService.reload', () => {
  it('swaps the area in only after it was read completely', async () => {
    let active = 'old';
    let readDone = false;
    const service = serviceWithTestDomain(async () => {
      readDone = true;
      return () => {
        expect(readDone).toBe(true);
        active = 'new';
      };
    });

    await expect(service.reload(TEST_DOMAIN)).resolves.toBe(true);
    expect(active).toBe('new');
  });

  it('keeps the previous data and logs when reading fails', async () => {
    const service = serviceWithTestDomain(async () => {
      throw new Error('kaputt');
    });
    const error = jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);

    await expect(service.reload(TEST_DOMAIN)).resolves.toBe(false);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('alter Stand bleibt aktiv'), expect.stringContaining('kaputt'));
  });

  it('fails without a database connection instead of serving empty data', async () => {
    const service = new GameDataService();
    service['dbLoaders'].set(TEST_DOMAIN, async () => () => undefined);
    jest.spyOn(service['logger'], 'error').mockImplementation(() => undefined);

    await expect(service.reload(TEST_DOMAIN)).resolves.toBe(false);
  });
});

describe('GameDataModule start order', () => {
  it('finishes loading game data before other modules run their init hooks', async () => {
    let loaded = false;
    jest.spyOn(GameDataService.prototype as never, 'loadDbDomains').mockImplementation(
      () => new Promise<void>((resolve) => setTimeout(() => ((loaded = true), resolve()), 20)) as never,
    );
    let seenByConsumer: boolean | undefined;
    let classCount = 0;

    @Injectable()
    class Consumer implements OnModuleInit {
      constructor(private readonly gameData: GameDataService) {}
      onModuleInit() {
        seenByConsumer = loaded;
        classCount = this.gameData.getShipClassDefs().length;
      }
    }
    // Listed before GameDataModule, so only the global-first rule can order the hooks.
    @Module({ providers: [Consumer] })
    class ConsumerModule {}

    const moduleRef = await Test.createTestingModule({ imports: [ConsumerModule, GameDataModule] })
      .overrideProvider(GameDataChangeLogService)
      .useValue({})
      .compile();
    await moduleRef.init();

    expect(seenByConsumer).toBe(true);
    expect(classCount).toBeGreaterThan(0);
    await moduleRef.close();
  });
});

describe('AdminGameDataController', () => {
  it('is restricted to admins', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminGameDataController)).toContain(AdminGuard);
  });

  it('passes domain and key filters to the change log', async () => {
    const list = jest.fn(async () => []);
    const controller = new AdminGameDataController({ list } as never);

    await controller.listChanges('rump', '161');

    expect(list).toHaveBeenCalledWith({ domain: 'rump', entityKey: '161' });
  });
});
