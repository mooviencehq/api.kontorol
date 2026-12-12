/**
 * Calendar-day boundaries in a business's time zone. The API server runs in
 * UTC, so `setHours(0)` would start "today" at 1am in Lagos.
 */
function zoneOffsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** Local calendar date (YYYY-MM-DD) of `at` in `timeZone`. */
export function localDate(at: Date = new Date(), timeZone = 'Africa/Lagos'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** UTC instants for the start and end (exclusive) of the local day containing `at`. */
export function dayBounds(at: Date = new Date(), timeZone = 'Africa/Lagos'): { start: Date; end: Date; date: string } {
  const date = localDate(at, timeZone);
  const [y, m, d] = date.split('-').map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  const start = new Date(midnightUtc - zoneOffsetMinutes(timeZone, new Date(midnightUtc)) * 60000);
  const nextUtc = Date.UTC(y, m - 1, d + 1);
  const end = new Date(nextUtc - zoneOffsetMinutes(timeZone, new Date(nextUtc)) * 60000);
  return { start, end, date };
}

/**
 * Inclusive date-range filter: a `to` given as a bare date (YYYY-MM-DD) means
 * the whole of that day, so it is moved to the start of the following day.
 */
export function rangeEnd(to: string | Date): Date {
  if (typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to.trim())) {
    const end = new Date(`${to.trim()}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    end.setUTCMilliseconds(-1);
    return end;
  }
  return new Date(to);
}
