import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, RefreshTokenRevokeReason } from '@prisma/client';
import { ApiException } from '../common/exceptions/api.exception';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { LoginAttemptTracker } from './login-attempt.tracker';
import {
  AuthResponseDto,
  MeResponseDto,
  RefreshResponseDto,
} from './dto/auth-response.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { ExportDataResponseDto } from './dto/export-data.dto';
import {
  ForgotPasswordDto,
  ForgotPasswordResponseDto,
} from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateMeDto } from './dto/update-me.dto';
import { parseTtlToSeconds } from './jwt-ttl.util';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from './password.util';

const REFRESH_TOKEN_BYTES = 32;
const MS_PER_DAY = 86_400_000;
const REFRESH_TOKEN_RETENTION_DAYS = 7;
const RESET_CODE_TTL_MS = 15 * 60_000;
const RESET_CODE_COOLDOWN_MS = 60_000;
const MAX_RESET_ATTEMPTS = 5;

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function hashResetCode(userId: string, code: string): string {
  return createHash('sha256').update(`${userId}:${code}`).digest('hex');
}

export function verifyResetCode(
  userId: string,
  code: string,
  storedHash: string,
): boolean {
  const candidate = Buffer.from(hashResetCode(userId, code), 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length === 0 || candidate.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(candidate, expected);
}

function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function isNotFoundError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;
  private readonly isProduction: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly loginAttemptTracker: LoginAttemptTracker,
    configService: ConfigService,
  ) {
    const rawAccessTtl = configService.get<string>('JWT_ACCESS_TTL', '15m');
    this.accessTtlSeconds = parseTtlToSeconds(rawAccessTtl, 900);
    this.refreshTtlDays = configService.get<number>('JWT_REFRESH_TTL_DAYS', 30);
    this.isProduction =
      configService.get<string>('NODE_ENV', 'development') === 'production';
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();
    const passwordHash = await hashPassword(dto.password);

    let profile: {
      id: string;
      email: string;
      name: string | null;
      createdAt: Date;
    };

    try {
      profile = await this.prisma.profile.create({
        data: {
          email,
          passwordHash,
          name,
        },
        select: {
          id: true,
          email: true,
          name: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'EMAIL_TAKEN',
          'Email is already registered',
        );
      }
      throw error;
    }

    const tokens = await this.issueTokenPair(profile.id, profile.email);
    return {
      ...tokens,
      user: profile,
    };
  }

  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const email = dto.email.trim().toLowerCase();
    if (this.loginAttemptTracker.checkBlocked(email) !== null) {
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_ATTEMPTS',
        'Too many failed login attempts, please try again later',
      );
    }

    const profile = await this.prisma.profile.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    // Always run one scrypt verification for timing parity even when the email is unknown.
    const passwordMatches = await verifyPassword(
      dto.password,
      profile?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!profile || !passwordMatches) {
      this.loginAttemptTracker.recordFailure(email);
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }

    this.loginAttemptTracker.reset(email);
    await this.cleanupStaleRefreshTokens(profile.id);
    const tokens = await this.issueTokenPair(profile.id, profile.email);
    return {
      ...tokens,
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        createdAt: profile.createdAt,
      },
    };
  }

  async refresh(dto: RefreshDto): Promise<RefreshResponseDto> {
    const tokenHash = hashRefreshToken(dto.refreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        revokeReason: true,
        user: {
          select: {
            id: true,
            email: true,
          },
        },
      },
    });

    if (!existing) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'Invalid or expired refresh token',
      );
    }

    const now = new Date();

    if (existing.revokedAt !== null) {
      if (existing.revokeReason === RefreshTokenRevokeReason.rotated) {
        await this.prisma.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: now,
            revokeReason: RefreshTokenRevokeReason.reuse_detected,
          },
        });
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          'REFRESH_TOKEN_REUSED',
          'Refresh token has already been used',
        );
      }

      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'Invalid or expired refresh token',
      );
    }

    if (existing.expiresAt <= now) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'Invalid or expired refresh token',
      );
    }

    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);
    const newExpiresAt = new Date(
      now.getTime() + this.refreshTtlDays * MS_PER_DAY,
    );

    await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: {
          revokedAt: now,
          revokeReason: RefreshTokenRevokeReason.rotated,
        },
      });

      if (revoked.count === 0) {
        const latest = await tx.refreshToken.findUnique({
          where: { id: existing.id },
          select: { revokeReason: true },
        });
        if (
          latest?.revokeReason &&
          latest.revokeReason !== RefreshTokenRevokeReason.rotated
        ) {
          throw new ApiException(
            HttpStatus.UNAUTHORIZED,
            'INVALID_REFRESH_TOKEN',
            'Invalid or expired refresh token',
          );
        }

        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: now,
            revokeReason: RefreshTokenRevokeReason.reuse_detected,
          },
        });
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          'REFRESH_TOKEN_REUSED',
          'Refresh token has already been used',
        );
      }

      await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newTokenHash,
          expiresAt: newExpiresAt,
        },
      });

      await this.cleanupStaleRefreshTokens(existing.userId, tx);
    });

    const accessToken = await this.signAccessToken(
      existing.user.id,
      existing.user.email,
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: this.accessTtlSeconds,
    };
  }

  async logout(dto: LogoutDto): Promise<void> {
    const tokenHash = hashRefreshToken(dto.refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: RefreshTokenRevokeReason.logout,
      },
    });
  }

  async getMe(userId: string): Promise<MeResponseDto> {
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        coinBalance: true,
        createdAt: true,
      },
    });

    if (!profile) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'User not found',
      );
    }

    return profile;
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<MeResponseDto> {
    if (dto.displayName === undefined) {
      return this.getMe(userId);
    }

    try {
      return await this.prisma.profile.update({
        where: { id: userId },
        data: { name: dto.displayName },
        select: {
          id: true,
          email: true,
          name: true,
          coinBalance: true,
          createdAt: true,
        },
      });
    } catch (error) {
      if (isNotFoundError(error)) {
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          'UNAUTHORIZED',
          'User not found',
        );
      }
      throw error;
    }
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<AuthResponseDto> {
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    if (!profile) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'User not found',
      );
    }

    const passwordMatches = await verifyPassword(
      dto.currentPassword,
      profile.passwordHash,
    );
    if (!passwordMatches) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid current password',
      );
    }

    const newPasswordHash = await hashPassword(dto.newPassword);
    const now = new Date();
    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);
    const newExpiresAt = new Date(
      now.getTime() + this.refreshTtlDays * MS_PER_DAY,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.profile.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: {
          revokedAt: now,
          revokeReason: RefreshTokenRevokeReason.password_change,
        },
      });

      await tx.refreshToken.create({
        data: {
          userId,
          tokenHash: newTokenHash,
          expiresAt: newExpiresAt,
        },
      });
    });

    const accessToken = await this.signAccessToken(profile.id, profile.email);
    return {
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: this.accessTtlSeconds,
      user: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        createdAt: profile.createdAt,
      },
    };
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto): Promise<void> {
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });

    if (!profile) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'User not found',
      );
    }

    const passwordMatches = await verifyPassword(
      dto.password,
      profile.passwordHash,
    );
    if (!passwordMatches) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid password',
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.profile.delete({ where: { id: userId } });
      });
    } catch (error) {
      if (isNotFoundError(error)) {
        throw new ApiException(
          HttpStatus.UNAUTHORIZED,
          'UNAUTHORIZED',
          'User not found',
        );
      }
      throw error;
    }
  }

  async exportData(userId: string): Promise<ExportDataResponseDto> {
    const profile = await this.prisma.profile.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        coinBalance: true,
        streakFreezes: true,
        longestStreak: true,
        createdAt: true,
      },
    });

    if (!profile) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'User not found',
      );
    }

    const [
      habits,
      completions,
      coinTransactions,
      purchases,
      aiRecommendations,
      badges,
      streakFreezeUses,
    ] = await Promise.all([
      this.prisma.habit.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          title: true,
          description: true,
          frequency: true,
          reminderTime: true,
          isActive: true,
          createdAt: true,
        },
      }),
      this.prisma.habitCompletion.findMany({
        where: { userId },
        orderBy: { completionDate: 'asc' },
        select: {
          id: true,
          habitId: true,
          completionDate: true,
          createdAt: true,
        },
      }),
      this.prisma.coinTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          amount: true,
          type: true,
          habitId: true,
          rewardDate: true,
          shopItemId: true,
          createdAt: true,
        },
      }),
      this.prisma.userShopItem.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          itemId: true,
          pricePaid: true,
          equipped: true,
          createdAt: true,
        },
      }),
      this.prisma.aiRecommendation.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          goal: true,
          requestContext: true,
          suggestions: true,
          model: true,
          acceptedAt: true,
          createdAt: true,
        },
      }),
      this.prisma.userBadge.findMany({
        where: { userId },
        orderBy: { earnedAt: 'asc' },
        select: { id: true, badgeId: true, earnedAt: true, seenAt: true },
      }),
      this.prisma.streakFreezeUse.findMany({
        where: { userId },
        orderBy: { date: 'asc' },
        select: { id: true, date: true, createdAt: true },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      profile: {
        id: profile.id,
        email: profile.email,
        name: profile.name,
        coinBalance: profile.coinBalance,
        streakFreezes: profile.streakFreezes,
        longestStreak: profile.longestStreak,
        createdAt: profile.createdAt.toISOString(),
      },
      habits: habits.map((habit) => ({
        id: habit.id,
        title: habit.title,
        description: habit.description,
        frequency: habit.frequency,
        reminderTime: habit.reminderTime
          ? habit.reminderTime.toISOString().slice(11, 16)
          : null,
        isActive: habit.isActive,
        createdAt: habit.createdAt.toISOString(),
      })),
      completions: completions.map((completion) => ({
        id: completion.id,
        habitId: completion.habitId,
        completionDate: completion.completionDate.toISOString().slice(0, 10),
        createdAt: completion.createdAt.toISOString(),
      })),
      coinTransactions: coinTransactions.map((tx) => ({
        id: tx.id,
        amount: tx.amount,
        type: tx.type,
        habitId: tx.habitId,
        rewardDate: tx.rewardDate
          ? tx.rewardDate.toISOString().slice(0, 10)
          : null,
        shopItemId: tx.shopItemId,
        createdAt: tx.createdAt.toISOString(),
      })),
      purchases: purchases.map((purchase) => ({
        id: purchase.id,
        itemId: purchase.itemId,
        pricePaid: purchase.pricePaid,
        equipped: purchase.equipped,
        createdAt: purchase.createdAt.toISOString(),
      })),
      aiRecommendations: aiRecommendations.map((rec) => ({
        id: rec.id,
        goal: rec.goal,
        requestContext: rec.requestContext,
        suggestions: rec.suggestions,
        model: rec.model,
        acceptedAt: rec.acceptedAt ? rec.acceptedAt.toISOString() : null,
        createdAt: rec.createdAt.toISOString(),
      })),
      badges: badges.map((badge) => ({
        id: badge.id,
        badgeId: badge.badgeId,
        earnedAt: badge.earnedAt.toISOString(),
        seenAt: badge.seenAt ? badge.seenAt.toISOString() : null,
      })),
      streakFreezeUses: streakFreezeUses.map((use) => ({
        id: use.id,
        date: use.date.toISOString().slice(0, 10),
        createdAt: use.createdAt.toISOString(),
      })),
    };
  }

  async forgotPassword(
    dto: ForgotPasswordDto,
  ): Promise<ForgotPasswordResponseDto> {
    const smtpConfigured = this.mailService.isConfigured();
    if (!smtpConfigured && this.isProduction) {
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'PASSWORD_RESET_UNAVAILABLE',
        'Password reset is currently unavailable',
      );
    }

    const email = dto.email.trim().toLowerCase();
    const profile = await this.prisma.profile.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (!profile) {
      // Perform dummy work for response parity without revealing account existence.
      hashResetCode('00000000-0000-0000-0000-000000000000', '000000');
      return { sent: true };
    }

    const cooldownSince = new Date(Date.now() - RESET_CODE_COOLDOWN_MS);
    const recent = await this.prisma.passwordResetCode.findFirst({
      where: {
        userId: profile.id,
        createdAt: { gt: cooldownSince },
      },
      select: { id: true },
    });
    if (recent) {
      return { sent: true };
    }

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const codeHash = hashResetCode(profile.id, code);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MS);

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetCode.updateMany({
        where: { userId: profile.id, usedAt: null },
        data: { usedAt: now },
      });

      return tx.passwordResetCode.create({
        data: {
          userId: profile.id,
          codeHash,
          expiresAt,
        },
        select: { id: true },
      });
    });

    if (smtpConfigured) {
      try {
        await this.mailService.sendPasswordResetCode(profile.email, code);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Failed to send password reset code for user ${profile.id}: ${message}`,
        );
        try {
          await this.prisma.passwordResetCode.delete({
            where: { id: created.id },
          });
        } catch (deleteError) {
          const deleteMessage =
            deleteError instanceof Error
              ? deleteError.message
              : String(deleteError);
          this.logger.error(
            `Failed to roll back password reset code ${created.id} for user ${profile.id}: ${deleteMessage}`,
          );
        }
        throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          'PASSWORD_RESET_UNAVAILABLE',
          'Password reset is currently unavailable',
        );
      }
    } else if (!this.isProduction) {
      this.logger.warn(
        `[DEV] Password reset code for ${profile.email}: ${code}`,
      );
    }

    return { sent: true };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const email = dto.email.trim().toLowerCase();
    const profile = await this.prisma.profile.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!profile) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_RESET_CODE',
        'Invalid or expired reset code',
      );
    }

    const now = new Date();
    const latest = await this.prisma.passwordResetCode.findFirst({
      where: { userId: profile.id, usedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (
      !latest ||
      latest.expiresAt <= now ||
      latest.attempts >= MAX_RESET_ATTEMPTS
    ) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_RESET_CODE',
        'Invalid or expired reset code',
      );
    }

    if (!verifyResetCode(profile.id, dto.code, latest.codeHash)) {
      const nextAttempts = latest.attempts + 1;
      await this.prisma.passwordResetCode.update({
        where: { id: latest.id },
        data: {
          attempts: { increment: 1 },
          ...(nextAttempts >= MAX_RESET_ATTEMPTS ? { usedAt: now } : {}),
        },
      });
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_RESET_CODE',
        'Invalid or expired reset code',
      );
    }

    const newPasswordHash = await hashPassword(dto.newPassword);

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetCode.updateMany({
        where: {
          id: latest.id,
          usedAt: null,
          attempts: { lt: MAX_RESET_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count === 0) {
        return false;
      }

      await tx.profile.update({
        where: { id: profile.id },
        data: { passwordHash: newPasswordHash },
      });

      await tx.refreshToken.updateMany({
        where: { userId: profile.id, revokedAt: null },
        data: {
          revokedAt: now,
          revokeReason: RefreshTokenRevokeReason.reset,
        },
      });

      return true;
    });

    if (!updated) {
      throw new ApiException(
        HttpStatus.BAD_REQUEST,
        'INVALID_RESET_CODE',
        'Invalid or expired reset code',
      );
    }
  }

  private async cleanupStaleRefreshTokens(
    userId: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    const cutoff = new Date(
      Date.now() - REFRESH_TOKEN_RETENTION_DAYS * MS_PER_DAY,
    );
    await client.refreshToken.deleteMany({
      where: {
        userId,
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
      },
    });
  }

  private async issueTokenPair(
    userId: string,
    email: string,
  ): Promise<RefreshResponseDto> {
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);
    const expiresAt = new Date(Date.now() + this.refreshTtlDays * MS_PER_DAY);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    const accessToken = await this.signAccessToken(userId, email);
    return {
      accessToken,
      refreshToken,
      expiresIn: this.accessTtlSeconds,
    };
  }

  private signAccessToken(userId: string, email: string): Promise<string> {
    return this.jwtService.signAsync(
      { sub: userId, email },
      { algorithm: 'HS256', expiresIn: this.accessTtlSeconds },
    );
  }
}
