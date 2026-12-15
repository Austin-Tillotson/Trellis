// The company's calendar: what "today" is, and small helpers for ISO dates (YYYY-MM-DD).
// Leave is about calendar days, not instants, so dates stay plain strings everywhere and the
// arithmetic below works on them in UTC, where every day is exactly 24 hours. No date library.

/** HQ's time zone (Denver). "Today" is the date there, for the API, the seed and the web app. */
export const COMPANY_TIME_ZONE = 'America/Denver';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const companyDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The company date at `now`: the calendar date in Denver, which is still the day before for the
 * first hours of each UTC day.
 *
 * @param now - The instant to ask about. Defaults to the current time; tests pass a fixed one.
 * @returns An ISO date, e.g. `'2026-12-15'`.
 */
export function today(now: Date = new Date()): string {
  const parts = Object.fromEntries(
    companyDateFormat.formatToParts(now).map((part) => [part.type, part.value]),
  );
  return `${parts['year']}-${parts['month']}-${parts['day']}`;
}

const companyClockFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** What a Denver wall clock shows at `instant`, written as if it were a UTC time (in ms). */
function companyWallClock(instant: number): number {
  const parts = Object.fromEntries(
    companyClockFormat.formatToParts(new Date(instant)).map((part) => [part.type, part.value]),
  );
  return Date.UTC(
    Number(parts['year']),
    Number(parts['month']) - 1,
    Number(parts['day']),
    Number(parts['hour']),
    Number(parts['minute']),
    Number(parts['second']),
  );
}

/**
 * The instant when Denver clocks show `hour:minute` on `iso`, whether it's standard or daylight
 * time there. Used by the seed to give requests fixed, believable times.
 *
 * @param iso - The company date.
 * @param hour - 0–23, Denver time.
 * @param minute - 0–59.
 */
export function atCompanyTime(iso: string, hour: number, minute = 0): Date {
  const wanted = toUtc(iso) + (hour * 60 + minute) * 60_000;
  // Start from Denver's standard offset (UTC-7), then correct by however far the clock is out;
  // a second pass settles the day daylight saving time changes.
  let instant = wanted + 7 * 60 * 60_000;
  for (let pass = 0; pass < 2; pass++) instant += wanted - companyWallClock(instant);
  return new Date(instant);
}

/**
 * Whether `value` is a real date written as `YYYY-MM-DD`. Rejects other formats (`12/01/2026`)
 * and impossible dates (`2027-02-30`).
 */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Midnight UTC on `iso`, for arithmetic.
 *
 * @throws Error if `iso` isn't a real `YYYY-MM-DD` date; callers taking user input check first.
 */
function toUtc(iso: string): number {
  if (!isIsoDate(iso)) throw new Error(`Not an ISO date: "${iso}"`);
  return Date.parse(`${iso}T00:00:00Z`);
}

/** The ISO date of a UTC instant. */
function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The ISO date `days` after `iso` (before it, when negative). */
export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

/** Calendar days from `from` to `to`: 0 for the same day, negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** The day of the week, 0 for Sunday to 6 for Saturday, as `Date.getUTCDay`. */
export function dayOfWeek(iso: string): number {
  return new Date(toUtc(iso)).getUTCDay();
}

/** Whether `iso` is a Saturday or a Sunday. */
export function isWeekend(iso: string): boolean {
  const day = dayOfWeek(iso);
  return day === 0 || day === 6;
}

/** The year of `iso`, e.g. `2026`. */
export function yearOf(iso: string): number {
  return Number(iso.slice(0, 4));
}

/**
 * The ISO date for a year, month (1–12) and day, e.g. `isoDate(2027, 1, 4)` is `'2027-01-04'`.
 * Out-of-range days roll over as `Date.UTC` does, so `isoDate(2027, 3, 0)` is Feb 28.
 */
export function isoDate(year: number, month: number, day: number): string {
  return fromUtc(Date.UTC(year, month - 1, day));
}
