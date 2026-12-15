// What time off costs: working days are weekdays that aren't company holidays, counted in
// half-days. Pure functions, used by the seed now and by the API's preview and mutations (2.3.3+),
// so the demo data and real requests are always counted the same way.
import { addDays, daysBetween, isWeekend } from './company-date';

/** The dates of a request, with its half-day flags. */
export type LeaveRange = {
  /** ISO date of the first day. */
  startDate: string;
  /** ISO date of the last day, on or after `startDate`. */
  endDate: string;
  /** The first day is the afternoon only. */
  startsMidday: boolean;
  /** The last day is the morning only. */
  endsMidday: boolean;
};

export type HalfDayCount = {
  /** Working half-days in the range: 2 per working day, less any midday ends. */
  halfDays: number;
  /** ISO dates of the holidays inside the range, in order. They aren't counted. */
  holidays: string[];
};

/** Whether `iso` is a working day: a weekday that isn't in `holidays`. */
export function isWorkingDay(iso: string, holidays: ReadonlySet<string>): boolean {
  return !isWeekend(iso) && !holidays.has(iso);
}

/**
 * Counts the working half-days in a range.
 *
 * Each working day counts 2. A midday start takes 1 off the first day and a midday end takes 1
 * off the last day, but only when that day counts. A range of only weekends and holidays costs
 * 0, which the request rules reject. An end before the start also gives 0.
 *
 * @param range - The dates and half-day flags.
 * @param holidays - Company holiday dates (ISO) for the years the range touches.
 */
export function countHalfDays(range: LeaveRange, holidays: ReadonlySet<string>): HalfDayCount {
  const { startDate, endDate, startsMidday, endsMidday } = range;
  const days = daysBetween(startDate, endDate);
  let halfDays = 0;
  const inRange: string[] = [];
  for (let offset = 0; offset <= days; offset++) {
    const date = addDays(startDate, offset);
    if (holidays.has(date)) inRange.push(date);
    if (!isWorkingDay(date, holidays)) continue;
    halfDays += 2;
    if (offset === 0 && startsMidday) halfDays -= 1;
    if (offset === days && endsMidday) halfDays -= 1;
  }
  return { halfDays, holidays: inRange };
}

/**
 * The working day `count` working days after `from`, or before it when `count` is negative.
 * `from` itself is day 0 when it's a working day; otherwise day 0 is the next working day.
 *
 * Used to place the seed's stories relative to the day it runs.
 */
export function addWorkingDays(from: string, count: number, holidays: ReadonlySet<string>): string {
  let date = from;
  while (!isWorkingDay(date, holidays)) date = addDays(date, 1);
  const step = count < 0 ? -1 : 1;
  for (let left = Math.abs(count); left > 0;) {
    date = addDays(date, step);
    if (isWorkingDay(date, holidays)) left--;
  }
  return date;
}
