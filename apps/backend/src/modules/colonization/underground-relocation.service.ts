import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { GatedBootstrap } from '../deployment/gated-bootstrap.decorator';
import { ColonyConversionService } from './colony-conversion.service';

/** Brings buildings back from the locked underground after a deployment. Idempotent. */
@Injectable()
export class UndergroundRelocationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UndergroundRelocationService.name);

  constructor(private readonly conversion: ColonyConversionService) {}

  @GatedBootstrap()
  async onApplicationBootstrap(): Promise<void> {
    try {
      const { raised, left } = await this.conversion.raiseUndergroundBuildings();
      if (raised || left) this.logger.log(`${raised} buildings raised from the locked underground, ${left} left there`);
    } catch (error) {
      this.logger.error(`Raising underground buildings failed: ${error instanceof Error ? error.message : error}`);
    }
  }
}
