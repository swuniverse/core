import { Monitor } from '../multi-account/monitor';
import { MultiController } from '../multi-account/controller';
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { LastActivityInterceptor } from './last-activity.interceptor';
import { LastActivityService } from './last-activity.service';
import { AdminGuard } from './admin.guard';
import { AdminBootstrapService } from './admin-bootstrap.service';
import { User } from './user.entity';
import { AccountToken } from './account-token.entity';
import { AccountTokenService } from './account-token.service';
import { FactionEntity } from '../faction/entities/faction.entity';
import { ColonyModule } from '../colony/colony.module';
import { FactionModule } from '../faction/faction.module';
import { MailModule } from '../mail/mail.module';
import { GameStatusModule } from '../game-status/game-status.module';
import { getJwtSecret } from './jwt-secret';
import { NpcAccountService } from './npc-account.service';
import { SettingsModule } from '../settings/settings.module';
import { ACCOUNT_ACCESS_CHECKS } from './account-access-check';
import { EmailVerificationAccessCheck } from './email-verification-access-check';
import { UserLock } from './user-lock.entity';
import { UserLockService } from './user-lock.service';
import { AccountDeletionModule } from '../account-deletion/account-deletion.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      FactionEntity,
      AccountToken,
      UserLock,
    ]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: getJwtSecret(config),
        signOptions: { expiresIn: '15m' },
      }),
    }),
    ColonyModule,
    FactionModule,
    MailModule,
    GameStatusModule,
    SettingsModule,
    AccountDeletionModule,
  ],
  controllers: [AuthController, MultiController],
  providers: [
    Monitor,
    AuthService,
    AccountTokenService,
    JwtStrategy,
    AdminGuard,
    AdminBootstrapService,
    NpcAccountService,
    LastActivityService,
    UserLockService,
    EmailVerificationAccessCheck,
    {
      provide: ACCOUNT_ACCESS_CHECKS,
      inject: [EmailVerificationAccessCheck],
      useFactory: (emailVerification: EmailVerificationAccessCheck) => [
        emailVerification,
      ],
    },
    { provide: APP_INTERCEPTOR, useClass: LastActivityInterceptor },
  ],
  exports: [
    AuthService,
    AccountTokenService,
    AdminGuard,
    NpcAccountService,
    UserLockService,
  ],
})
export class AuthModule {}
