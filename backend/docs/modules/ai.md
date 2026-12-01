# Module: ai

`src/ai/` — Bring Your Own Key (BYOK) multi-provider habit suggestions. The server holds **no** LLM API keys: clients send their chosen provider and API key per request via headers.

## Routes

Base path `/api/ai`. All routes require `Authorization: Bearer <accessToken>`.

| Method | Path | LLM headers required? | Notes |
|---|---|---|---|
| `POST` | `/api/ai/habit-suggestions` | yes | generates suggestions, stores an `AiRecommendation` (`model` = `"<provider>:<model>"`), returns `{ recommendationId, model, suggestions[] }` |
| `POST` | `/api/ai/habit-suggestions/:id/accept` | no | idempotently creates habits from selected suggestion indexes (at most `MAX_SUGGESTIONS`, guarded by `AiRecommendation.acceptedAt`) |
| `POST` | `/api/ai/test-connection` | yes | minimal ping call → `{ ok: true, provider, model, latencyMs }` |

## BYOK headers

- `X-LLM-Provider`: `gemini` \| `openai` \| `anthropic` \| `openai-compatible`
- `X-LLM-Api-Key`: 8..512 chars (never persisted, never logged, never echoed in errors)
- `X-LLM-Model`: optional for `gemini` / `anthropic`, required for `openai` and `openai-compatible`
- `X-LLM-Base-Url`: required for `openai-compatible` only (validated by an SSRF guard rejecting non-HTTPS and private/loopback/link-local/special IPv4 & IPv6 IPs, plus connect-time DNS rebinding checks via `undici` `Agent` + `connect.lookup` on OpenAI/Anthropic clients unless `LLM_ALLOW_PRIVATE_BASE_URL=true` in dev)

## Error handling & rate limiting

- Provider/key issues **never** return `401` (mobile treats `401` as an expired session). Invalid keys map to `422 LLM_INVALID_API_KEY`, missing/invalid headers to `400 LLM_CONFIG_MISSING` / `LLM_CONFIG_INVALID` / `LLM_BASE_URL_FORBIDDEN`, timeouts to `504 LLM_TIMEOUT`, provider rate limits to `429 LLM_RATE_LIMITED`, and server throttling to `429 THROTTLED`.
- Outbound calls respect `LLM_TIMEOUT_MS` (default `35000` ms) and `AiThrottlerGuard` (`AI_THROTTLE_LIMIT` / `AI_THROTTLE_TTL_MS`, keyed by `user.id` when authenticated and IP otherwise). The `ai` throttler is registered once in `AppModule` (never in `AiModule`) and only `AiThrottlerGuard` enforces it; the global guard skips it, so other routes use the `default` 120/min limit.
