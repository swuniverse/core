import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class ColonyTickLockService implements OnModuleInit, OnModuleDestroy {
  private readonly locks: DataSource;

  constructor(@InjectDataSource() source: DataSource) {
    const options = source.options;
    if (options.type !== 'postgres') {
      throw new Error('Colony tick locks require PostgreSQL');
    }
    this.locks = new DataSource({
      ...options,
      entities: [],
      subscribers: [],
      migrations: [],
      synchronize: false,
      migrationsRun: false,
      dropSchema: false,
      poolSize: 4,
      extra: { ...options.extra, max: 4 },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.locks.initialize();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.locks.isInitialized) await this.locks.destroy();
  }

  run<T>(colonyId: number, work: () => Promise<T>): Promise<T> {
    return this.locks.transaction(async (manager) => {
      await manager.query(
        "SELECT pg_advisory_xact_lock(hashtext('swu_colony_tick'), $1)",
        [colonyId],
      );
      return work();
    });
  }
}
