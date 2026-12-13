import { Global, Module } from '@nestjs/common';
import { AdminGameDataController } from './admin-game-data.controller';
import { GameDataChangeLogService } from './game-data-change-log.service';
import { GameDataService } from './game-data.service';

// Global: Nest runs global modules' init hooks first, so game data is loaded before any other module reads it.
@Global()
@Module({
  controllers: [AdminGameDataController],
  providers: [GameDataService, GameDataChangeLogService],
  exports: [GameDataService, GameDataChangeLogService],
})
export class GameDataModule {}
