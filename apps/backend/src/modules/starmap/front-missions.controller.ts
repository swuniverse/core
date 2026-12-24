import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  UseGuards,
  ParseIntPipe,
  ParseUUIDPipe,
  Header,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { FrontMissionKind } from '@swuniverse/shared';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { FrontMissionsService } from './front-missions.service';
type Request = { user: { sub: number } };
@Controller('front-missions')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class FrontMissionsController {
  constructor(private readonly missions: FrontMissionsService) {}
  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  overview(@Req() r: Request) {
    return this.missions.overview(r.user.sub);
  }

  @Get('reports')
  @Header('Cache-Control', 'private, no-store')
  reports() {
    return this.missions.reports();
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  board(@Req() r: Request) {
    return this.missions.board(r.user.sub);
  }
  @Post('accept/:system/:kind')
  accept(
    @Req() r: Request,
    @Param('system', ParseIntPipe) system: number,
    @Param('kind') kind: FrontMissionKind,
  ) {
    return this.missions.accept(r.user.sub, system, kind);
  }
  @Post(':id/cancel')
  cancel(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.missions.settle(r.user.sub, id, null);
  }
  @Post(':id/complete/:ship')
  complete(
    @Req() r: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ship', ParseIntPipe) ship: number,
  ) {
    return this.missions.settle(r.user.sub, id, ship);
  }
}
