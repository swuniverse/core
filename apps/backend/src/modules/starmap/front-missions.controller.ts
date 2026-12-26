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
  Logger,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { FrontMissionKind } from '@swuniverse/shared';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { MessagingService } from '../messaging/messaging.service';
import { FrontMissionsService } from './front-missions.service';
type Request = { user: { sub: number } };
@Controller('front-missions')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class FrontMissionsController {
  private readonly logger = new Logger(FrontMissionsController.name);

  constructor(
    private readonly missions: FrontMissionsService,
    private readonly messages: MessagingService,
  ) {}

  @Post('access')
  @Header('Cache-Control', 'private, no-store')
  async access(@Req() r: Request) {
    const user = r.user.sub;
    const { unlocked, notify } = await this.missions.access(user);
    // The message is a courtesy: without it the player still gets in, and the next visit sends it.
    if (notify)
      await this.messages.sendSystem(
        user,
        'Du kennst jetzt ein Frontsystem im Galaktischen Bürgerkrieg. Im Lagezentrum siehst du die militärische Lage. Unter „Einsätze“ findest du deine Aufträge und einen kurzen Rundgang.',
        notify,
      ).catch((error) => this.logger.error('Front unlock message failed', error));
    return { unlocked };
  }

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
  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  history(@Req() r: Request) {
    return this.missions.history(r.user.sub);
  }
  @Post(':id/cancel')
  cancel(@Req() r: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.missions.cancel(r.user.sub, id);
  }
}
