import { Monitor } from '../multi-account/monitor';
import type { Request as HttpRequest } from 'express';
import { Optional } from '@nestjs/common';
import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  Query,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { AuthService } from './auth.service';
import { RegisterRequestDto } from './dto/register.dto';
import {
  ResendVerificationRequestDto,
  VerifyEmailRequestDto,
} from './dto/verify-email.dto';
import { LoginRequestDto } from './dto/login.dto';
import {
  LostPasswordRequestDto,
  ResetPasswordRequestDto,
} from './dto/password-reset.dto';
import { AdminGuard } from './admin.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private monitor?: Monitor,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterRequestDto, @Request() req?: HttpRequest) {
    return this.authService.register(
      dto,
      req ? (id) => this.monitor?.record(req, id, 'Registrierung') : undefined,
    );
  }

  @Post('login')
  async login(@Body() dto: LoginRequestDto, @Request() req?: HttpRequest) {
    const result = await this.authService.login(dto);
    if (req) this.monitor?.record(req, result.user.id, 'Login');
    return result;
  }

  @Post('verify-email')
  verifyEmail(@Body() dto: VerifyEmailRequestDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Post('resend-verification')
  resendVerification(@Body() dto: ResendVerificationRequestDto) {
    return this.authService.resendVerification(dto.email);
  }

  @Post('refresh')
  refresh(@Body('refreshToken') refreshToken: string) {
    return this.authService.refresh(refreshToken);
  }

  @UseGuards(AuthGuard('jwt'))
  @Post('logout')
  async logout(@Request() req: { user: { sub: number } }) {
    await this.authService.logout(req.user.sub);
    this.monitor?.record(req as unknown as HttpRequest, req.user.sub, 'Logout');
  }

  @Get('features')
  features() {
    return this.authService.features();
  }

  @Post('lost-password')
  lostPassword(@Body() dto: LostPasswordRequestDto) {
    return this.authService.lostPassword(dto);
  }

  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordRequestDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('confirm-deletion')
  confirmDeletion(@Body('token') token: string) {
    return this.authService.confirmDeletion(token);
  }

  @UseGuards(AuthGuard('jwt'))
  @Get('me')
  getProfile(@Request() req: { user: { sub: number } }) {
    return this.authService.getProfile(req.user.sub);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Get('admin/users')
  listUsers(@Query('q') query?: string) {
    return this.authService.listUsers(query);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Post('admin/users/:id/delete')
  deleteUserNow(@Param('id') id: string) {
    return this.authService.deleteUserNow(Number(id));
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Patch('admin/users/:id')
  updateUser(
    @Param('id') id: string,
    @Body() body: { username: string; description: string | null },
  ) {
    return this.authService.updateUser(Number(id), body);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Post('admin/users/:id/lock')
  lockUser(
    @Param('id') id: string,
    @Body() body: { ticks: number; reason: string },
  ) {
    return this.authService.lockUser(Number(id), body);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Delete('admin/users/:id/lock')
  unlockUser(@Param('id') id: string) {
    return this.authService.unlockUser(Number(id));
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Post('admin/users/:id/block')
  blockUser(@Param('id') id: string) {
    return this.authService.blockUser(Number(id));
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Patch('admin/users/:id/deletion-forbidden')
  setDeletionForbidden(
    @Param('id') id: string,
    @Body() body: { forbidden: boolean },
  ) {
    return this.authService.setDeletionForbidden(Number(id), body?.forbidden);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Patch('admin/users/:id/permissions')
  updatePermissions(
    @Param('id') id: string,
    @Body() body: { permissions: string[] },
  ) {
    return this.authService.updatePermissions(Number(id), body.permissions);
  }

  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @Patch('admin/users/:id/admin')
  setAdmin(
    @Request() req: { user: { sub: number } },
    @Param('id') id: string,
    @Body() body: { isAdmin: boolean },
  ) {
    return this.authService.setAdmin(req.user.sub, Number(id), body?.isAdmin);
  }
}
