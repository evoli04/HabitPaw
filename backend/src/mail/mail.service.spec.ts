import { Logger } from '@nestjs/common';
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

  it('defaults SMTP_PORT to 465 when SMTP_SECURE=true and 587 otherwise, preserving explicit port', () => {
    createTransportMock.mockReturnValue({ sendMail: jest.fn() });

    new MailService(
      makeConfig({
        SMTP_HOST: 'smtp.example.com',
        SMTP_SECURE: true,
        MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      }),
    );
    expect(createTransportMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ port: 465, secure: true }),
    );

    new MailService(
      makeConfig({
        SMTP_HOST: 'smtp.example.com',
        SMTP_SECURE: false,
        MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      }),
    );
    expect(createTransportMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ port: 587, secure: false }),
    );

    new MailService(
      makeConfig({
        SMTP_HOST: 'smtp.example.com',
        MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      }),
    );
    expect(createTransportMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ port: 587, secure: false }),
    );

    new MailService(
      makeConfig({
        SMTP_HOST: 'smtp.example.com',
        SMTP_SECURE: true,
        SMTP_PORT: 2465,
        MAIL_FROM: 'HabitPaw <no-reply@example.com>',
      }),
    );
    expect(createTransportMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ port: 2465, secure: true }),
    );
  });

  it.each([
    { SMTP_SECURE: true, SMTP_PORT: 587 },
    { SMTP_SECURE: true, SMTP_PORT: 25 },
    { SMTP_SECURE: true, SMTP_PORT: 2587 },
    { SMTP_SECURE: false, SMTP_PORT: 465 },
    { SMTP_SECURE: false, SMTP_PORT: 2465 },
  ])(
    'logs Logger.warn on mismatched SMTP_SECURE=$SMTP_SECURE and SMTP_PORT=$SMTP_PORT when configured',
    ({ SMTP_SECURE, SMTP_PORT }) => {
      createTransportMock.mockReturnValue({ sendMail: jest.fn() });
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      new MailService(
        makeConfig({
          SMTP_HOST: 'smtp.example.com',
          SMTP_SECURE,
          SMTP_PORT,
          MAIL_FROM: 'HabitPaw <no-reply@example.com>',
        }),
      );

      expect(warnSpy).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    },
  );

  it.each([
    { SMTP_SECURE: true, SMTP_PORT: 465 },
    { SMTP_SECURE: true, SMTP_PORT: 2465 },
    { SMTP_SECURE: false, SMTP_PORT: 587 },
    { SMTP_SECURE: false, SMTP_PORT: 25 },
    { SMTP_SECURE: false, SMTP_PORT: 2587 },
  ])(
    'does not warn on compatible SMTP_SECURE=$SMTP_SECURE and SMTP_PORT=$SMTP_PORT',
    ({ SMTP_SECURE, SMTP_PORT }) => {
      createTransportMock.mockReturnValue({ sendMail: jest.fn() });
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      new MailService(
        makeConfig({
          SMTP_HOST: 'smtp.example.com',
          SMTP_SECURE,
          SMTP_PORT,
          MAIL_FROM: 'HabitPaw <no-reply@example.com>',
        }),
      );

      expect(warnSpy).not.toHaveBeenCalled();
      warnSpy.mockRestore();
    },
  );
});
