import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from '../decorators/public.decorator';

const HEALTH_DB_TIMEOUT_MS = 2000;

@ApiTags('health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Check API and PostgreSQL database health' })
  async check(@Res({ passthrough: true }) res: Response) {
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('Database health check timed out'));
          }, HEALTH_DB_TIMEOUT_MS);
          if (typeof timer.unref === 'function') {
            timer.unref();
          }
        }),
      ]);
      return { status: 'ok', db: 'up' };
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'error', db: 'down' };
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
