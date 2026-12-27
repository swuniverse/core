import { CatalogEditorController } from './catalog-editor.controller';
import { CatalogEditorService } from './catalog-editor.service';
import { AdminCatalogTranslationController, CatalogTranslationController } from './catalog-translation.controller';
import { CatalogTranslationService } from './catalog-translation.service';
import { FabricationEditorController } from './fabrication-editor.controller';
import { FabricationEditorService } from './fabrication-editor.service';
import { ShipEditorController } from './ship-editor.controller';
import { ShipEditorService } from './ship-editor.service';
import { Global, Module } from '@nestjs/common';
import { AdminGameDataController } from './admin-game-data.controller';
import { GameDataChangeLogService } from './game-data-change-log.service';
import { GameDataService } from './game-data.service';

// Global: Nest runs global modules' init hooks first, so game data is loaded before any other module reads it.
@Global()
@Module({
  controllers: [
    CatalogEditorController,
    CatalogTranslationController,
    AdminCatalogTranslationController,
    FabricationEditorController,
    AdminGameDataController,
    ShipEditorController,
  ],
  providers: [
    CatalogEditorService,
    CatalogTranslationService,
    FabricationEditorService,
    ShipEditorService,
    GameDataService,
    GameDataChangeLogService,
  ],
  exports: [GameDataService, GameDataChangeLogService],
})
export class GameDataModule {}
