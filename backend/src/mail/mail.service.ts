import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

const IMPLICIT_TLS_PORTS = new Set([465, 2465]);
const STARTTLS_OR_PLAIN_PORTS = new Set([25, 587, 2587]);

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly smtpHost: string;
  private readonly smtpPort: number;
  private readonly smtpSecure: boolean;
  private readonly smtpUser: string;
  private readonly smtpPass: string;
  private readonly mailFrom: string;
  private readonly transporter: Transporter | null;

  constructor(configService: ConfigService) {
    this.smtpHost = configService.get<string>('SMTP_HOST', '').trim();
    this.smtpSecure = configService.get<boolean>('SMTP_SECURE', false);
    const defaultSmtpPort = this.smtpSecure ? 465 : 587;
    this.smtpPort = configService.get<number>('SMTP_PORT') ?? defaultSmtpPort;
    this.smtpUser = configService.get<string>('SMTP_USER', '').trim();
    this.smtpPass = configService.get<string>('SMTP_PASS', '');
    this.mailFrom = configService.get<string>('MAIL_FROM', '').trim();

    if (this.isConfigured()) {
      this.warnOnMismatchedSmtpConfig();
      this.transporter = nodemailer.createTransport({
        host: this.smtpHost,
        port: this.smtpPort,
        secure: this.smtpSecure,
        ...(this.smtpUser && this.smtpPass
          ? { auth: { user: this.smtpUser, pass: this.smtpPass } }
          : {}),
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    } else {
      this.transporter = null;
    }
  }

  private warnOnMismatchedSmtpConfig(): void {
    if (this.smtpSecure && STARTTLS_OR_PLAIN_PORTS.has(this.smtpPort)) {
      this.logger.warn(
        `SMTP configuration mismatch: SMTP_SECURE=true with SMTP_PORT=${this.smtpPort} (expected 465 for implicit TLS, or set SMTP_SECURE=false for STARTTLS)`,
      );
    } else if (!this.smtpSecure && IMPLICIT_TLS_PORTS.has(this.smtpPort)) {
      this.logger.warn(
        `SMTP configuration mismatch: SMTP_SECURE=false with SMTP_PORT=${this.smtpPort} (expected SMTP_SECURE=true for implicit TLS on port ${this.smtpPort})`,
      );
    }
  }

  isConfigured(): boolean {
    return this.smtpHost.length > 0 && this.mailFrom.length > 0;
  }

  async sendPasswordResetCode(to: string, code: string): Promise<void> {
    if (!this.transporter || !this.mailFrom) {
      throw new Error('SMTP transport is not configured');
    }

    const safeCode = code.replace(/[^0-9]/g, '');
    const text = `HabitPaw şifre sıfırlama kodun: ${safeCode} — 15 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin.`;
    const html = [
      '<div style="font-family:sans-serif;line-height:1.5;color:#1f2937">',
      `<p>HabitPaw şifre sıfırlama kodun: <strong>${safeCode}</strong> — 15 dakika geçerli.</p>`,
      '<p>Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin.</p>',
      '</div>',
    ].join('');

    await this.transporter.sendMail({
      from: this.mailFrom,
      to,
      subject: 'HabitPaw Şifre Sıfırlama Kodu',
      text,
      html,
    });
  }
}
