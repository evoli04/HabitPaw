# Deployment

HabitPaw backend runs self-hosted on Ubuntu 22.04 with local PostgreSQL 14, Node 22, PM2, and Caddy.

## Production layout

- **App directory:** `/home/ubuntu/HabitPaw/backend` (`dist/`, `package.json`, `package-lock.json`, `prisma/`, `.env` `chmod 600`, `node_modules/`).
- **Database:** Local PostgreSQL 14 on `127.0.0.1:5432` (role `habitpaw`, database `habitpaw`, `connection_limit=5`).
- **Process manager:** PM2 (`habitpaw-backend`, `fork` mode, `instances: 1`, `cwd: /home/ubuntu/HabitPaw/backend`, script `dist/main.js`). Single instance keeps memory low and preserves in-memory rate-limit counters.
- **Reverse proxy:** Caddy forwards external HTTP(S) traffic to `127.0.0.1:3002`. `main.ts` enables `trust proxy = 'loopback'` so `req.ip` reflects the real client IP for auth throttling.
- **Secrets:** Only `DATABASE_URL` and `JWT_SECRET` (min 32 chars) are generated on the server and stored in `backend/.env`. No external auth provider or server-side LLM API key is required (AI uses BYOK headers from the mobile client).

## Build & release steps

1. Build locally or in CI (`npm ci && npx prisma generate && npm run build`) and sync `dist/`, `package.json`, `package-lock.json`, and `prisma/` to the server.
2. On the server (in `/home/ubuntu/HabitPaw/backend`):
   ```bash
   npm ci --omit=dev
   npx prisma generate
   npx prisma migrate deploy
   ```
   (`prisma` is pinned in `dependencies` so `npx prisma generate` and `migrate deploy` work under `--omit=dev`.)
3. Ensure `backend/.env` sets `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT=3002`, `SWAGGER_ENABLED=false`, `PERF_LOG=false`, `DATABASE_URL`, and `JWT_SECRET`.
4. Reload PM2 (`pm2 startOrReload ecosystem.config.cjs`) and verify `GET /api/health` returns `{"status":"ok"}`.
