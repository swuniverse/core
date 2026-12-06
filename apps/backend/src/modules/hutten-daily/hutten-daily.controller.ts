import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminGuard } from '../auth/admin.guard';
import { HuttenDailyChaseService } from './hutten-daily-chase.service';
import { HuttenDailyClock, huttenTestToolsEnabled } from './hutten-daily.clock';
import { HuttenDailyService } from './hutten-daily.service';

/** Testwerkzeuge sind in Produktion gesperrt (die Konsole im Admin-Center blendet sich dort aus). */
function assertTestTools(): void {
  if (!huttenTestToolsEnabled()) throw new ForbiddenException('Testwerkzeuge sind in Produktion gesperrt');
}

class AdminClockDto {
  /** `JJJJ-MM-TT`; `null` oder weglassen = echte Zeit. */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  date?: string | null;
}

class AdminDrawDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  missionKey?: string;
}

@Controller('hutten-daily')
@UseGuards(AuthGuard('jwt'))
export class HuttenDailyController {
  constructor(
    private readonly service: HuttenDailyService,
    private readonly clock: HuttenDailyClock,
    private readonly chase: HuttenDailyChaseService,
  ) {}

  @Get('current')
  current(@Request() req: { user: { sub: number } }) {
    return this.service.current(req.user.sub);
  }

  @Post('accept')
  accept(@Request() req: { user: { sub: number } }) {
    return this.service.accept(req.user.sub);
  }

  @Post('decline')
  decline(@Request() req: { user: { sub: number } }) {
    return this.service.decline(req.user.sub);
  }

  /** Zum Testen: heutige Ziehung sofort (neu) auslösen, optional mit festem Auftrag. */
  @UseGuards(AdminGuard)
  @Post('admin/draw')
  async adminDraw(@Body() body: AdminDrawDto) {
    assertTestTools();
    const draw = await this.service.draw(this.clock.now(), {
      force: true,
      missionKey: body.missionKey,
    });
    return { missionKey: draw?.missionKey ?? null };
  }

  /** Test-Uhr des Hutten-Auftrags (nur lokal). */
  @UseGuards(AdminGuard)
  @Get('admin/clock')
  adminClock() {
    // Liefert auch in Produktion (`enabled: false`), damit das Admin-Center die Konsole ausblendet.
    return this.clock.state();
  }

  /** Datum für den Hutten-Auftrag setzen (Test), `date: null` = echte Zeit. */
  @UseGuards(AdminGuard)
  @Post('admin/clock')
  setAdminClock(@Body() body: AdminClockDto) {
    assertTestTools();
    this.clock.setDate(body.date ?? null);
    return this.clock.state();
  }

  /** Tick-Lauf (Abwickeln + Ziehen) zur aktuellen, ggf. simulierten Zeit. */
  @UseGuards(AdminGuard)
  @Post('admin/run-daily')
  async runDaily() {
    assertTestTools();
    const result = await this.service.runDaily();
    return { result, ...this.clock.state() };
  }

  /** Verfolgungslauf (läuft sonst jede Minute) sofort auslösen, zum Testen. */
  @UseGuards(AdminGuard)
  @Post('admin/chase-tick')
  async chaseTick() {
    assertTestTools();
    return { moved: await this.chase.run() };
  }
}
