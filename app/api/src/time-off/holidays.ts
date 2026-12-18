// Company holidays: listing them for the Time off page, and the rules for asking.
import { and, asc, gte, inArray, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db/client';
import { holidays, type HolidayRow } from '../db/schema';
import { daysBetween, yearOf } from './company-date';

/** The longest range `holidays(from, to)` answers, in days: a little over a year. */
export const MAX_HOLIDAY_RANGE_DAYS = 400;

/**
 * `holidays` arguments. The `Date` scalar has already checked that both are real dates; this
 * checks the range. Problems are reported on `to`.
 */
export const holidayRangeSchema = z
  .object({ from: z.string(), to: z.string() })
  .superRefine(({ from, to }, ctx) => {
    const days = daysBetween(from, to);
    if (days < 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: "The end date can't be before the start date.",
      });
    } else if (days > MAX_HOLIDAY_RANGE_DAYS) {
      ctx.addIssue({
        code: 'custom',
        path: ['to'],
        message: `Ask for at most ${MAX_HOLIDAY_RANGE_DAYS} days at a time.`,
      });
    }
  });

/**
 * Company holidays from `from` to `to`, inclusive, sorted by date.
 *
 * @param db - The database.
 * @param from - ISO date of the first day.
 * @param to - ISO date of the last day.
 */
export function listHolidays(db: Db, from: string, to: string): Promise<HolidayRow[]> {
  return db
    .select()
    .from(holidays)
    .where(and(gte(holidays.date, from), lte(holidays.date, to)))
    .orderBy(asc(holidays.date));
}

/**
 * Holidays in each of `years`, by the year of the date they're observed on (so 2028's New Year's
 * Day, observed on Fri Dec 31, 2027, is in 2027), each list sorted by date. One query for all of
 * them; the holidays loader batches with it.
 *
 * @param db - The database.
 * @param years - Calendar years, e.g. `[2026, 2027]`.
 */
export async function holidaysInYears(db: Db, years: readonly number[]): Promise<HolidayRow[][]> {
  const rows = await db
    .select()
    .from(holidays)
    .where(inArray(sql<number>`extract(year from ${holidays.date})::int`, [...years]))
    .orderBy(asc(holidays.date));
  return years.map((year) => rows.filter((row) => yearOf(row.date) === year));
}
