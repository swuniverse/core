import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../auth/user.entity';
import { setProductionBoostAccounts } from './production-boost.registry';

/** Lädt beim Start die Gründungsdaten aller Accounts für den Start-Produktionsboost. */
@Injectable()
export class ProductionBoostService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ProductionBoostService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.refresh();
  }

  async refresh(): Promise<void> {
    try {
      const users = await this.userRepo.find({ select: ['id', 'createdAt'] });
      setProductionBoostAccounts(users);
    } catch (error) {
      this.logger.warn(`Gründungsdaten für den Produktionsboost nicht geladen: ${String(error)}`);
    }
  }
}
