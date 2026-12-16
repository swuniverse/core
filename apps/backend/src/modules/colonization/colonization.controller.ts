import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { ColonizationService } from './colonization.service';
import { ColonyConversionService } from './colony-conversion.service';

@Controller('colonization')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class ColonizationController {
  constructor(
    private readonly colonizationService: ColonizationService,
    private readonly conversionService: ColonyConversionService,
  ) {}

  @Get('colonies/:colonyId/conversion')
  conversion(
    @Request() req: { user: { sub: number } },
    @Param('colonyId', ParseIntPipe) colonyId: number,
    @Query('zoneSlot') zoneSlot?: string,
  ) {
    return this.conversionService.describe(
      req.user.sub,
      colonyId,
      zoneSlot == null ? undefined : Number(zoneSlot),
    );
  }

  @Post('colonies/:colonyId/conversion')
  convert(
    @Request() req: { user: { sub: number } },
    @Param('colonyId', ParseIntPipe) colonyId: number,
    @Body('zoneSlot') zoneSlot: number,
  ) {
    return this.conversionService.convert(req.user.sub, colonyId, Number(zoneSlot));
  }

  @Get('status')
  status(@Request() req: { user: { sub: number } }) {
    return this.colonizationService.getColonizationStatus(req.user.sub);
  }

  @Get('targets/:celestialObjectId')
  checkTarget(
    @Request() req: { user: { sub: number } },
    @Param('celestialObjectId', ParseIntPipe) celestialObjectId: number,
    @Query('shipId') shipId?: string,
  ) {
    const parsedShipId = shipId ? Number(shipId) : undefined;
    return this.colonizationService.explainTarget(
      req.user.sub,
      celestialObjectId,
      Number.isFinite(parsedShipId) ? parsedShipId : undefined,
    );
  }

  @Get('targets/:celestialObjectId/swu-proposals')
  swuProposals(
    @Param('celestialObjectId', ParseIntPipe) celestialObjectId: number,
    @Query('rotation') rotation?: string,
  ) {
    return this.colonizationService.getSwuColonizationProposals(
      celestialObjectId,
      rotation === 'tidal-locked' ? 'tidal-locked' : 'rotating',
    );
  }

  @Get('colonies/:colonyId/ecosystem')
  colonyEcosystem(
    @Request() req: { user: { sub: number } },
    @Param('colonyId', ParseIntPipe) colonyId: number,
  ) {
    return this.colonizationService.getSwuColonyEcosystem(
      colonyId,
      req.user.sub,
    );
  }

  @Post('ships/:shipId/colonize')
  colonize(
    @Request() req: { user: { sub: number } },
    @Param('shipId', ParseIntPipe) shipId: number,
    @Body('celestialObjectId') celestialObjectId: number,
    @Body('initialFieldIndex') initialFieldIndex?: number,
    @Body('zoneSlot') zoneSlot?: 1 | 2 | 3,
  ) {
    return this.colonizationService.colonize(
      req.user.sub,
      shipId,
      celestialObjectId,
      initialFieldIndex,
      zoneSlot,
    );
  }
}
