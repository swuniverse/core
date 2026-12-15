import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { FabricationEditorService } from './fabrication-editor.service';

type Request = { user: { sub: number } };

@Controller('admin/game-data/fabrication')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class FabricationEditorController {
  constructor(private editor: FabricationEditorService) {}

  @Get()
  list() {
    return this.editor.list();
  }

  @Post(':kind')
  create(
    @Req() req: Request,
    @Param('kind') kind: string,
    @Body() body: unknown,
  ) {
    return this.editor.change(req.user.sub, kind, undefined, body);
  }

  @Put(':kind/:key')
  update(
    @Req() req: Request,
    @Param('kind') kind: string,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    if (body === undefined) throw new BadRequestException();
    return this.editor.change(req.user.sub, kind, key, body);
  }

  @Delete(':kind/:key')
  remove(
    @Req() req: Request,
    @Param('kind') kind: string,
    @Param('key') key: string,
  ) {
    return this.editor.change(req.user.sub, kind, key, undefined);
  }
}
