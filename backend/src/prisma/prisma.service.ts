import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient<Prisma.PrismaClientOptions, 'query'>
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger('PrismaQuery');
  private readonly perfLogEnabled: boolean;

  constructor(@Optional() configService?: ConfigService) {
    const perfLogEnabled =
      configService?.get<boolean>('PERF_LOG') ??
      process.env.PERF_LOG === 'true';

    super(perfLogEnabled ? { log: [{ emit: 'event', level: 'query' }] } : {});
    this.perfLogEnabled = perfLogEnabled;

    if (this.perfLogEnabled) {
      // Intentionally log only query duration and parameterized SQL text —
      // never `event.params`, request headers, or request bodies.
      this.$on('query', (event: Prisma.QueryEvent) => {
        this.logger.log(`${event.duration}ms ${event.query}`);
      });
    }
  }

  /**
   * Awaited on purpose: without it Nest finishes booting while the connection
   * is still being established, and the first request pays the setup cost.
   */
  async onModuleInit() {
    const start = Date.now();
    await this.$connect();
    if (this.perfLogEnabled) {
      this.logger.log(`$connect took ${Date.now() - start}ms`);
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
