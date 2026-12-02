import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { RequiresGameAccess } from '../game-status/game-status.guard';
import { PermissionGuard, RequirePermission } from '../auth/permission.guard';
import { Permission } from '../auth/permissions';
import {
  CrewSpeciesSubmissionService,
  type Actor,
  type CrewSpeciesInput,
  type UploadedGraphic,
} from './crew-species-submission.service';

type AuthRequest = { user: Actor };

/** Twelve portraits of at most 10 KB; the validator explains smaller violations, this only bounds memory. */
const graphicsUpload = AnyFilesInterceptor({ limits: { files: 12, fileSize: 256 * 1024 } });

@Controller()
export class CrewSpeciesController {
  constructor(private readonly species: CrewSpeciesSubmissionService) {}

  /** Public like alliance banners, but only for accepted species; `?v=` changes with every resubmission. */
  @Get('crew-species/:id/graphics/:key')
  @Header('Content-Type', 'image/png')
  @Header('X-Content-Type-Options', 'nosniff')
  async graphic(
    @Param('id', ParseIntPipe) id: number,
    @Param('key') key: string,
    @Query('v') version: string | undefined,
    @Res({ passthrough: true }) res: { setHeader(k: string, v: string): void },
  ) {
    const data = await this.species.publicGraphic(id, key);
    res.setHeader('Cache-Control', version && /^\d+$/.test(version) ? 'public, max-age=31536000, immutable' : 'no-cache');
    return new StreamableFile(data);
  }

  @Get('user/crew-species-submissions')
  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'))
  own(@Request() req: AuthRequest) {
    return this.species.own(req.user.sub);
  }

  @Post('user/crew-species-submissions')
  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'))
  @UseInterceptors(graphicsUpload)
  submit(@Request() req: AuthRequest, @Body() body: CrewSpeciesInput, @UploadedFiles() files: UploadedGraphic[] = []) {
    return this.species.submit(req.user, body ?? {}, files);
  }

  @Post('user/crew-species-submissions/:id/resubmit')
  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'))
  @UseInterceptors(graphicsUpload)
  resubmit(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CrewSpeciesInput,
    @UploadedFiles() files: UploadedGraphic[] = [],
  ) {
    return this.species.resubmit(req.user, id, body ?? {}, files);
  }

  @Patch('user/crew-species-submissions/:id/distribution')
  @RequiresGameAccess()
  @UseGuards(AuthGuard('jwt'))
  distribution(@Request() req: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CrewSpeciesInput) {
    return this.species.updateDistribution(req.user, id, body ?? {});
  }
}

/** STU database „Crew Moderation“ (feature `CREW_RACE_MODERATION`). */
@Controller('database/crew-species-moderation')
@RequiresGameAccess()
@UseGuards(AuthGuard('jwt'), PermissionGuard)
@RequirePermission(Permission.CREW_SPECIES_MODERATION)
export class CrewSpeciesModerationController {
  constructor(private readonly species: CrewSpeciesSubmissionService) {}

  @Get()
  list() {
    return this.species.moderation();
  }

  @Post(':id/decision')
  decide(
    @Request() req: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { decision?: unknown; reason?: unknown },
  ) {
    return this.species.decide(req.user, id, body?.decision, body?.reason);
  }

  @Patch(':id')
  update(@Request() req: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: CrewSpeciesInput) {
    return this.species.moderate(req.user, id, body ?? {});
  }
}
