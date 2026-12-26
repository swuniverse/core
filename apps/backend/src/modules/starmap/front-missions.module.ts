import { Module } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MessagingModule } from '../messaging/messaging.module';
import { NpcFleetModule } from '../npc-fleet/npc-fleet.module';
import { PrestigeModule } from '../prestige/prestige.module';
import { PrestigeService } from '../prestige/prestige.service';
import { SpacecraftModule } from '../spacecraft/spacecraft.module';
import { WebsocketModule } from '../websocket/websocket.module';
import { CivilWarControlService } from './civil-war-control.service';
import { FrontMissionActionsService } from './front-mission-actions.service';
import { FrontMissionShipsService } from './front-mission-ships.service';
import { FrontMissionsController } from './front-missions.controller';
import { FrontMissionsService } from './front-missions.service';
import { StarmapModule } from './starmap.module';

/** Own module: the missions act on ships, and SpacecraftModule already depends on StarmapModule. */
@Module({
  imports: [StarmapModule, SpacecraftModule, NpcFleetModule, PrestigeModule, MessagingModule, WebsocketModule],
  controllers: [FrontMissionsController],
  providers: [
    FrontMissionShipsService,
    {
      provide: FrontMissionsService,
      inject: [DataSource, CivilWarControlService, FrontMissionShipsService, PrestigeService],
      useFactory: (
        db: DataSource,
        control: CivilWarControlService,
        ships: FrontMissionShipsService,
        prestige: PrestigeService,
      ) => new FrontMissionsService(db, control, ships, prestige),
    },
    FrontMissionActionsService,
  ],
  exports: [FrontMissionActionsService],
})
export class FrontMissionsModule {}
