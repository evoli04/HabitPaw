import { resolveTimezone } from './timezone.decorator';

describe('resolveTimezone', () => {
  it('returns valid IANA timezones as-is and normalizes utc to UTC', () => {
    expect(resolveTimezone({ 'x-timezone': 'Europe/Istanbul' })).toBe(
      'Europe/Istanbul',
    );
    expect(resolveTimezone({ 'x-timezone': ' America/New_York ' })).toBe(
      'America/New_York',
    );
    expect(resolveTimezone({ 'x-timezone': 'utc' })).toBe('UTC');
  });

  it('falls back to UTC when header is missing, array, empty, or invalid', () => {
    expect(resolveTimezone({})).toBe('UTC');
    expect(resolveTimezone({ 'x-timezone': '' })).toBe('UTC');
    expect(resolveTimezone({ 'x-timezone': '   ' })).toBe('UTC');
    expect(resolveTimezone({ 'x-timezone': ['Europe/Istanbul'] })).toBe('UTC');
    expect(resolveTimezone({ 'x-timezone': 'Mars/Olympus' })).toBe('UTC');
    expect(resolveTimezone({ 'x-timezone': 'UTC+3' })).toBe('UTC');
  });
});
