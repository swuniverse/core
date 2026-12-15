import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Controller('health')
export class ReadinessController {
  constructor(private readonly dataSource: DataSource) {}

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; release: string }> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_READY',
        message: 'The database is not ready.',
      });
    }

    return {
      status: 'ok',
      release: process.env.RELEASE_ID || process.env.APP_VERSION || 'dev',
    };
  }
}
