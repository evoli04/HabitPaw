import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../prisma/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  const config = {
    getOrThrow: jest.fn().mockReturnValue('a'.repeat(32)),
  } as unknown as ConfigService;

  it('returns AuthenticatedUser when profile exists', async () => {
    const prisma = {
      profile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'user-1' }),
      },
    } as unknown as PrismaService;
    const strategy = new JwtStrategy(config, prisma);

    await expect(
      strategy.validate({ sub: 'user-1', email: 'ada@example.com' }),
    ).resolves.toEqual({ id: 'user-1', email: 'ada@example.com' });
  });

  it('throws UnauthorizedException when profile was deleted / does not exist', async () => {
    const prisma = {
      profile: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;
    const strategy = new JwtStrategy(config, prisma);

    await expect(
      strategy.validate({ sub: 'deleted-user', email: 'ada@example.com' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when payload lacks sub or email', async () => {
    const prisma = {
      profile: { findUnique: jest.fn() },
    } as unknown as PrismaService;
    const strategy = new JwtStrategy(config, prisma);

    await expect(
      strategy.validate({ sub: '', email: 'ada@example.com' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
