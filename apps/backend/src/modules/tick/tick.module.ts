import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TickService } from './tick.service';
import { GameRoundService } from './game-round.service';
import { TickController } from './tick.controller';
import { AdminScriptsController } from './admin-scripts.controller';
import { AdminScriptsService } from './admin-scripts.service';
import { TickStatusController } from './tick-status.controller';
import { ColonyModule } from '../colony/colony.module';
import { SpacecraftModule } from '../spacecraft/spacecraft.module';
import { ResearchModule } from '../research/research.module';
import { WebsocketModule } from '../websocket/websocket.module';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { User } from '../auth/user.entity';
import { AuthModule } from '../auth/auth.module';
import { GameTickState } from './entities/game-tick-state.entity';
import { DashboardModule } from '../dashboard/dashboard.module';
import { StatisticsModule } from '../statistics/statistics.module';
import {
  MAINTENANCE_HANDLERS,
  MaintenanceService,
} from './maintenance.service';
import { MessagingModule } from '../messaging/messaging.module';
import { SettingsModule } from '../settings/settings.module';
import { TickAdminService } from './tick-admin.service';
import { GameStatusModule } from '../game-status/game-status.module';
import { DatabaseModule } from '../database/database.module';
import { PrestigeModule } from '../prestige/prestige.module';
import { TopFlightsRewardService } from './top-flights-reward.service';
import { SpacecraftWreck } from '../spacecraft/entities/spacecraft-wreck.entity';
import {
  WRECK_DECAY_RANDOM_TOKEN,
  WreckDecayService,
} from './wreck-decay.service';
import { ProfileVisitorModule } from '../profile-visitor/profile-visitor.module';
import { ProfileVisitorService } from '../profile-visitor/profile-visitor.service';
import { StarmapModule } from '../starmap/starmap.module';
import { LayerMapCycleService } from '../starmap/layer-map-cycle.service';
import { AnomalyModule } from '../anomaly/anomaly.module';
import { TradeModule } from '../trade/trade.module';
import { TradeLicenseMaintenanceService } from '../trade/trade-license-maintenance.service';
import { PrisonerOfferService } from '../trade/prisoner-offer.service';
import { TradeOfferMaintenanceService } from '../trade/trade-offer-maintenance.service';
import { TradeLotteryService } from '../trade/trade-lottery.service';
import { AccountDeletionModule } from '../account-deletion/account-deletion.module';
import { IdleUserMaintenanceService } from '../account-deletion/idle-user-maintenance.service';
import { MailModule } from '../mail/mail.module';
import { TickFailureMailService } from './tick-failure-mail.service';
import { ShipyardCompletionService } from './shipyard-completion.service';
import { RepairCompletionService } from './repair-completion.service';
import { ForcePointsService } from './force-points.service';
import { StationShipRepair } from '../spacecraft/entities/station-ship-repair.entity';
import { SpacecraftRepairTask } from '../spacecraft/entities/spacecraft-repair-task.entity';
import { LocationMiningRegenerationService } from '../spacecraft/location-mining-regeneration.service';
import { RpgModule } from '../rpg/rpg.module';
import { EmptyPlotMaintenanceService } from '../rpg/empty-plot-maintenance.service';
import { CrewExperienceMaintenanceService } from './crew-experience-maintenance.service';
import { AwardsModule } from '../awards/awards.module';
import { MissingAwardsMaintenanceService } from './missing-awards-maintenance.service';
import { ColonyCorrectorMaintenanceService } from './colony-corrector-maintenance.service';
import { SpacecraftCorrectorMaintenanceService } from './spacecraft-corrector-maintenance.service';
import { CorruptFleetMaintenanceService } from './corrupt-fleet-maintenance.service';
import { NoobzoneInformationMaintenanceService } from './noobzone-information-maintenance.service';
import { NpcFleetModule } from '../npc-fleet/npc-fleet.module';
import { NpcFleetService } from '../npc-fleet/npc-fleet.service';
import { DroidMarketService } from '../trade/droid-market.service';
import { FrontMissionsModule } from '../starmap/front-missions.module';
import { FrontMissionActionsService } from '../starmap/front-mission-actions.service';
import { HuttenDailyModule } from '../hutten-daily/hutten-daily.module';
import { HuttenDailyMaintenanceService } from '../hutten-daily/hutten-daily-maintenance.service';
import { ColonyShipBuildQueue } from '../colony/entities/colony-ship-build-queue.entity';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    AwardsModule,
    TypeOrmModule.forFeature([
      Colony,
      ColonyField,
      Spacecraft,
      SpacecraftWreck,
      User,
      GameTickState,
      ColonyShipBuildQueue,
      StationShipRepair,
      SpacecraftRepairTask,
    ]),
    ColonyModule,
    NpcFleetModule,
    SpacecraftModule,
    ResearchModule,
    WebsocketModule,
    DashboardModule,
    StatisticsModule,
    MessagingModule,
    SettingsModule,
    AuthModule,
    GameStatusModule,
    DatabaseModule,
    PrestigeModule,
    ProfileVisitorModule,
    StarmapModule,
    AnomalyModule,
    TradeModule,
    AccountDeletionModule,
    MailModule,
    RpgModule,
    HuttenDailyModule,
    FrontMissionsModule,
  ],
  controllers: [TickController, TickStatusController, AdminScriptsController],
  providers: [
    AdminScriptsService,
    TickService,
    GameRoundService,
    { provide: 'TickService', useExisting: TickService },
    TickAdminService,
    TickFailureMailService,
    ShipyardCompletionService,
    RepairCompletionService,
    ForcePointsService,
    MaintenanceService,
    TopFlightsRewardService,
    WreckDecayService,
    IdleUserMaintenanceService,
    CrewExperienceMaintenanceService,
    MissingAwardsMaintenanceService,
    ColonyCorrectorMaintenanceService,
    SpacecraftCorrectorMaintenanceService,
    CorruptFleetMaintenanceService,
    NoobzoneInformationMaintenanceService,
    {
      provide: WRECK_DECAY_RANDOM_TOKEN,
      useValue: () => Math.floor(Math.random() * 11) + 5,
    },
    {
      provide: MAINTENANCE_HANDLERS,
      useFactory: (
        topFlightsReward: TopFlightsRewardService,
        profileVisitors: ProfileVisitorService,
        layerMapCycle: LayerMapCycleService,
        tradeLicenses: TradeLicenseMaintenanceService,
        tradeOffers: TradeOfferMaintenanceService,
        prisonerOffers: PrisonerOfferService,
        tradeLottery: TradeLotteryService,
        idleUsers: IdleUserMaintenanceService,
        locationMining: LocationMiningRegenerationService,
        crewExperience: CrewExperienceMaintenanceService,
        emptyPlots: EmptyPlotMaintenanceService,
        missingAwards: MissingAwardsMaintenanceService,
        npcFleet: NpcFleetService,
        colonyCorrector: ColonyCorrectorMaintenanceService,
        spacecraftCorrector: SpacecraftCorrectorMaintenanceService,
        corruptFleets: CorruptFleetMaintenanceService,
        userInformation: NoobzoneInformationMaintenanceService,
        huttenDaily: HuttenDailyMaintenanceService,
        droidMarket: DroidMarketService,
        frontMissions: FrontMissionActionsService,
      ) => [topFlightsReward, profileVisitors, layerMapCycle, tradeLicenses, tradeOffers, prisonerOffers, tradeLottery, idleUsers, locationMining, crewExperience, emptyPlots, missingAwards, npcFleet, colonyCorrector, spacecraftCorrector, corruptFleets, userInformation, huttenDaily, droidMarket, frontMissions],
      inject: [
        TopFlightsRewardService,
        ProfileVisitorService,
        LayerMapCycleService,
        TradeLicenseMaintenanceService,
        TradeOfferMaintenanceService,
        PrisonerOfferService,
        TradeLotteryService,
        IdleUserMaintenanceService,
        LocationMiningRegenerationService,
        CrewExperienceMaintenanceService,
        EmptyPlotMaintenanceService,
        MissingAwardsMaintenanceService,
        NpcFleetService,
        ColonyCorrectorMaintenanceService,
        SpacecraftCorrectorMaintenanceService,
        CorruptFleetMaintenanceService,
        NoobzoneInformationMaintenanceService,
        HuttenDailyMaintenanceService,
        DroidMarketService,
        FrontMissionActionsService,
      ],
    },
  ],
})
export class TickModule {}
