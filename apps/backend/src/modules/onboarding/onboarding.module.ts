import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OnboardingSelection } from './entities/onboarding-selection.entity';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { ShipGiftModule } from '../ship-gift/ship-gift.module';
import { User } from '../auth/user.entity';
import { Layer } from '../starmap/entities/layer.entity';
import { StarSystem } from '../starmap/entities/star-system.entity';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { GalaxyField } from '../starmap/entities/galaxy-field.entity';
import { Research } from '../research/entities/research.entity';
import { FactionModule } from '../faction/faction.module';
import { ColonyModule } from '../colony/colony.module';
import { TutorialModule } from '../tutorial/tutorial.module';
import { AwardsModule } from '../awards/awards.module';
import { StarmapModule } from '../starmap/starmap.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OnboardingSelection,
      User,
      Layer,
      StarSystem,
      CelestialObject,
      GalaxyField,
      Research,
    ]),
    FactionModule,
    ColonyModule,
    TutorialModule,
    StarmapModule,
    ShipGiftModule,
    AwardsModule,
  ],
  controllers: [OnboardingController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}
