import {
  Controller,
  Get,
  Patch,
  Post,
  Put,
  Delete,
  Param,
  ParseIntPipe,
  Body,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { SettingsService } from './settings.service';
import { ChangeEmailRequestDto } from './dto/change-email.dto';

@Controller('user')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'))
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('settings')
  getSettings(@Request() req: { user: { sub: number } }) {
    return this.settingsService.getSettings(req.user.sub);
  }

  @Patch('settings')
  updateSettings(
    @Request() req: { user: { sub: number } },
    @Body() body: Record<string, string>,
  ) {
    return this.settingsService.updateSettings(req.user.sub, body);
  }

  @Get('crew-ranks')
  getCrewRankNames(@Request() req: { user: { sub: number } }) {
    return this.settingsService.getCrewRankNames(req.user.sub);
  }

  @Put('crew-ranks')
  updateCrewRankNames(
    @Request() req: { user: { sub: number } },
    @Body() body: { names: Record<string, unknown> },
  ) {
    return this.settingsService.updateCrewRankNames(req.user.sub, body?.names ?? {});
  }

  @Get('crew-species')
  getCrewSpecies(@Request() req: { user: { sub: number } }) {
    return this.settingsService.getCrewSpecies(req.user.sub);
  }

  @Post('crew-species/:id')
  selectCrewSpecies(@Request() req: { user: { sub: number } }, @Param('id', ParseIntPipe) id: number) {
    return this.settingsService.selectCrewSpecies(req.user.sub, id);
  }

  @Patch('crew-species/:id')
  setCrewSpeciesChance(
    @Request() req: { user: { sub: number } },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { chance: unknown },
  ) {
    return this.settingsService.setCrewSpeciesChance(req.user.sub, id, body?.chance);
  }

  @Delete('crew-species/:id')
  removeCrewSpecies(@Request() req: { user: { sub: number } }, @Param('id', ParseIntPipe) id: number) {
    return this.settingsService.removeCrewSpecies(req.user.sub, id);
  }

  @Patch('password')
  changePassword(
    @Request() req: { user: { sub: number } },
    @Body() body: { oldPassword: string; newPassword: string },
  ) {
    return this.settingsService.changePassword(
      req.user.sub,
      body.oldPassword,
      body.newPassword,
    );
  }

  @Patch('email')
  changeEmail(
    @Request() req: { user: { sub: number } },
    @Body() body: ChangeEmailRequestDto,
  ) {
    return this.settingsService.changeEmail(
      req.user.sub,
      body.password,
      body.newEmail,
    );
  }

  @Patch('profile')
  updateProfile(
    @Request() req: { user: { sub: number } },
    @Body() body: { description?: string; displayName?: string },
  ) {
    return this.settingsService.updateProfile(req.user.sub, body);
  }

  @Patch('avatar')
  updateAvatar(
    @Request() req: { user: { sub: number } },
    @Body() body: { avatar: string | null },
  ) {
    return this.settingsService.updateAvatar(req.user.sub, body.avatar);
  }

  @Post('vacation/activate')
  activateVacation(@Request() req: { user: { sub: number } }) {
    return this.settingsService.activateVacation(req.user.sub);
  }

  @Post('vacation/deactivate')
  deactivateVacation(@Request() req: { user: { sub: number } }) {
    return this.settingsService.deactivateVacation(req.user.sub);
  }

  @Post('delete')
  requestDeletion(
    @Request() req: { user: { sub: number } },
    @Body() body: { password: string },
  ) {
    return this.settingsService.requestDeletion(req.user.sub, body.password);
  }

  @Post('delete/revoke')
  revokeDeletion(@Request() req: { user: { sub: number } }) {
    return this.settingsService.revokeDeletion(req.user.sub);
  }

  @Get('search')
  searchUsers(@Query('q') query: string) {
    return this.settingsService.searchUsers(query);
  }
}
