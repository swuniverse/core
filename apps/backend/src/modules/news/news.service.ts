import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateNewsDto } from './dto/create-news.dto';
import { UpdateNewsDto } from './dto/update-news.dto';
import { News } from './entities/news.entity';

export type PublicNewsDto = { id: number; title: string; renderedText: string; links: string[]; isChangelog: boolean; createdAt: string };
export type AdminNewsDto = { id: number; title: string; text: string; links: string[]; isChangelog: boolean; authorName: string | null; createdAt: string; updatedAt: string };

@Injectable()
export class NewsService {
  constructor(@InjectRepository(News) private readonly newsRepo: Repository<News>) {}

  async create(authorId: number, dto: CreateNewsDto): Promise<PublicNewsDto> {
    const news = await this.newsRepo.save(this.newsRepo.create({ ...dto, authorId, links: dto.links.filter(isSafeHttpUrl) }));
    return this.toPublicDto(news);
  }

  async latest(): Promise<PublicNewsDto[]> {
    const news = await this.newsRepo.find({ order: { createdAt: 'DESC', id: 'DESC' }, take: 5 });
    return news.map((item) => this.toPublicDto(item));
  }

  async findPublic(id: number): Promise<PublicNewsDto> {
    const news = await this.newsRepo.findOneBy({ id });
    if (!news) throw new NotFoundException('News nicht gefunden');
    return this.toPublicDto(news);
  }

  async listAll(): Promise<AdminNewsDto[]> {
    const news = await this.newsRepo.find({ relations: { author: true }, order: { createdAt: 'DESC', id: 'DESC' } });
    return news.map((item) => this.toAdminDto(item));
  }

  async update(id: number, dto: UpdateNewsDto): Promise<AdminNewsDto> {
    const news = await this.newsRepo.findOne({ where: { id }, relations: { author: true } });
    if (!news) throw new NotFoundException('News nicht gefunden');
    if (dto.title !== undefined) news.title = dto.title;
    if (dto.text !== undefined) news.text = dto.text;
    if (dto.links !== undefined) news.links = dto.links.filter(isSafeHttpUrl);
    if (dto.isChangelog !== undefined) news.isChangelog = dto.isChangelog;
    return this.toAdminDto(await this.newsRepo.save(news));
  }

  async remove(id: number): Promise<void> {
    const result = await this.newsRepo.delete({ id });
    if (!result.affected) throw new NotFoundException('News nicht gefunden');
  }

  private toAdminDto(news: News): AdminNewsDto {
    return {
      id: news.id,
      title: news.title,
      text: news.text,
      links: news.links,
      isChangelog: news.isChangelog,
      authorName: news.author?.username ?? null,
      createdAt: news.createdAt.toISOString(),
      updatedAt: news.updatedAt.toISOString(),
    };
  }

  private toPublicDto(news: News): PublicNewsDto {
    return { id: news.id, title: news.title, renderedText: renderBbCode(news.text), links: news.links.filter(isSafeHttpUrl), isChangelog: news.isChangelog, createdAt: news.createdAt.toISOString() };
  }
}

function isSafeHttpUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === 'http:' || url.protocol === 'https:'; } catch { return false; }
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function renderBbCode(value: string): string {
  let result = escapeHtml(value);
  result = result.replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>');
  result = result.replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>');
  result = result.replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>');
  result = result.replace(/\r?\n/g, '<br>');
  return result;
}
