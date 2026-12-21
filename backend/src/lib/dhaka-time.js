import { BadRequestException } from '@nestjs/common';

// Asia/Dhaka is UTC+6 all year (no daylight saving), so a Dhaka calendar day
// starts at 18:00 UTC on the previous day. All period boundaries below are
// half-open ranges: [start, end).

const DHAKA_OFFSET_HOURS = 6;

const pad = (n) => String(n).padStart(2, '0');

// "YYYY-MM-DD" of the given instant as seen in Dhaka.
export function dhakaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export const dhakaToday = () => dhakaDateKey(new Date());
export const dhakaCurrentMonth = () => dhakaToday().slice(0, 7);

export function parseDateKey(value, field = 'date') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException(`${field} must be in YYYY-MM-DD format`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new BadRequestException(`${field} is not a real calendar date`);
  }
  return { y, m, d };
}

export function parseMonthKey(value, field = 'month') {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new BadRequestException(`${field} must be in YYYY-MM format`);
  }
  const [y, m] = value.split('-').map(Number);
  return { y, m };
}

// Instant at Dhaka midnight that starts the given calendar day.
export function dhakaDayStart(key) {
  const { y, m, d } = parseDateKey(key);
  return new Date(Date.UTC(y, m - 1, d, -DHAKA_OFFSET_HOURS));
}

// Noon in Dhaka on the given day: a stable instant for date-only entries.
export function dhakaNoon(key) {
  const { y, m, d } = parseDateKey(key);
  return new Date(Date.UTC(y, m - 1, d, 12 - DHAKA_OFFSET_HOURS));
}

export function addDaysKey(key, days) {
  const { y, m, d } = parseDateKey(key);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function dayRangeDhaka(key) {
  return { start: dhakaDayStart(key), end: dhakaDayStart(addDaysKey(key, 1)) };
}

export function monthRangeDhaka(monthKey) {
  const { y, m } = parseMonthKey(monthKey);
  return {
    start: new Date(Date.UTC(y, m - 1, 1, -DHAKA_OFFSET_HOURS)),
    end: new Date(Date.UTC(y, m, 1, -DHAKA_OFFSET_HOURS)),
    startKey: `${y}-${pad(m)}-01`,
    // last calendar day of the month
    endKey: `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`,
  };
}

// Weeks run Monday to Sunday (ISO weeks), in Dhaka time.
export function weekRangeDhaka(key) {
  const { y, m, d } = parseDateKey(key);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const startKey = addDaysKey(key, -((weekday + 6) % 7));
  const endKey = addDaysKey(startKey, 6);
  return {
    start: dhakaDayStart(startKey),
    end: dhakaDayStart(addDaysKey(endKey, 1)),
    startKey,
    endKey,
  };
}
