import { getLocalWeekday, toIsoDate, toLocalDateOnly } from './habit-schedule';

describe('habit-schedule timezone helpers', () => {
  it('maps 2026-12-01T22:30:00Z + Europe/Istanbul to local day 2026-12-02 (Wednesday)', () => {
    const instant = new Date('2026-12-01T22:30:00.000Z');
    const localDay = toLocalDateOnly(instant, 'Europe/Istanbul');

    expect(toIsoDate(localDay)).toBe('2026-12-02');
    expect(localDay.toISOString()).toBe('2026-12-02T00:00:00.000Z');
    expect(getLocalWeekday(instant, 'Europe/Istanbul')).toBe(3);
  });

  it('handles America/New_York day boundary backwards across UTC midnight', () => {
    // 2026-12-02 03:30 UTC is 2026-12-01 22:30 in New York (EST, UTC-5) -> Tuesday
    const winterBoundary = new Date('2026-12-02T03:30:00.000Z');
    expect(toIsoDate(toLocalDateOnly(winterBoundary, 'America/New_York'))).toBe(
      '2026-12-01',
    );
    expect(getLocalWeekday(winterBoundary, 'America/New_York')).toBe(2);

    // 2026-07-05 03:30 UTC is 2026-07-04 23:30 in New York (EDT, UTC-4) -> Saturday
    const summerBoundary = new Date('2026-07-05T03:30:00.000Z');
    expect(toIsoDate(toLocalDateOnly(summerBoundary, 'America/New_York'))).toBe(
      '2026-07-04',
    );
    expect(getLocalWeekday(summerBoundary, 'America/New_York')).toBe(6);
  });

  it('falls back to UTC when timezone is invalid', () => {
    const instant = new Date('2026-12-01T22:30:00.000Z');
    expect(toIsoDate(toLocalDateOnly(instant, 'Invalid/Timezone'))).toBe(
      '2026-12-01',
    );
    expect(getLocalWeekday(instant, 'Invalid/Timezone')).toBe(2);
  });
});
