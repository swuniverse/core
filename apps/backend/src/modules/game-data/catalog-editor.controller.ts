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
import { CatalogEditorService } from './catalog-editor.service';
type Request = { user: { sub: number } };
@Controller('admin/game-data/catalog')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class CatalogEditorController {
  constructor(private editor: CatalogEditorService) {}
  @Get('schema') schema() {
    return this.editor.schema();
  }
  @Get(':domain/:collection') list(
    @Param('domain') domain: string,
    @Param('collection') collection: string,
  ) {
    return this.editor.list(domain, collection);
  }
  @Post(':domain/:collection') create(
    @Req() req: Request,
    @Param('domain') domain: string,
    @Param('collection') collection: string,
    @Body() body: unknown,
  ) {
    return this.editor.change(
      req.user.sub,
      domain,
      collection,
      undefined,
      body,
    );
  }
  @Put(':domain/:collection/order')
  async reorder(@Req() req: Request, @Param('domain') domain: string, @Param('collection') collection: string, @Body() body: unknown) {
    await this.editor.reorder(req.user.sub, domain, collection, body);
  }

  @Put(':domain/:collection/:key') update(
    @Req() req: Request,
    @Param('domain') domain: string,
    @Param('collection') collection: string,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    if (body === undefined) throw new BadRequestException();
    return this.editor.change(req.user.sub, domain, collection, key, body);
  }
  @Delete(':domain/:collection/:key') remove(
    @Req() req: Request,
    @Param('domain') domain: string,
    @Param('collection') collection: string,
    @Param('key') key: string,
  ) {
    return this.editor.change(req.user.sub, domain, collection, key, undefined);
  }
}
