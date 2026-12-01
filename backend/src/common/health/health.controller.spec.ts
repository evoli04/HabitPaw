import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { PrismaService } from '../../prisma/prisma.service';
import { HealthController } from './health.controller';

function createMockResponse() {
  const status = jest.fn();
  return {
    res: { status } as unknown as Response,
    status,
  };
}

describe('HealthController', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('returns { status: "ok", db: "up" } when SELECT 1 succeeds', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;
    const controller = new HealthController(prisma);
    const { res, status } = createMockResponse();

    const body = await controller.check(res);

    expect(body).toEqual({ status: 'ok', db: 'up' });
    expect(status).not.toHaveBeenCalled();
  });

  it('sets 503 and returns { status: "error", db: "down" } when DB query fails', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as PrismaService;
    const controller = new HealthController(prisma);
    const { res, status } = createMockResponse();

    const body = await controller.check(res);

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toEqual({ status: 'error', db: 'down' });
  });

  it('times out after 2s and returns 503 { status: "error", db: "down" }', async () => {
    jest.useFakeTimers();
    const prisma = {
      $queryRaw: jest.fn().mockReturnValue(new Promise(() => undefined)),
    } as unknown as PrismaService;
    const controller = new HealthController(prisma);
    const { res, status } = createMockResponse();

    const promise = controller.check(res);
    await jest.advanceTimersByTimeAsync(2000);
    const body = await promise;

    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body).toEqual({ status: 'error', db: 'down' });
  });
});
