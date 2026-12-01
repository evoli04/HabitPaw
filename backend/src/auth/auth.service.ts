import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ApiException } from '../common/exceptions/api.exception';
import {
  AuthResponseDto,
  MeResponseDto,
  RefreshResponseDto,
} from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';
import { parseTtlToSeconds } from './jwt-ttl.util';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  verifyPassword,
} from './password.util';

const REFRESH_TOKEN_BYTES = 32;
const MS_PER_DAY = 86_400_000;
const REFRESH_TOKEN_RETENTION_DAYS = 7;

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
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

@Injectable()
export class AuthService {
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    const rawAccessTtl = configService.get<string>('JWT_ACCESS_TTL', '15m');
    this.accessTtlSeconds = parseTtlToSeconds(rawAccessTtl, 900);
    this.refreshTtlDays = configService.get<number>('JWT_REFRESH_TTL_DAYS', 30);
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
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid email or password',
      );
    }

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
      await this.prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSED',
        'Refresh token has already been used',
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
        data: { revokedAt: now },
      });

      if (revoked.count === 0) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: now },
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
      data: { revokedAt: new Date() },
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
