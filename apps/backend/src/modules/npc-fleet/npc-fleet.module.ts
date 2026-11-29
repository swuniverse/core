import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TradeModule } from '../trade/trade.module';
import { NpcFleetService } from './npc-fleet.service';

/** TradeModule is imported so the trade posts are seeded before the NPC ships appear. */
@Module({
  imports: [AuthModule, TradeModule],
  providers: [NpcFleetService],
  exports: [NpcFleetService],
})
export class NpcFleetModule {}
