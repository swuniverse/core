import { ColonySandboxPreviewService } from './colony-sandbox-preview.service';
import { ColonyBuildingPreviewService } from './colony-building-preview.service';
import { ColonySandboxPlanningService } from './colony-sandbox-planning.service';
import { ColonySandboxService } from './colony-sandbox.service';
import { ColonySandboxController } from './colony-sandbox.controller';
import { ColonySandbox } from './entities/colony-sandbox.entity';
import { AnomalyModule } from '../anomaly/anomaly.module';
import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShipbuildingModule } from '../shipbuilding/shipbuilding.module';
import { ColonyController } from './colony.controller';
import { SpacecraftOrbitOrderController } from './spacecraft-orbit-order.controller';
import { ColonyService } from './colony.service';
import { ColonySeedService } from './colony-seed.service';
import { ColonyStatsService } from './colony-stats.service';
import { ColonyEconomyService } from './colony-economy.service';
import { ColonyBalanceModifiersLoader } from './colony-balance-modifiers.loader';
import { ColonyFunctionManagerService } from './colony-function-manager.service';
import { ColonyBuildingEffectsService } from './colony-building-effects.service';
import { ColonyStorageService } from './colony-storage.service';
import { BuildingLifecycleService } from './building-lifecycle.service';
import { BuildingFunctionHooksService } from './building-function-hooks.service';
import { ColonyCrewService } from './colony-crew.service';
import { ColonyDefenseService } from './colony-defense.service';
import { ColonyDamageService } from './colony-damage.service';
import { ColonyBuildingManagementService } from './colony-building-management.service';
import { ColonySocialService } from './colony-social.service';
import { HangarStartService } from './hangar-start.service';
import { ColonyOwnershipService } from './colony-ownership.service';
import { ColonyAbandonmentService } from './colony-abandonment.service';
import { ColonyDeletionHandler } from './colony-deletion.handler';
import { AccountDeletionModule } from '../account-deletion/account-deletion.module';
import { ColonySettingsService } from './colony-settings.service';
import { ColonyTimingService } from './colony-timing.service';
import { ColonyFabricationService } from './colony-fabrication.service';
import { ColonyOrbitService } from './colony-orbit.service';
import { ColonyProjectionService } from './colony-projection.service';
import { ColonyShipyardService } from './colony-shipyard.service';
import { ColonyConstructionService } from './colony-construction.service';
import { BuildingRetirementService } from './building-retirement.service';
import { ColonyTickProcessorService } from './colony-tick-processor.service';
import { ColonyTickLockService } from './colony-tick-lock.service';
import { ColonyEnvironmentScanService } from './colony-environment-scan.service';
import { ColonyCommodityLocationsService } from './colony-commodity-locations.service';
import { ColonyTelescopeService } from './colony-telescope.service';
import { Colony } from './entities/colony.entity';
import { ColonyField } from './entities/colony-field.entity';
import { ColonyStorage } from './entities/colony-storage.entity';
import { ColonyStats } from './entities/colony-stats.entity';
import { ColonyChangeable } from './entities/colony-changeable.entity';
import { ColonyDepositMining } from './entities/colony-deposit-mining.entity';
import { AsteroidResourceDeposit } from './entities/asteroid-resource-deposit.entity';
import { ColonyShipBuildQueue } from './entities/colony-ship-build-queue.entity';
import { ColonyShipBuildplan } from './entities/colony-ship-buildplan.entity';
import { ColonyFabricationQueue } from './entities/colony-fabrication-queue.entity';
import { ColonyCrewTrainingQueue } from './entities/colony-crew-training-queue.entity';
import { ColonyOrbitAssignment } from './entities/colony-orbit-assignment.entity';
import { Crew } from './entities/crew.entity';
import { CrewAssignment } from './entities/crew-assignment.entity';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { PlanetField } from '../starmap/entities/planet-field.entity';
import { StarmapModule } from '../starmap/starmap.module';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { SpacecraftModule as SpacecraftFeatureModule } from '../spacecraft/spacecraft.module';
import { AllianceModule } from '../alliance/alliance.module';
import { SpacecraftModule } from '../spacecraft/entities/spacecraft-module.entity';
import { SpacecraftTorpedoStorage } from '../spacecraft/entities/spacecraft-torpedo-storage.entity';
import { SpacecraftTorpedoService } from '../spacecraft/spacecraft-torpedo.service';
import { ShipManagementService } from '../spacecraft/ship-management.service';
import { CargoItem } from '../spacecraft/entities/cargo-item.entity';
import { SpacecraftStatsService } from '../spacecraft/spacecraft-stats.service';
import { ResearchModule } from '../research/research.module';
import { FactionModule } from '../faction/faction.module';
import { Research } from '../research/entities/research.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { User } from '../auth/user.entity';
import { SystemField } from '../starmap/entities/system-field.entity';
import { SpaceLocation } from '../starmap/entities/space-location.entity';
import { Layer } from '../starmap/entities/layer.entity';

@Module({
  imports: [
    AccountDeletionModule,
    TypeOrmModule.forFeature([
      Colony,
      ColonyField,
      ColonySandbox,
      ColonyStorage,
      ColonyStats,
      ColonyChangeable,
      ColonyDepositMining,
      AsteroidResourceDeposit,
      ColonyShipBuildQueue,
      ColonyShipBuildplan,
      ColonyFabricationQueue,
      ColonyCrewTrainingQueue,
      ColonyOrbitAssignment,
      Crew,
      CrewAssignment,
      CelestialObject,
      PlanetField,
      Spacecraft,
      SpacecraftModule,
      SpacecraftTorpedoStorage,
      CargoItem,
      Research,
      ShipClassDef,
      User,
      SystemField,
      SpaceLocation,
      Layer,
    ]),
    ShipbuildingModule,
    ResearchModule,
    FactionModule,
    StarmapModule,
    AnomalyModule,
    forwardRef(() => SpacecraftFeatureModule),
    forwardRef(() => AllianceModule),
  ],
  controllers: [ColonySandboxController, ColonyController, SpacecraftOrbitOrderController],
  providers: [
    ColonyBalanceModifiersLoader,
    ColonySandboxService,
    ColonySandboxPlanningService,
    ColonySandboxPreviewService,
    ColonyBuildingPreviewService,
    ColonyDeletionHandler,
    ColonyService,
    ColonySeedService,
    ColonyStatsService,
    ColonyEconomyService,
    ColonyFunctionManagerService,
    ColonyBuildingEffectsService,
    ColonyStorageService,
    BuildingLifecycleService,
    BuildingFunctionHooksService,
    ColonyBuildingManagementService,
    ColonyCrewService,
    ColonyDefenseService,
    ColonyDamageService,
    ColonySocialService,
    ColonyOwnershipService,
    ColonyAbandonmentService,
    ColonySettingsService,
    ColonyTimingService,
    HangarStartService,
    ColonyFabricationService,
    ColonyOrbitService,
    ColonyProjectionService,
    ColonyShipyardService,
    ColonyConstructionService,
    BuildingRetirementService,
    ColonyTickProcessorService,
    ColonyTickLockService,
    ColonyEnvironmentScanService,
    ColonyCommodityLocationsService,
    ColonyTelescopeService,
    SpacecraftStatsService,
    SpacecraftTorpedoService,
    ShipManagementService,
  ],
  exports: [
    ColonyBalanceModifiersLoader,
    ColonyService,
    ColonySeedService,
    ColonyStatsService,
    ColonyEconomyService,
    ColonyFunctionManagerService,
    ColonyBuildingEffectsService,
    ColonyStorageService,
    BuildingLifecycleService,
    BuildingFunctionHooksService,
    ColonyBuildingManagementService,
    ColonyCrewService,
    ColonyDefenseService,
    ColonyDamageService,
    ColonySocialService,
    ColonyOwnershipService,
    ColonyAbandonmentService,
    ColonySettingsService,
    ColonyTimingService,
    ColonyFabricationService,
    ColonyOrbitService,
    ColonyProjectionService,
    ColonyShipyardService,
    ColonyConstructionService,
    ColonyTickProcessorService,
    SpacecraftStatsService,
    SpacecraftTorpedoService,
  ],
})
export class ColonyModule {}
