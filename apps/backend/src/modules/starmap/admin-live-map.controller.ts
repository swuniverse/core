import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { AdminLiveMapDto, AdminWeatherLayerDto } from '@swuniverse/shared';
import { AdminGuard } from '../auth/admin.guard';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import {
  AdminLiveMapService,
  LIVE_MAP_MAX_SIGNATURE_AGE_S,
  LIVE_MAP_MAX_SIGNATURE_LIMIT,
  LIVE_MAP_MIN_SIGNATURE_AGE_S,
} from './admin-live-map.service';

export class AdminLiveMapQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(LIVE_MAP_MIN_SIGNATURE_AGE_S)
  @Max(LIVE_MAP_MAX_SIGNATURE_AGE_S)
  maxSignatureAge?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIVE_MAP_MAX_SIGNATURE_LIMIT)
  signatureLimit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  shipId?: number;
}

/** STU admin live map: shows cloaked and RPG-hidden spacecraft, so admins only. */
@Controller('starmap/admin')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminLiveMapController {
  constructor(private readonly liveMap: AdminLiveMapService) {}

  @Get('layers/:layerId/live-map')
  getLiveMap(
    @Param('layerId', ParseIntPipe) layerId: number,
    @Query() query: AdminLiveMapQuery,
  ): Promise<AdminLiveMapDto> {
    return this.liveMap.getLiveMap(layerId, query);
  }

  @Get('weather')
  getWeather(): Promise<AdminWeatherLayerDto[]> {
    return this.liveMap.getWeather();
  }
}
