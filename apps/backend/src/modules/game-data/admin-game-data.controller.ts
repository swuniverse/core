import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { GameDataChangeLogService } from './game-data-change-log.service';
import { ShipEditorService } from './ship-editor.service';

@Controller('admin/game-data')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminGameDataController {
  constructor(
    private readonly changes: GameDataChangeLogService,
    private readonly shipEditor: ShipEditorService,
  ) {}

  @Get('references')
  references() {
    return this.shipEditor.references();
  }

  @Get('changes')
  listChanges(
    @Query('domain') domain?: string,
    @Query('key') entityKey?: string,
  ) {
    return this.changes.list({ domain, entityKey });
  }
}
