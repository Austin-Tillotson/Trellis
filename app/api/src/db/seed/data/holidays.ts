// The company's holidays, as rules that give a date in any year. `buildHolidayRows` turns them
// into dates for the years the seed covers, moving weekend dates to the nearest weekday and
// resolving collisions (see there).

export type HolidayRule = {
  /** Stable handle, used with the year for the holiday's ID: `christmas-day` in 2027. */
  key: string;
  name: string;
} & (
  | {
      /** The same date every year, e.g. July 4. */
      kind: 'fixed';
      /** 1–12. */
      month: number;
      day: number;
    }
  | {
      /** The nth given weekday of a month, e.g. the third Monday of January. */
      kind: 'nth-weekday';
      month: number;
      /** 0 for Sunday to 6 for Saturday. */
      weekday: number;
      /** 1 for the first, 2 for the second...; -1 for the last. */
      n: number;
      /** Days after that weekday, e.g. 1 for the day after Thanksgiving. */
      plusDays?: number;
    }
);

const MONDAY = 1;
const THURSDAY = 4;

/** In calendar order. */
// One line per holiday reads like a table.
// prettier-ignore
export const seedHolidayRules: readonly HolidayRule[] = [
  { key: 'new-years-day', name: "New Year's Day", kind: 'fixed', month: 1, day: 1 },
  { key: 'mlk-day', name: 'Martin Luther King Jr. Day', kind: 'nth-weekday', month: 1, weekday: MONDAY, n: 3 },
  { key: 'presidents-day', name: "Presidents' Day", kind: 'nth-weekday', month: 2, weekday: MONDAY, n: 3 },
  { key: 'memorial-day', name: 'Memorial Day', kind: 'nth-weekday', month: 5, weekday: MONDAY, n: -1 },
  { key: 'juneteenth', name: 'Juneteenth', kind: 'fixed', month: 6, day: 19 },
  { key: 'independence-day', name: 'Independence Day', kind: 'fixed', month: 7, day: 4 },
  { key: 'labor-day', name: 'Labor Day', kind: 'nth-weekday', month: 9, weekday: MONDAY, n: 1 },
  { key: 'thanksgiving', name: 'Thanksgiving', kind: 'nth-weekday', month: 11, weekday: THURSDAY, n: 4 },
  { key: 'day-after-thanksgiving', name: 'Day after Thanksgiving', kind: 'nth-weekday', month: 11, weekday: THURSDAY, n: 4, plusDays: 1 },
  { key: 'christmas-eve', name: 'Christmas Eve', kind: 'fixed', month: 12, day: 24 },
  { key: 'christmas-day', name: 'Christmas Day', kind: 'fixed', month: 12, day: 25 },
  { key: 'new-years-eve', name: "New Year's Eve", kind: 'fixed', month: 12, day: 31 },
];
