import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { discoverTradePostsAt } from '../trade/trade-post-discovery';
import type { Spacecraft } from './entities/spacecraft.entity';
import type { FlightConsequence } from './flight-consequence-pipeline';

/** A ship entering a trade post's field puts the post on its owner's starmap for good. */
@Injectable()
export class TradePostDiscoveryConsequence implements FlightConsequence {
  constructor(private readonly dataSource: DataSource) {}

  async onEnterField(ship: Spacecraft): Promise<void> {
    if (ship.locationId != null) {
      await discoverTradePostsAt(this.dataSource.manager, ship.userId, [ship.locationId]);
    }
  }

  onTick(): void {
    // Discovery happens on entering a field only.
  }
}
