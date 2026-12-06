import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessagingModule } from '../messaging/messaging.module';
import { OrderBroadcastModule } from '../order-broadcast/order-broadcast.module';
import { PrestigeModule } from '../prestige/prestige.module';
import { Layer } from '../starmap/entities/layer.entity';
import { WebsocketModule } from '../websocket/websocket.module';
import { HuttenDailyAssignment } from './entities/hutten-daily-assignment.entity';
import { HuttenDailyPoints } from './entities/hutten-daily-points.entity';
import { LotteryTicket } from '../trade/entities/lottery-ticket.entity';
import { HuttenDailyDraw } from './entities/hutten-daily-draw.entity';
import { SpacecraftModule } from '../spacecraft/spacecraft.module';
import { TradeModule } from '../trade/trade.module';
import { HuttenDailyCourierService } from './hutten-daily-courier.service';
import { HuttenDailyDistressService } from './hutten-daily-distress.service';
import { HuttenDailyChaseService } from './hutten-daily-chase.service';
import { HuttenDailySabotageService } from './hutten-daily-sabotage.service';
import { HuttenDailyEscortService } from './hutten-daily-escort.service';
import { CombatModule } from '../combat/combat.module';
import { HuttenDailyHuntService } from './hutten-daily-hunt.service';
import { HuttenDailyRoostDealService } from './hutten-daily-roost-deal.service';
import { HuttenDailySalvageService } from './hutten-daily-salvage.service';
import { HuttenDailySmuggleService } from './hutten-daily-smuggle.service';
import { AlertReactionModule } from '../alert-reaction/alert-reaction.module';
import { HuttenDailyScenarioRouter } from './hutten-daily-scenario.router';
import { NpcFleetModule } from '../npc-fleet/npc-fleet.module';
import { HUTTEN_SCENARIOS } from './hutten-daily.scenarios';
import { HuttenDailyClock } from './hutten-daily.clock';
import { HuttenDailyController } from './hutten-daily.controller';
import { HuttenDailyMaintenanceService } from './hutten-daily-maintenance.service';
import { HuttenDailyService } from './hutten-daily.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      HuttenDailyDraw,
      HuttenDailyAssignment,
      HuttenDailyPoints,
      LotteryTicket,
      Layer,
    ]),
    PrestigeModule,
    OrderBroadcastModule,
    MessagingModule,
    SpacecraftModule,
    TradeModule,
    NpcFleetModule,
    AlertReactionModule,
    CombatModule,
    WebsocketModule,
  ],
  controllers: [HuttenDailyController],
  providers: [
    HuttenDailyClock,
    HuttenDailyRoostDealService,
    HuttenDailySalvageService,
    HuttenDailyCourierService,
    HuttenDailyHuntService,
    HuttenDailyDistressService,
    HuttenDailySmuggleService,
    HuttenDailyEscortService,
    HuttenDailySabotageService,
    HuttenDailyChaseService,
    HuttenDailyScenarioRouter,
    { provide: HUTTEN_SCENARIOS, useExisting: HuttenDailyScenarioRouter },
    HuttenDailyService,
    HuttenDailyMaintenanceService,
  ],
  exports: [HuttenDailyService, HuttenDailyMaintenanceService],
})
export class HuttenDailyModule {}
