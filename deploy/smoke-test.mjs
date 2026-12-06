#!/usr/bin/env node
/**
 * Zero-dependency end-to-end API smoke test for HabitPaw backend (Node 20+).
 *
 * Usage:
 *   node deploy/smoke-test.mjs https://habitpaw.harmony.engineer/api
 *   HABITPAW_API_URL=http://127.0.0.1:3001/api node deploy/smoke-test.mjs
 *   node deploy/smoke-test.mjs http://127.0.0.1:3001/api --keep
 */

import { randomBytes } from 'node:crypto';

const REQUEST_TIMEOUT_MS = 15_000;

function parseArgs(argv) {
  let rawUrl = '';
  let keep = false;

  for (const arg of argv) {
    if (arg === '--keep') {
      keep = true;
    } else if (arg === '-h' || arg === '--help') {
      console.log(
        'Usage: node deploy/smoke-test.mjs <api-base-url> [--keep]\n' +
          'Falls back to HABITPAW_API_URL if <api-base-url> is omitted.',
      );
      process.exit(0);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag: ${arg}`);
    } else if (!rawUrl) {
      rawUrl = arg;
    } else {
      throw new Error(`Unexpected argument: ${arg}`);
    }
  }

  const resolved = (rawUrl || process.env.HABITPAW_API_URL || '').trim();
  if (!resolved) {
    throw new Error(
      'API base URL is required (pass as first argument or set HABITPAW_API_URL).',
    );
  }

  let parsed;
  try {
    parsed = new URL(resolved);
  } catch {
    throw new Error(`Invalid API base URL: ${resolved}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  return {
    baseUrl: resolved.replace(/\/+$/, ''),
    keep,
  };
}

function generateStrongPassword() {
  return `HpSmk!${randomBytes(12).toString('base64url')}9a`;
}

function formatFetchError(err) {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause;
  if (cause && typeof cause === 'object') {
    const code = 'code' in cause ? cause.code : undefined;
    const msg = 'message' in cause ? cause.message : undefined;
    if (code && msg) return `${code}: ${msg}`;
    if (code) return String(code);
    if (msg) return String(msg);
  }
  return err.message;
}

async function apiFetch(baseUrl, path, options = {}) {
  const { method = 'GET', token, headers = {}, body } = options;
  const reqHeaders = {
    Accept: 'application/json',
    ...headers,
  };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new Error(
      `Network error on ${method} ${path}: ${formatFetchError(err)}`,
    );
  }

  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  return { status: response.status, json, text };
}

function assertStatus(res, expected, context) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  if (!allowed.includes(res.status)) {
    const detail =
      res.json && typeof res.json === 'object' && res.json.message
        ? `${res.json.code ?? 'ERROR'}: ${res.json.message}`
        : res.text.slice(0, 200) || `HTTP ${res.status}`;
    throw new Error(
      `${context} expected HTTP ${allowed.join('/')}, got ${res.status} (${detail})`,
    );
  }
}

async function main() {
  let config;
  try {
    config = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`✗ config: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const { baseUrl, keep } = config;
  const tzHeaders = { 'X-Timezone': 'Europe/Istanbul' };
  const email = `smoke+${Date.now()}-${randomBytes(3).toString('hex')}@habitpaw.test`;
  const password = generateStrongPassword();

  let registered = false;
  let accountDeleted = false;
  let accessToken = '';
  let refreshToken = '';
  let habitId = '';

  const runStep = async (label, fn) => {
    const start = Date.now();
    try {
      const suffix = await fn();
      const elapsed = Date.now() - start;
      const extra = suffix ? ` (${suffix})` : '';
      console.log(`✓ ${label}${extra} (${elapsed}ms)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`✗ ${label}: ${msg}`);
      throw err;
    }
  };

  try {
    await runStep('health', async () => {
      const res = await apiFetch(baseUrl, '/health');
      assertStatus(res, 200, 'GET /health');
      if (res.json?.status !== 'ok' || res.json?.db !== 'up') {
        throw new Error(`Unexpected health payload: ${res.text}`);
      }
    });

    await runStep('auth/register', async () => {
      const res = await apiFetch(baseUrl, '/auth/register', {
        method: 'POST',
        body: { email, password, name: 'Smoke Test' },
      });
      assertStatus(res, 201, 'POST /auth/register');
      if (!res.json?.accessToken || !res.json?.refreshToken) {
        throw new Error('Missing tokens in register response');
      }
      accessToken = res.json.accessToken;
      refreshToken = res.json.refreshToken;
      registered = true;
    });

    await runStep('auth/me', async () => {
      const meRes = await apiFetch(baseUrl, '/auth/me', { token: accessToken });
      assertStatus(meRes, 200, 'GET /auth/me');
      if (meRes.json?.email !== email) {
        throw new Error(`Unexpected profile email: ${meRes.json?.email}`);
      }

      const patchRes = await apiFetch(baseUrl, '/auth/me', {
        method: 'PATCH',
        token: accessToken,
        body: { displayName: 'Smoke Updated' },
      });
      assertStatus(patchRes, 200, 'PATCH /auth/me');
      if (patchRes.json?.name !== 'Smoke Updated') {
        throw new Error(`Display name was not updated: ${patchRes.json?.name}`);
      }
    });

    await runStep('habits/create-and-today', async () => {
      const createRes = await apiFetch(baseUrl, '/habits', {
        method: 'POST',
        token: accessToken,
        headers: tzHeaders,
        body: { title: 'Smoke Daily Habit', frequency: 'daily' },
      });
      assertStatus(createRes, 201, 'POST /habits');
      if (!createRes.json?.id) {
        throw new Error('Created habit missing id');
      }
      habitId = createRes.json.id;

      const todayRes = await apiFetch(baseUrl, '/habits/today', {
        token: accessToken,
        headers: tzHeaders,
      });
      assertStatus(todayRes, 200, 'GET /habits/today');
      if (
        !Array.isArray(todayRes.json) ||
        !todayRes.json.some((h) => h.id === habitId)
      ) {
        throw new Error('Created daily habit missing from GET /habits/today');
      }
    });

    let coinBalance = 0;
    await runStep('habits/complete-reward-coins', async () => {
      const completeRes = await apiFetch(
        baseUrl,
        `/habits/${habitId}/complete`,
        {
          method: 'POST',
          token: accessToken,
          headers: tzHeaders,
        },
      );
      assertStatus(completeRes, [200, 201], 'POST /habits/:id/complete');

      const rewardRes = await apiFetch(
        baseUrl,
        `/habits/${habitId}/claim-reward`,
        {
          method: 'POST',
          token: accessToken,
          headers: tzHeaders,
        },
      );
      assertStatus(rewardRes, 200, 'POST /habits/:id/claim-reward');

      const coinsRes = await apiFetch(baseUrl, '/coins', {
        token: accessToken,
      });
      assertStatus(coinsRes, 200, 'GET /coins');
      if (
        typeof coinsRes.json?.balance !== 'number' ||
        coinsRes.json.balance <= 0
      ) {
        throw new Error(`Expected coin balance > 0, got ${coinsRes.json?.balance}`);
      }
      coinBalance = coinsRes.json.balance;
    });

    await runStep('shop/purchase-and-equip', async () => {
      const itemsRes = await apiFetch(baseUrl, '/shop/items', {
        token: accessToken,
      });
      assertStatus(itemsRes, 200, 'GET /shop/items');
      const items = Array.isArray(itemsRes.json?.items)
        ? itemsRes.json.items
        : [];
      const affordable = items
        .filter((item) => !item.owned && item.price <= coinBalance)
        .sort((a, b) => a.price - b.price);

      if (affordable.length === 0) {
        return 'atlandı: bakiye yetersiz';
      }

      const target = affordable[0];
      const buyRes = await apiFetch(baseUrl, `/shop/items/${target.id}/purchase`, {
        method: 'POST',
        token: accessToken,
      });
      assertStatus(buyRes, 200, 'POST /shop/items/:id/purchase');

      const equipRes = await apiFetch(baseUrl, '/shop/equipped', {
        method: 'PUT',
        token: accessToken,
        body: { itemId: target.id },
      });
      assertStatus(equipRes, 200, 'PUT /shop/equipped');
      const equipped = equipRes.json?.items?.find((i) => i.id === target.id);
      if (!equipped?.equipped) {
        throw new Error(`Item ${target.id} not marked equipped`);
      }
      return `satın alındı: ${target.id}`;
    });

    await runStep('progress-and-streak', async () => {
      const progressRes = await apiFetch(baseUrl, '/progress?range=week', {
        token: accessToken,
        headers: tzHeaders,
      });
      assertStatus(progressRes, 200, 'GET /progress');
      if (
        progressRes.json?.timeZone !== 'Europe/Istanbul' ||
        !Array.isArray(progressRes.json?.points)
      ) {
        throw new Error('Unexpected GET /progress response shape');
      }

      const streakRes = await apiFetch(
        baseUrl,
        `/habits/${habitId}/streak`,
        {
          token: accessToken,
          headers: tzHeaders,
        },
      );
      assertStatus(streakRes, 200, 'GET /habits/:id/streak');
      if (
        streakRes.json?.habitId !== habitId ||
        typeof streakRes.json?.currentStreak !== 'number'
      ) {
        throw new Error('Unexpected GET /habits/:id/streak response');
      }
    });

    await runStep('auth/refresh-rotation', async () => {
      const oldRefresh = refreshToken;
      const rotRes = await apiFetch(baseUrl, '/auth/refresh', {
        method: 'POST',
        body: { refreshToken: oldRefresh },
      });
      assertStatus(rotRes, 200, 'POST /auth/refresh');
      if (!rotRes.json?.accessToken || !rotRes.json?.refreshToken) {
        throw new Error('Missing rotated tokens');
      }

      const reuseRes = await apiFetch(baseUrl, '/auth/refresh', {
        method: 'POST',
        body: { refreshToken: oldRefresh },
      });
      assertStatus(reuseRes, 401, 'POST /auth/refresh (reuse check)');

      // Re-login after reuse detection so remaining steps have an active session.
      const loginRes = await apiFetch(baseUrl, '/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      assertStatus(loginRes, 200, 'POST /auth/login (post-rotation)');
      accessToken = loginRes.json.accessToken;
      refreshToken = loginRes.json.refreshToken;
    });

    await runStep('auth/forgot-password', async () => {
      const res = await apiFetch(baseUrl, '/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      if (res.status === 202) {
        return '202';
      }
      if (
        res.status === 503 &&
        res.json?.code === 'PASSWORD_RESET_UNAVAILABLE'
      ) {
        return '503 PASSWORD_RESET_UNAVAILABLE';
      }
      assertStatus(res, [202, 503], 'POST /auth/forgot-password');
      return String(res.status);
    });

    await runStep('auth/me/export', async () => {
      const res = await apiFetch(baseUrl, '/auth/me/export', {
        token: accessToken,
      });
      assertStatus(res, 200, 'GET /auth/me/export');
      const serialized = JSON.stringify(res.json);
      if (!serialized.includes('Smoke Daily Habit')) {
        throw new Error('Export payload missing created habit');
      }
      if (serialized.includes('passwordHash')) {
        throw new Error('Export payload leaked passwordHash');
      }
    });

    if (keep) {
      console.log(`✓ auth/delete-me (atlandı: --keep, e-posta: ${email}) (0ms)`);
    } else {
      await runStep('auth/delete-me', async () => {
        const delRes = await apiFetch(baseUrl, '/auth/me', {
          method: 'DELETE',
          token: accessToken,
          body: { password },
        });
        assertStatus(delRes, 204, 'DELETE /auth/me');
        accountDeleted = true;

        const loginRes = await apiFetch(baseUrl, '/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        assertStatus(loginRes, 401, 'POST /auth/login (after delete)');
      });
    }
  } catch {
    if (registered && !accountDeleted && !keep) {
      try {
        if (!accessToken) {
          const loginRes = await apiFetch(baseUrl, '/auth/login', {
            method: 'POST',
            body: { email, password },
          });
          if (loginRes.status === 200 && loginRes.json?.accessToken) {
            accessToken = loginRes.json.accessToken;
          }
        }
        if (accessToken) {
          const cleanupRes = await apiFetch(baseUrl, '/auth/me', {
            method: 'DELETE',
            token: accessToken,
            body: { password },
          });
          if (cleanupRes.status === 204) {
            console.error('ℹ Test hesabı hata sonrası temizlendi.');
          }
        }
      } catch {
        console.error('ℹ Hata sonrası test hesabı temizlenemedi.');
      }
    }
    process.exit(1);
  }
}

void main();
