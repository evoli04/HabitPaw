# Module: mail

`src/mail/` — SMTP mail delivery via `nodemailer` for transactional account emails (6-digit password reset codes).

## Files

| File | Role |
|---|---|
| `mail.module.ts` | provides and exports `MailService` |
| `mail.service.ts` | creates a `nodemailer` transporter when `SMTP_HOST` and `MAIL_FROM` are configured; exposes `isConfigured()` and `sendPasswordResetCode(to, code)` |

## Configuration

All SMTP env vars are optional in `src/config/env.validation.ts` (`MAIL_FROM` is required when `SMTP_HOST` is non-empty):

- `SMTP_HOST`
- `SMTP_PORT` (default `587`)
- `SMTP_SECURE` (default `false`)
- `SMTP_USER`
- `SMTP_PASS`
- `MAIL_FROM`

## Security & behavior

- When SMTP is not configured:
  - In `NODE_ENV=production`, `POST /api/auth/forgot-password` returns `503 PASSWORD_RESET_UNAVAILABLE`.
  - In non-production (`development` / `test`), `AuthService` logs the generated 6-digit code via `Logger.warn` and returns `202 { sent: true }`.
- `SMTP_PASS` and production reset codes are never written to logs.
