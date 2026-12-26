import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DataChangedInterceptor } from './data-changed.interceptor';
import { GameGateway } from './game.gateway';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get('JWT_SECRET'),
      }),
    }),
  ],
  providers: [
    GameGateway,
    { provide: APP_INTERCEPTOR, useClass: DataChangedInterceptor },
  ],
  exports: [GameGateway],
})
export class WebsocketModule {}
