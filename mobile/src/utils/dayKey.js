/**
 * Identifies "today" on this device: it changes at midnight and when the time zone changes.
 * The zone name is included because after a change on Android, Intl reports it before Date does.
 */
export function getDayKey(date = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}|${timeZone}`;
}
