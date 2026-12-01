import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MailModule } from '../mail/mail.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthThrottlerGuard } from './guards/auth-throttler.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { LoginAttemptGuard } from './guards/login-attempt.guard';
import { parseTtlToSeconds } from './jwt-ttl.util';
import { LoginAttemptTracker } from './login-attempt.tracker';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    MailModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: parseTtlToSeconds(
            config.get<string>('JWT_ACCESS_TTL', '15m'),
            900,
          ),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    AuthThrottlerGuard,
    LoginAttemptTracker,
    LoginAttemptGuard,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
  exports: [PassportModule, JwtModule, AuthService],
})
export class AuthModule {}
