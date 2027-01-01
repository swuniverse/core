import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ColonizationController } from './colonization.controller';
import { ColonizationService } from './colonization.service';
import { ColonyConversionService } from './colony-conversion.service';
import { UndergroundRelocationService } from './underground-relocation.service';
import { User } from '../auth/user.entity';
import { Colony } from '../colony/entities/colony.entity';
import { ColonyField } from '../colony/entities/colony-field.entity';
import { ColonyChangeable } from '../colony/entities/colony-changeable.entity';
import { AsteroidResourceDeposit } from '../colony/entities/asteroid-resource-deposit.entity';
import { ColonyModule } from '../colony/colony.module';
import { CelestialObject } from '../starmap/entities/celestial-object.entity';
import { Spacecraft } from '../spacecraft/entities/spacecraft.entity';
import { ShipClassDef } from '../spacecraft/entities/ship-class-def.entity';
import { CrewAssignment } from '../colony/entities/crew-assignment.entity';
import { StarmapModule } from '../starmap/starmap.module';
import { ResearchModule } from '../research/research.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Colony,
      ColonyField,
      ColonyChangeable,
      AsteroidResourceDeposit,
      CelestialObject,
      Spacecraft,
      ShipClassDef,
      CrewAssignment,
    ]),
    ResearchModule,
    StarmapModule,
    forwardRef(() => ColonyModule),
  ],
  controllers: [ColonizationController],
  providers: [ColonizationService, ColonyConversionService, UndergroundRelocationService],
  exports: [ColonizationService],
})
export class ColonizationModule {}
