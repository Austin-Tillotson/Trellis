// Calendar days for every feature: today's company date, and the ways days and ranges are
// written. Days are ISO strings (`2027-02-15`) with no time or time zone, as the API's `Date`
// scalar sends them; they're read and written in UTC so they never shift with the visitor's zone.

/** The time zone the company's calendar follows; the API uses the same one. */
export const COMPANY_TIME_ZONE = 'America/Denver';

const COMPANY_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: COMPANY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date at the company (America/Denver), as an ISO date. The API's "today" too. */
export function companyToday(now: Date = new Date()): string {
  // en-CA writes dates as YYYY-MM-DD.
  return COMPANY_DAY.format(now);
}

const COMPANY_HOUR = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/** The hour of the day at the company (America/Denver), 0 to 23. */
export function companyHour(now: Date = new Date()): number {
  return Number(COMPANY_HOUR.format(now));
}

function toUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** The ISO date `days` after `iso` (before it when negative). */
export function addDays(iso: string, days: number): string {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** 0 for Sunday to 6 for Saturday. */
export function dayOfWeek(iso: string): number {
  return toUtc(iso).getUTCDay();
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

const yearOf = (iso: string) => Number(iso.slice(0, 4));
const monthOf = (iso: string) => iso.slice(0, 7);

const MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
});
const DAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', day: 'numeric' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
const WEEKDAY_LONG = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });
const MONTH_DAY_LONG = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
});

/** "Dec 22", or "Dec 22, 2027" with the year. */
function monthDay(iso: string, withYear: boolean): string {
  const text = MONTH_DAY.format(toUtc(iso));
  return withYear ? `${text}, ${yearOf(iso)}` : text;
}

/**
 * A range of days, short: "Nov 14" (one day), "Aug 11 – 15" (one month), "Nov 28 – Dec 3".
 * The year is added when the days aren't in the current year: once at the end when both are in
 * the same other year ("Jan 4 – 8, 2027"), and at both ends when the range crosses years
 * ("Dec 22, 2026 – Jan 2, 2027"), so it can't be misread.
 *
 * @param from - ISO date of the first day.
 * @param to - ISO date of the last day; the same as `from` for one day.
 * @param today - Today's company date, which sets the current year.
 */
export function formatDateRange(from: string, to: string, today: string = companyToday()): string {
  const thisYear = yearOf(today);
  if (yearOf(from) !== yearOf(to)) return `${monthDay(from, true)} – ${monthDay(to, true)}`;
  const withYear = yearOf(from) !== thisYear;
  if (from === to) return monthDay(from, withYear);
  const end = monthOf(from) === monthOf(to) ? DAY.format(toUtc(to)) : MONTH_DAY.format(toUtc(to));
  return `${MONTH_DAY.format(toUtc(from))} – ${end}${withYear ? `, ${yearOf(to)}` : ''}`;
}

/** A number of days: "1 day", "0.5 days", "3.5 days". */
export function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** The next weekday after `iso` (skipping Saturday and Sunday). */
function nextWeekday(iso: string): string {
  let day = addDays(iso, 1);
  while (dayOfWeek(day) === 0 || dayOfWeek(day) === 6) day = addDays(day, 1);
  return day;
}

/**
 * How an absence covering today reads, short, for a pill:
 *
 * - "Out today": a one-day absence, today.
 * - "Back Mon": a longer absence that ends today; back the next weekday.
 * - "Out until Fri": ends within the next 6 days.
 * - "Out until Dec 29": ends later ("Out until Jan 4, 2027" in another year).
 *
 * Half days don't change the wording. Holidays aren't known here, so "Back" skips weekends only.
 * `long` writes days and months in full ("Out until Friday", "Out until December 29"), for text
 * that is read out rather than seen, such as an accessible name.
 *
 * @param absence - Its first and last days (ISO); it should cover `today`.
 * @param today - Today's company date.
 * @param options.long - Full weekday and month names.
 */
export function absenceLabel(
  absence: { startDate: string; endDate: string },
  today: string = companyToday(),
  { long = false }: { long?: boolean } = {},
): string {
  const { startDate, endDate } = absence;
  const weekday = (iso: string) => (long ? WEEKDAY_LONG : WEEKDAY).format(toUtc(iso));
  if (endDate === today) {
    return startDate === endDate ? 'Out today' : `Back ${weekday(nextWeekday(today))}`;
  }
  if (daysBetween(today, endDate) <= 6) return `Out until ${weekday(endDate)}`;
  const withYear = yearOf(endDate) !== yearOf(today);
  if (!long) return `Out until ${monthDay(endDate, withYear)}`;
  const text = MONTH_DAY_LONG.format(toUtc(endDate));
  return `Out until ${withYear ? `${text}, ${yearOf(endDate)}` : text}`;
}

/**
 * Whether a day falls within the next `days` days from `today` (today included), e.g. to show an
 * upcoming absence only when it's close.
 */
export function isWithinDays(iso: string, days: number, today: string = companyToday()): boolean {
  const ahead = daysBetween(today, iso);
  return ahead >= 0 && ahead <= days;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY_MS = 24 * HOUR;

const COMPANY_MONTH_DAY = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  month: 'short',
  day: 'numeric',
});
const COMPANY_MONTH_DAY_YEAR = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const COMPANY_YEAR = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  year: 'numeric',
});
const COMPANY_DATE_TIME = new Intl.DateTimeFormat('en-US', {
  timeZone: COMPANY_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

/**
 * How long ago a moment was, as short as a feed needs: "now" (under a minute), "5m", "4h",
 * "2d", "1w" (7 to 27 days, in whole weeks), then the date ("Nov 3", or "Nov 3, 2025" outside the
 * current year). Dates are in the company's time zone. A moment in the future (a clock a little
 * ahead) is "now". Show {@link formatDateTime} beside it, in a `<time>` element's `title`.
 *
 * @param iso - An ISO 8601 timestamp, e.g. a post's `publishedAt`.
 * @param now - The current time.
 */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const ago = now.getTime() - then.getTime();
  if (ago < MINUTE) return 'now';
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)}m`;
  if (ago < DAY_MS) return `${Math.floor(ago / HOUR)}h`;
  const days = Math.floor(ago / DAY_MS);
  if (days < 7) return `${days}d`;
  if (days < 28) return `${Math.floor(days / 7)}w`;
  return formatMomentDate(iso, now);
}

/**
 * A moment's date, in the company's time zone: "Nov 29", or "Nov 29, 2025" outside the current
 * year. For "Posted Nov 29 · Edited Nov 30".
 */
export function formatMomentDate(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const sameYear = COMPANY_YEAR.format(then) === COMPANY_YEAR.format(now);
  return (sameYear ? COMPANY_MONTH_DAY : COMPANY_MONTH_DAY_YEAR).format(then);
}

/** A moment in full, in the company's time zone: "Dec 13, 2026, 10:00 AM". */
export function formatDateTime(iso: string): string {
  return COMPANY_DATE_TIME.format(new Date(iso));
}
