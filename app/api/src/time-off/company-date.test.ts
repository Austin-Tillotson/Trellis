import { describe, expect, it } from 'vitest';
import {
  addDays,
  atCompanyTime,
  dayOfWeek,
  daysBetween,
  isIsoDate,
  isoDate,
  isWeekend,
  today,
  yearOf,
} from './company-date';

describe('today', () => {
  it('is still the previous day in Denver for the first hours of a UTC day (MST, UTC-7)', () => {
    expect(today(new Date('2026-12-15T06:59:59Z'))).toBe('2026-12-14');
    expect(today(new Date('2026-12-15T07:00:00Z'))).toBe('2026-12-15');
  });

  it('follows daylight saving time (MDT, UTC-6)', () => {
    expect(today(new Date('2026-07-01T05:59:59Z'))).toBe('2026-06-30');
    expect(today(new Date('2026-07-01T06:00:00Z'))).toBe('2026-07-01');
  });

  it('crosses the year at Denver midnight, not UTC midnight', () => {
    expect(today(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
  });
});

describe('atCompanyTime', () => {
  it('gives the instant of a Denver wall-clock time, in standard and daylight time', () => {
    expect(atCompanyTime('2026-12-15', 9, 30)).toEqual(new Date('2026-12-15T16:30:00Z'));
    expect(atCompanyTime('2026-07-01', 9, 30)).toEqual(new Date('2026-07-01T15:30:00Z'));
  });

  it('handles the days the clocks change', () => {
    // Mar 8 and Nov 1, 2026: by 14:00 both changes have happened.
    expect(atCompanyTime('2026-03-08', 14)).toEqual(new Date('2026-03-08T20:00:00Z'));
    expect(atCompanyTime('2026-11-01', 14)).toEqual(new Date('2026-11-01T21:00:00Z'));
  });

  it('agrees with today()', () => {
    expect(today(atCompanyTime('2026-12-31', 23, 59))).toBe('2026-12-31');
    expect(today(atCompanyTime('2027-01-01', 0, 0))).toBe('2027-01-01');
  });
});

describe('isIsoDate', () => {
  it.each(['2026-12-15', '2028-02-29', '2027-01-01'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(['2027-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '12/01/2026', '2026-1-5', ''])(
    'rejects %j',
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    },
  );
});

describe('date arithmetic', () => {
  it('adds and subtracts days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('counts the days between two dates', () => {
    expect(daysBetween('2026-12-22', '2027-01-02')).toBe(11);
    expect(daysBetween('2026-12-22', '2026-12-22')).toBe(0);
    expect(daysBetween('2026-12-22', '2026-12-21')).toBe(-1);
  });

  it('gives the day of the week and spots weekends', () => {
    expect(dayOfWeek('2026-12-14')).toBe(1); // Monday
    expect(isWeekend('2026-12-19')).toBe(true); // Saturday
    expect(isWeekend('2026-12-20')).toBe(true); // Sunday
    expect(isWeekend('2026-12-18')).toBe(false); // Friday
  });

  it('builds dates from parts, rolling over like Date.UTC', () => {
    expect(isoDate(2027, 1, 4)).toBe('2027-01-04');
    expect(isoDate(2027, 3, 0)).toBe('2027-02-28');
    expect(yearOf('2027-01-04')).toBe(2027);
  });

  it('refuses an impossible date instead of guessing', () => {
    expect(() => addDays('2027-02-30', 1)).toThrow('Not an ISO date: "2027-02-30"');
  });
});
