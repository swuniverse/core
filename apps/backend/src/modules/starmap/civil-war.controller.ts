import {
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { LayerAccessGuard } from './layer-access.guard';
import { CivilWarQueryService } from './civil-war-query.service';

@Controller('starmap/layers/:layerId/front')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'), LayerAccessGuard)
export class CivilWarController {
  constructor(private readonly fronts: CivilWarQueryService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Req() req: { user: { sub: number } },
    @Param('layerId', ParseIntPipe) layerId: number,
  ) {
    return this.fronts.visible(req.user.sub, layerId);
  }

  @Get(':systemId')
  @Header('Cache-Control', 'private, no-store')
  detail(
    @Req() req: { user: { sub: number } },
    @Param('layerId', ParseIntPipe) layerId: number,
    @Param('systemId', ParseIntPipe) systemId: number,
  ) {
    return this.fronts.detail(req.user.sub, layerId, systemId);
  }
}
