const TTL_PATTERN = /^(\d+)\s*(s|m|h|d)?$/i;

const UNIT_MULTIPLIERS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

/**
 * Parses a duration string like `15m`, `900s`, `1h`, `7d`, or `900` into whole seconds.
 */
export function parseTtlToSeconds(raw: string, fallbackSeconds = 900): number {
  const trimmed = raw.trim();
  const match = TTL_PATTERN.exec(trimmed);
  if (!match) {
    return fallbackSeconds;
  }
  const amount = Number.parseInt(match[1], 10);
  const unit = (match[2] ?? 's').toLowerCase();
  const multiplier = UNIT_MULTIPLIERS[unit];
  if (!Number.isFinite(amount) || amount <= 0 || !multiplier) {
    return fallbackSeconds;
  }
  return amount * multiplier;
}
