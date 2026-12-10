import { HttpStatus, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, RefreshTokenRevokeReason } from '@prisma/client';
import { ApiException } from '../common/exceptions/api.exception';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AuthService,
  hashRefreshToken,
  hashResetCode,
  verifyResetCode,
} from './auth.service';
import { LoginAttemptTracker } from './login-attempt.tracker';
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
      update: jest.fn(),
      delete: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    passwordResetCode: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    habit: { findMany: jest.fn() },
    habitCompletion: { findMany: jest.fn() },
    coinTransaction: { findMany: jest.fn() },
    userShopItem: { findMany: jest.fn() },
    aiRecommendation: { findMany: jest.fn() },
    userBadge: { findMany: jest.fn() },
    streakFreezeUse: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  const jwtMock = {
    signAsync: jest.fn(),
  };

  const mailMock = {
    isConfigured: jest.fn().mockReturnValue(true),
    sendPasswordResetCode: jest.fn().mockResolvedValue(undefined),
  };

  const configMock = {
    get: jest.fn((key: string, defaultValue?: unknown) => {
      if (key === 'JWT_ACCESS_TTL') return '15m';
      if (key === 'JWT_REFRESH_TTL_DAYS') return 30;
      if (key === 'NODE_ENV') return 'test';
      return defaultValue;
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mailMock.isConfigured.mockReturnValue(true);
    mailMock.sendPasswordResetCode.mockResolvedValue(undefined);
    jwtMock.signAsync.mockResolvedValue('signed.jwt.token');
    prismaMock.$transaction.mockImplementation(
      (callback: (tx: typeof prismaMock) => Promise<unknown>) =>
        callback(prismaMock),
    );

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        LoginAttemptTracker,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
        { provide: MailService, useValue: mailMock },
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
    it('locks out an email (existing or unknown) with 429 TOO_MANY_ATTEMPTS after 10 failures', async () => {
      prismaMock.profile.findUnique.mockResolvedValue(null);

      for (let i = 0; i < 10; i += 1) {
        await expectApiError(
          service.login({
            email: 'unknown@example.com',
            password: 'wrong-password',
          }),
          HttpStatus.UNAUTHORIZED,
          'INVALID_CREDENTIALS',
        );
      }

      await expectApiError(
        service.login({
          email: 'UNKNOWN@example.com',
          password: 'wrong-password',
        }),
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_ATTEMPTS',
      );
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

    it('detects reuse of an already-rotated token, revokes ALL user tokens with reuse_detected, and throws 401 REFRESH_TOKEN_REUSED', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-revoked',
        userId: USER_ID,
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: new Date(Date.now() - 60_000),
        revokeReason: RefreshTokenRevokeReason.rotated,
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
          data: {
            revokedAt: expect.any(Date) as Date,
            revokeReason: RefreshTokenRevokeReason.reuse_detected,
          },
        }),
      );
      expect(prismaMock.refreshToken.create).not.toHaveBeenCalled();
    });

    it('rejects a logout-revoked token with 401 INVALID_REFRESH_TOKEN without revoking other sessions', async () => {
      prismaMock.refreshToken.findUnique.mockResolvedValue({
        id: 'rt-logged-out',
        userId: USER_ID,
        expiresAt: new Date(Date.now() + 3_600_000),
        revokedAt: new Date(Date.now() - 60_000),
        revokeReason: RefreshTokenRevokeReason.logout,
        user: { id: USER_ID, email: 'ada@example.com' },
      });

      await expectApiError(
        service.refresh({ refreshToken: 'logged-out-token' }),
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
      );

      expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled();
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

  describe('updateMe', () => {
    it('updates profile name when displayName is provided', async () => {
      const updated = {
        id: USER_ID,
        email: 'ada@example.com',
        name: 'New Ada',
        coinBalance: 0,
        createdAt: CREATED_AT,
      };
      prismaMock.profile.update.mockResolvedValue(updated);

      await expect(
        service.updateMe(USER_ID, { displayName: 'New Ada' }),
      ).resolves.toEqual(updated);
      expect(prismaMock.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: USER_ID },
          data: { name: 'New Ada' },
        }),
      );
    });
  });

  describe('changePassword', () => {
    it('verifies currentPassword, revokes all old tokens, and issues a new token pair', async () => {
      const oldHash = await hashPassword('OldStrong123!');
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        passwordHash: oldHash,
        createdAt: CREATED_AT,
      });
      prismaMock.profile.update.mockResolvedValue({ id: USER_ID });
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 2 });
      prismaMock.refreshToken.create.mockResolvedValue({ id: 'rt-new' });

      const result = await service.changePassword(USER_ID, {
        currentPassword: 'OldStrong123!',
        newPassword: 'NewStrong456!',
      });

      expect(result.accessToken).toBe('signed.jwt.token');
      expect(result.refreshToken).toBeTruthy();
      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID, revokedAt: null },
        }),
      );
      expect(prismaMock.profile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: USER_ID },
          data: {
            passwordHash: expect.stringMatching(
              /^scrypt\$16384\$8\$1\$/,
            ) as string,
          },
        }),
      );
    });

    it('throws 401 INVALID_CREDENTIALS when currentPassword is wrong', async () => {
      const oldHash = await hashPassword('OldStrong123!');
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        passwordHash: oldHash,
        createdAt: CREATED_AT,
      });

      await expectApiError(
        service.changePassword(USER_ID, {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewStrong456!',
        }),
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
      );
    });
  });

  describe('deleteAccount', () => {
    it('verifies password and deletes profile inside a transaction', async () => {
      const passwordHash = await hashPassword('StrongPass123!');
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        passwordHash,
      });
      prismaMock.profile.delete.mockResolvedValue({ id: USER_ID });

      await expect(
        service.deleteAccount(USER_ID, { password: 'StrongPass123!' }),
      ).resolves.toBeUndefined();
      expect(prismaMock.profile.delete).toHaveBeenCalledWith({
        where: { id: USER_ID },
      });
    });

    it('throws 401 INVALID_CREDENTIALS when password is wrong', async () => {
      const passwordHash = await hashPassword('StrongPass123!');
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        passwordHash,
      });

      await expectApiError(
        service.deleteAccount(USER_ID, { password: 'WrongPassword!' }),
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
      );
      expect(prismaMock.profile.delete).not.toHaveBeenCalled();
    });
  });

  describe('exportData', () => {
    it('exports profile and user domain data with ISO timestamps and without secrets', async () => {
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
        name: 'Ada',
        coinBalance: 30,
        streakFreezes: 1,
        longestStreak: 7,
        createdAt: CREATED_AT,
      });
      prismaMock.habit.findMany.mockResolvedValue([
        {
          id: 'h-1',
          title: 'Walk',
          description: null,
          frequency: 'daily',
          reminderTime: new Date('1970-01-01T08:30:00.000Z'),
          isActive: true,
          createdAt: CREATED_AT,
        },
      ]);
      prismaMock.habitCompletion.findMany.mockResolvedValue([
        {
          id: 'hc-1',
          habitId: 'h-1',
          completionDate: new Date('2026-12-01T00:00:00.000Z'),
          createdAt: CREATED_AT,
        },
      ]);
      prismaMock.coinTransaction.findMany.mockResolvedValue([]);
      prismaMock.userShopItem.findMany.mockResolvedValue([]);
      prismaMock.aiRecommendation.findMany.mockResolvedValue([]);
      prismaMock.userBadge.findMany.mockResolvedValue([
        {
          id: 'b-1',
          badgeId: 'streak_7',
          earnedAt: CREATED_AT,
          seenAt: null,
        },
      ]);
      prismaMock.streakFreezeUse.findMany.mockResolvedValue([
        {
          id: 'f-1',
          date: new Date('2026-12-03T00:00:00.000Z'),
          createdAt: CREATED_AT,
        },
      ]);

      const exported = await service.exportData(USER_ID);
      expect(exported.profile).toMatchObject({
        streakFreezes: 1,
        longestStreak: 7,
      });
      expect(exported.badges).toEqual([
        {
          id: 'b-1',
          badgeId: 'streak_7',
          earnedAt: CREATED_AT.toISOString(),
          seenAt: null,
        },
      ]);
      expect(exported.streakFreezeUses).toEqual([
        { id: 'f-1', date: '2026-12-03', createdAt: CREATED_AT.toISOString() },
      ]);
      expect(exported.profile.createdAt).toBe(CREATED_AT.toISOString());
      expect(exported.habits[0].reminderTime).toBe('08:30');
      expect(exported.completions[0].completionDate).toBe('2026-12-01');
      expect(JSON.stringify(exported)).not.toContain('passwordHash');
    });
  });

  describe('forgotPassword and resetPassword', () => {
    it('hashes and verifies reset codes with timingSafeEqual', () => {
      const hash = hashResetCode(USER_ID, '654321');
      expect(verifyResetCode(USER_ID, '654321', hash)).toBe(true);
      expect(verifyResetCode(USER_ID, '000000', hash)).toBe(false);
    });

    it('returns 503 PASSWORD_RESET_UNAVAILABLE in production when SMTP is not configured', async () => {
      const prodConfig = {
        get: jest.fn((key: string, def?: unknown) =>
          key === 'NODE_ENV' ? 'production' : def,
        ),
      } as unknown as ConfigService;
      mailMock.isConfigured.mockReturnValue(false);

      const prodModule = await Test.createTestingModule({
        providers: [
          AuthService,
          LoginAttemptTracker,
          { provide: PrismaService, useValue: prismaMock },
          { provide: JwtService, useValue: jwtMock },
          { provide: MailService, useValue: mailMock },
          { provide: ConfigService, useValue: prodConfig },
        ],
      }).compile();

      const prodService = prodModule.get(AuthService);
      await expectApiError(
        prodService.forgotPassword({ email: 'ada@example.com' }),
        HttpStatus.SERVICE_UNAVAILABLE,
        'PASSWORD_RESET_UNAVAILABLE',
      );
    });

    it('logs reset code via Logger.warn in non-production when SMTP is unconfigured and respects 60s cooldown', async () => {
      mailMock.isConfigured.mockReturnValue(false);
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
      });
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce(null);
      prismaMock.passwordResetCode.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.passwordResetCode.create.mockResolvedValue({ id: 'rc-1' });

      await expect(
        service.forgotPassword({ email: 'ada@example.com' }),
      ).resolves.toEqual({ sent: true });
      expect(warnSpy).toHaveBeenCalledTimes(1);

      // Cooldown active -> no new code generated
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce({
        id: 'rc-1',
      });
      await expect(
        service.forgotPassword({ email: 'ada@example.com' }),
      ).resolves.toEqual({ sent: true });
      expect(prismaMock.passwordResetCode.create).toHaveBeenCalledTimes(1);

      warnSpy.mockRestore();
    });

    it('keeps reset code and returns { sent: true } when sendPasswordResetCode succeeds', async () => {
      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
      });
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce(null);
      prismaMock.passwordResetCode.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.passwordResetCode.create.mockResolvedValueOnce({
        id: 'rc-ok-1',
      });
      mailMock.sendPasswordResetCode.mockResolvedValueOnce(undefined);

      await expect(
        service.forgotPassword({ email: 'ada@example.com' }),
      ).resolves.toEqual({ sent: true });

      expect(mailMock.sendPasswordResetCode).toHaveBeenCalledTimes(1);
      expect(mailMock.sendPasswordResetCode).toHaveBeenCalledWith(
        'ada@example.com',
        expect.stringMatching(/^\d{6}$/),
      );
      expect(prismaMock.passwordResetCode.delete).not.toHaveBeenCalled();
    });

    it('rolls back reset code, logs error without code, and throws 503 PASSWORD_RESET_UNAVAILABLE when sendPasswordResetCode rejects, allowing immediate retry', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
      });
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce(null);
      prismaMock.passwordResetCode.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.passwordResetCode.create.mockResolvedValueOnce({
        id: 'rc-fail-1',
      });
      prismaMock.passwordResetCode.delete.mockResolvedValueOnce({
        id: 'rc-fail-1',
      });
      mailMock.sendPasswordResetCode.mockRejectedValueOnce(
        new Error('SSL routines:wrong version number'),
      );

      await expectApiError(
        service.forgotPassword({ email: 'ada@example.com' }),
        HttpStatus.SERVICE_UNAVAILABLE,
        'PASSWORD_RESET_UNAVAILABLE',
      );

      expect(prismaMock.passwordResetCode.delete).toHaveBeenCalledWith({
        where: { id: 'rc-fail-1' },
      });
      const sentCode = (
        mailMock.sendPasswordResetCode.mock.calls[0] as [string, string]
      )[1];
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const loggedMessage = String(errorSpy.mock.calls[0][0]);
      expect(loggedMessage).toContain(USER_ID);
      expect(loggedMessage).toContain('SSL routines:wrong version number');
      expect(loggedMessage).not.toContain(sentCode);

      // Immediate retry is not blocked by cooldown because failed record was deleted
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce(null);
      prismaMock.passwordResetCode.create.mockResolvedValueOnce({
        id: 'rc-retry-2',
      });
      mailMock.sendPasswordResetCode.mockResolvedValueOnce(undefined);

      await expect(
        service.forgotPassword({ email: 'ada@example.com' }),
      ).resolves.toEqual({ sent: true });
      expect(mailMock.sendPasswordResetCode).toHaveBeenCalledTimes(2);

      errorSpy.mockRestore();
    });

    it('still throws 503 PASSWORD_RESET_UNAVAILABLE when rollback delete also fails', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      prismaMock.profile.findUnique.mockResolvedValue({
        id: USER_ID,
        email: 'ada@example.com',
      });
      prismaMock.passwordResetCode.findFirst.mockResolvedValueOnce(null);
      prismaMock.passwordResetCode.updateMany.mockResolvedValue({ count: 0 });
      prismaMock.passwordResetCode.create.mockResolvedValueOnce({
        id: 'rc-fail-2',
      });
      mailMock.sendPasswordResetCode.mockRejectedValueOnce(
        new Error('SMTP connection timeout'),
      );
      prismaMock.passwordResetCode.delete.mockRejectedValueOnce(
        new Error('DB connection lost'),
      );

      await expectApiError(
        service.forgotPassword({ email: 'ada@example.com' }),
        HttpStatus.SERVICE_UNAVAILABLE,
        'PASSWORD_RESET_UNAVAILABLE',
      );

      expect(errorSpy).toHaveBeenCalledTimes(2);
      expect(String(errorSpy.mock.calls[1][0])).toContain('DB connection lost');

      errorSpy.mockRestore();
    });

    it('increments attempts on wrong reset code and resets password + revokes tokens on valid code', async () => {
      const codeHash = hashResetCode(USER_ID, '246810');
      prismaMock.profile.findUnique.mockResolvedValue({ id: USER_ID });
      prismaMock.passwordResetCode.findFirst.mockResolvedValue({
        id: 'rc-1',
        userId: USER_ID,
        codeHash,
        expiresAt: new Date(Date.now() + 60_000),
        attempts: 0,
        usedAt: null,
      });

      await expectApiError(
        service.resetPassword({
          email: 'ada@example.com',
          code: '000000',
          newPassword: 'ValidNewPassword123!',
        }),
        HttpStatus.BAD_REQUEST,
        'INVALID_RESET_CODE',
      );
      expect(prismaMock.passwordResetCode.update).toHaveBeenCalledWith({
        where: { id: 'rc-1' },
        data: { attempts: { increment: 1 } },
      });

      prismaMock.passwordResetCode.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.profile.update.mockResolvedValue({ id: USER_ID });
      prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await expect(
        service.resetPassword({
          email: 'ada@example.com',
          code: '246810',
          newPassword: 'ValidNewPassword123!',
        }),
      ).resolves.toBeUndefined();
      expect(prismaMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: USER_ID, revokedAt: null },
        }),
      );
    });
  });
});
