import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CombatController } from './combat.controller';
import { CombatService } from './combat.service';
import { CombatEngine } from './combat.engine';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule as SpacecraftModuleEntity } from '../spacecraft/entities/spacecraft-module.entity';
import { WebsocketModule } from '../websocket/websocket.module';
import { SpacecraftModule } from '../spacecraft/spacecraft.module';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyStats } from '../colony/entities/colony-stats.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { ColonyStorage } from '../colony/entities/colony-storage.entity';
import { ColonyOrbitAssignment } from '../colony/entities/colony-orbit-assignment.entity';
import { ColonyStorageService } from '../colony/colony-storage.service';
import { ColonyDefenseService } from '../colony/colony-defense.service';
import { ColonyDamageService } from '../colony/colony-damage.service';
import { StatisticsModule } from '../statistics/statistics.module';
import { EventsModule } from '../events/events.module';
import { BattleResolverService } from './battle-resolver.service';
import { CombatReportFormatter } from './combat-report.formatter';
import { CombatRandom } from './combat-random';
import { BattlePreparationService } from './battle-preparation.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Spacecraft,
      ShipClassDef,
      SpacecraftModuleEntity,
      Colony,
      ColonyStats,
      ColonyField,
      ColonyStorage,
      ColonyOrbitAssignment,
    ]),
    WebsocketModule,
    SpacecraftModule,
    StatisticsModule,
    EventsModule,
  ],
  controllers: [CombatController],
  providers: [
    CombatService,
    BattleResolverService,
    BattlePreparationService,
    CombatEngine,
    CombatRandom,
    ColonyStorageService,
    ColonyDefenseService,
    ColonyDamageService,
    CombatReportFormatter,
  ],
  exports: [CombatService, BattleResolverService],
})
export class CombatModule {}
