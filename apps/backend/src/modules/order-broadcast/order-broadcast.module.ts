import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../auth/user.entity';
import { MessagingModule } from '../messaging/messaging.module';
import { WebsocketModule } from '../websocket/websocket.module';
import { OrderBroadcast } from './entities/order-broadcast.entity';
import { OrderBroadcastAck } from './entities/order-broadcast-ack.entity';
import { OrderBroadcastController } from './order-broadcast.controller';
import { OrderBroadcastService } from './order-broadcast.service';
import { RankPromotionOrderService } from './rank-promotion-order.service';
import { PrestigeModule } from '../prestige/prestige.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrderBroadcast, OrderBroadcastAck, User]),
    WebsocketModule,
    MessagingModule,
    PrestigeModule,
  ],
  controllers: [OrderBroadcastController],
  providers: [OrderBroadcastService, RankPromotionOrderService],
  exports: [OrderBroadcastService],
})
export class OrderBroadcastModule {}
