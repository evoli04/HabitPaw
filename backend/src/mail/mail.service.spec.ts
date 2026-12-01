import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: jest.fn((key: string, defaultValue?: unknown) =>
      key in values ? values[key] : defaultValue,
    ),
  } as unknown as ConfigService;
}

describe('MailService', () => {
  const createTransportMock = nodemailer.createTransport as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports isConfigured()=false when SMTP_HOST or MAIL_FROM is missing', () => {
    const service = new MailService(makeConfig({}));
    expect(service.isConfigured()).toBe(false);
    expect(createTransportMock).not.toHaveBeenCalled();
  });

  it('configures transporter and sends Turkish plain-text and HTML reset code email', async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'msg-1' });
    createTransportMock.mockReturnValue({ sendMail });

    const service = new MailService(
      makeConfig({
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: 587,
        SMTP_SECURE: false,
        SMTP_USER: 'mailer',
        SMTP_PASS: 'super-secret-smtp-pass',
        MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      }),
    );

    expect(service.isConfigured()).toBe(true);
    await service.sendPasswordResetCode('ada@example.com', '123456');

    expect(sendMail).toHaveBeenCalledWith({
      from: 'HabitPaw <no-reply@example.com>',
      to: 'ada@example.com',
      subject: 'HabitPaw Şifre Sıfırlama Kodu',
      text: 'HabitPaw şifre sıfırlama kodun: 123456 — 15 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin.',
      html: expect.stringContaining('<strong>123456</strong>') as string,
    });
  });
});
