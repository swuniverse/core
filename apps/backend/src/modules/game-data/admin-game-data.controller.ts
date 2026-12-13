import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { GameDataChangeLogService } from './game-data-change-log.service';

@Controller('admin/game-data')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminGameDataController {
  constructor(private readonly changes: GameDataChangeLogService) {}

  @Get('changes')
  listChanges(@Query('domain') domain?: string, @Query('key') entityKey?: string) {
    return this.changes.list({ domain, entityKey });
  }
}
