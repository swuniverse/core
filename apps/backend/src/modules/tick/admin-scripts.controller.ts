import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type {
  AdminBbCodeFindingDto,
  AdminCrewUsageFindingDto,
  AdminScriptPreviewDto,
  AdminScriptResultDto,
} from '@swuniverse/shared';
import { AdminGuard } from '../auth/admin.guard';
import { AdminChargeRequest, AdminCreateCrewRequest, AdminCreditCommodityRequest } from './admin-scripts.dto';
import { AdminScriptsService } from './admin-scripts.service';

@Controller('admin/scripts')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminScriptsController {
  constructor(private readonly scripts: AdminScriptsService) {}

  @Post('colony-correction')
  correctColonies(): Promise<AdminScriptResultDto> {
    return this.scripts.correctColonies();
  }

  @Post('missing-awards')
  createMissingAwards(): Promise<AdminScriptResultDto> {
    return this.scripts.createMissingAwards();
  }

  @Get('bbcode')
  async previewBbCodes(): Promise<AdminScriptPreviewDto<AdminBbCodeFindingDto>> {
    return { findings: await this.scripts.previewBbCodes() };
  }

  @Post('bbcode')
  clearBbCodes(): Promise<AdminScriptResultDto> {
    return this.scripts.clearBbCodes();
  }

  @Get('crew-usage')
  async previewCrewUsage(): Promise<AdminScriptPreviewDto<AdminCrewUsageFindingDto>> {
    return { findings: await this.scripts.previewCrewUsage() };
  }

  @Post('crew-usage')
  recalculateCrewUsage(): Promise<AdminScriptResultDto> {
    return this.scripts.recalculateCrewUsage();
  }

  @Post('crew')
  createCrew(@Body() input: AdminCreateCrewRequest): Promise<AdminScriptResultDto> {
    return this.scripts.createCrew(input);
  }

  @Post('charge')
  charge(@Body() input: AdminChargeRequest): Promise<AdminScriptResultDto> {
    return this.scripts.charge(input);
  }

  @Post('commodities')
  creditCommodity(@Body() input: AdminCreditCommodityRequest): Promise<AdminScriptResultDto> {
    return this.scripts.creditCommodity(input);
  }
}
