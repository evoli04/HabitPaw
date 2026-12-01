import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ApiException } from '../common/exceptions/api.exception';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService, hashRefreshToken } from './auth.service';
import { hashPassword } from './password.util';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CREATED_AT = new Date('2026-11-29T12:00:00.000Z');

async function expectApiError(
  promise: Promise<unknown>,
  statusCode: number,
  code: string,
): Promise<void> {
  try {
    await promise;
    fail(`Expected ApiException(${statusCode}, ${code}) to be thrown`);
  } catch (error) {
    expect(error).toBeInstanceOf(ApiException);
    const apiError = error as ApiException;
    expect(apiError.getStatus()).toBe(statusCode);
    expect(apiError.getResponse()).toMatchObject({ statusCode, code });
  }
}

describe('AuthService', () => {
  let service: AuthService;

  const prismaMock = {
    profile: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const jwtMock = {
    signAsync: jest.fn(),
  };

  const configMock = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'JWT_ACCESS_TTL') return '15m';
      if (key === 'JWT_REFRESH_TTL_DAYS') return 30;
      return defaultValue;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    jwtMock.signAsync.mockResolvedValue('signed.jwt.token');
    prismaMock.$transaction.mockImplementation(
      (callback: (tx: typeof prismaMock) => Promise<unknown>) =>
        callback(prismaMock),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    it('creates a profile with normalized email, hashed password, and stores a hashed refresh token', async () => {
      prismaMock.profile.create.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        createdAt: CREATED_AT,
      });
      prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const result = await service.register({
        email: '  Ada@Example.COM ',
        password: 'password123',
        name: '  Ada  ',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.expiresIn).toBe(900);
      expect(result.refreshToken).toBeTruthy();
      expect(result.user).toEqual({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        createdAt: CREATED_AT,
      });

      const createCalls = prismaMock.profile.create.mock.calls as Array<
        [{ data: { email: string; name: string; passwordHash: string } }]
      >;
      const createCall = createCalls[0][0];
      expect(createCall.data.email).toBe('ada@example.com');
      expect(createCall.data.name).toBe('Ada');
      expect(createCall.data.passwordHash).toMatch(/^scrypt\$16384\$8\$1\$/);

      const rtCalls = prismaMock.refreshToken.create.mock.calls as Array<
        [{ data: { userId: string; tokenHash: string; expiresAt: Date } }]
      >;
      const rtCall = rtCalls[0][0];
      expect(rtCall.data.userId).toBe(USER_ID);
      expect(rtCall.data.tokenHash).toBe(hashRefreshToken(result.refreshToken));
      expect(rtCall.data.tokenHash).not.toBe(result.refreshToken);
    });

    it('throws 409 EMAIL_TAKEN on duplicate email constraint violation', async () => {
      prismaMock.profile.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.19.3',
        }),
      );

      await expectApiError(
        service.register({
          email: 'ada@example.com',
          password: 'password123',
          name: 'Ada',
        }),
        HttpStatus.CONFLICT,
        'EMAIL_TAKEN',
      );
    });
  });

  describe('login', () => {
    it('returns tokens and user when credentials are valid', async () => {
      const passwordHash = await hashPassword('password123');
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        passwordHash,
        createdAt: CREATED_AT,
      });
      prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-1' });

      const result = await service.login({
        email: 'ADA@example.com',
        password: 'password123',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.expiresIn).toBe(900);
      expect(result.user.email).toBe('ada@example.com');
      expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: USER_ID,
          OR: [
            { expiresAt: { lt: expect.any(Date) as Date } },
            { revokedAt: { lt: expect.any(Date) as Date } },
          ],
        },
      });
    });

    it('throws 401 INVALID_CREDENTIALS with the same message for wrong password and unknown email', async () => {
      const passwordHash = await hashPassword('password123');
      prismaMock.profile.findUnique.mockResolvedValueOnce({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        passwordHash,
        createdAt: CREATED_AT,
      });
      prismaMock.profile.findUnique.mockResolvedValueOnce(null);

      let wrongPwBody: unknown;
      let unknownEmailBody: unknown;

      try {
        await service.login({
          email: 'ada@example.com',
          password: 'wrong-password',
        });
      } catch (error) {
        wrongPwBody = (error as ApiException).getResponse();
      }

      try {
        await service.login({
          email: 'nobody@example.com',
          password: 'password123',
        });
      } catch (error) {
        unknownEmailBody = (error as ApiException).getResponse();
      }

      expect(wrongPwBody).toEqual({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
      expect(unknownEmailBody).toEqual(wrongPwBody);
    });
  });

  describe('refresh', () => {
    it('rotates a valid refresh token (revokes old, issues new)', async () => {
      const future = new Date(Date.now() + 3_600_000);
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-old',
        userId: USER_ID,
        expiresAt: future,
        revokedAt: null,
        user: { id: USER_ID, email: 'ada@example.com' },
      });
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-new' });

      const result = await service.refresh({ refreshToken: 'old-raw-token' });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.refreshToken).not.toBe('old-raw-token');
      expect(result.expiresIn).toBe(900);

      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'rt-old', revokedAt: null },
        }),
      );
      const rtCalls = prismaMock.refreshToken.create.mock.calls as Array<
        [{ data: { userId: string; tokenHash: string; expiresAt: Date } }]
      >;
      expect(rtCalls[0][0].data.userId).toBe(USER_ID);
      expect(rtCalls[0][0].data.tokenHash).toBe(
        hashRefreshToken(result.refreshToken),
      );
      expect(prismaMock.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: USER_ID,
          OR: [
            { expiresAt: { lt: expect.any(Date) as Date } },
            { revokedAt: { lt: expect.any(Date) as Date } },
          ],
        },
      });
    });

    it('detects reuse of an already-revoked token, revokes ALL user tokens, and throws 401 REFRESH_TOKEN_REUSED', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-revoked',
        userId: USER_ID,
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: new Date(Date.now() - 60_000),
        user: { id: USER_ID, email: 'ada@example.com' },
      });
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 2 });

      await expectApiError(
        service.refresh({ refreshToken: 'reused-raw-token' }),
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSED',
      );

      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID, revokedAt: null },
        }),
      );
      expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
    });

    it('detects concurrent reuse race inside transaction and revokes ALL user tokens', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-race',
        userId: USER_ID,
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: null,
        user: { id: USER_ID, email: 'ada@example.com' },
      });
      prismaMock.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 });

      await expectApiError(
        service.refresh({ refreshToken: 'raced-token' }),
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSED',
      );

      expect(prismaMock.refreshToken.updateMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { userId: USER_ID, revokedAt: null },
        }),
      );
    });

    it('rejects expired refresh tokens with 401 INVALID_REFRESH_TOKEN', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-expired',
        userId: USER_ID,
        expiresAt: new Date(Date.now() - 1000),
        revokedAt: null,
        user: { id: USER_ID, email: 'ada@example.com' },
      });

      await expectApiError(
        service.refresh({ refreshToken: 'expired-token' }),
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
      );
    });

    it('rejects unknown refresh tokens with 401 INVALID_REFRESH_TOKEN', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue(null);

      await expectApiError(
        service.refresh({ refreshToken: 'unknown-token' }),
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
      );
    });
  });

  describe('logout', () => {
    it('revokes matching token hash idempotently', async () => {
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.logout({ refreshToken: 'some-token' }),
      ).resolves.toBeUndefined();

      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            tokenHash: hashRefreshToken('some-token'),
            revokedAt: null,
          },
        }),
      );
    });
  });

  describe('getMe', () => {
    it('returns user profile with coinBalance', async () => {
      const profile = {
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        coinBalance: 90,
        createdAt: CREATED_AT,
      };
      prismaMock.profile.findUnique.mockResolvedValue(profile);

      await expect(service.getMe(USER_ID)).resolves.toEqual(profile);
    });

    it('throws 401 UNAUTHORIZED when profile no longer exists', async () => {
      prismaMock.profile.findUnique.mockResolvedValue(null);

      await expectApiError(
        service.getMe(USER_ID),
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
      );
    });
  });
});
