import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../auth/admin.guard';
import { CreateNewsDto } from './dto/create-news.dto';
import { UpdateNewsDto } from './dto/update-news.dto';
import { NewsService } from './news.service';

@Controller('news')
export class NewsController {
  constructor(private readonly newsService: NewsService) {}

  @Get()
  latest() { return this.newsService.latest(); }

  @Get('admin')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  listAll() { return this.newsService.listAll(); }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) { return this.newsService.findPublic(id); }

  @Post()
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  create(@Request() request: { user: { sub: number } }, @Body() dto: CreateNewsDto) {
    return this.newsService.create(request.user.sub, dto);
  }

  @Patch(':id')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateNewsDto) {
    return this.newsService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.newsService.remove(id);
  }
}
