import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { CatalogTranslationService } from './catalog-translation.service';

/** Open to everyone: the pages before the login show catalog names too. */
@Controller('catalog-translations')
export class CatalogTranslationController {
  constructor(private readonly translations: CatalogTranslationService) {}

  @Get(':locale')
  dictionary(@Param('locale') locale: string) {
    return this.translations.dictionary(locale);
  }
}

@Controller('admin/game-data/translations')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class AdminCatalogTranslationController {
  constructor(private readonly translations: CatalogTranslationService) {}

  @Get(':locale')
  list(@Param('locale') locale: string) {
    return this.translations.list(locale);
  }

  @Put(':locale')
  save(@Req() req: { user: { sub: number } }, @Param('locale') locale: string, @Body() body: unknown) {
    return this.translations.save(req.user.sub, locale, body);
  }
}
