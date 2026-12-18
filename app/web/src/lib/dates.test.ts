import { describe, expect, it } from 'vitest';
import {
  absenceLabel,
  addDays,
  companyToday,
  dayOfWeek,
  formatDateRange,
  formatDateTime,
  formatDays,
  formatMomentDate,
  formatRelativeTime,
  isWithinDays,
} from './dates';

describe('companyToday', () => {
  it('is the Denver date, which is behind UTC in the evening', () => {
    // 03:30 UTC on Dec 16 is 20:30 on Dec 15 in Denver (UTC−7).
    expect(companyToday(new Date('2026-12-16T03:30:00Z'))).toBe('2026-12-15');
    expect(companyToday(new Date('2026-12-16T07:30:00Z'))).toBe('2026-12-16');
    // Summer time: UTC−6.
    expect(companyToday(new Date('2027-07-01T05:59:00Z'))).toBe('2027-06-30');
    expect(companyToday(new Date('2027-07-01T06:00:00Z'))).toBe('2027-07-01');
  });
});

describe('addDays and dayOfWeek', () => {
  it('step across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(dayOfWeek('2027-02-15')).toBe(1);
  });
});

describe('formatDateRange', () => {
  const TODAY = '2026-12-15';
  it.each<[string, string, string]>([
    ['2026-11-14', '2026-11-14', 'Nov 14'],
    ['2026-08-11', '2026-08-15', 'Aug 11 – 15'],
    ['2026-11-28', '2026-12-03', 'Nov 28 – Dec 3'],
    ['2026-12-22', '2027-01-02', 'Dec 22, 2026 – Jan 2, 2027'],
    ['2027-01-04', '2027-01-08', 'Jan 4 – 8, 2027'],
    ['2027-02-26', '2027-03-02', 'Feb 26 – Mar 2, 2027'],
    ['2027-03-03', '2027-03-03', 'Mar 3, 2027'],
    ['2025-06-03', '2025-06-03', 'Jun 3, 2025'],
  ])('writes %s to %s as %j', (from, to, text) => {
    expect(formatDateRange(from, to, TODAY)).toBe(text);
  });
});

describe('formatDays', () => {
  it.each<[number, string]>([
    [1, '1 day'],
    [0.5, '0.5 days'],
    [3.5, '3.5 days'],
    [2, '2 days'],
    [0, '0 days'],
  ])('writes %d as %j', (days, text) => {
    expect(formatDays(days)).toBe(text);
  });
});

describe('absenceLabel', () => {
  // Tue Dec 15, 2026.
  const TUESDAY = '2026-12-15';
  const FRIDAY = '2026-12-18';

  it.each<[string, string, string, string]>([
    ['a single day today', TUESDAY, TUESDAY, 'Out today'],
    ['a longer absence ending today', '2026-12-11', TUESDAY, 'Back Wed'],
    ['ending later this week', '2026-12-14', '2026-12-18', 'Out until Fri'],
    ['ending 6 days from now', TUESDAY, '2026-12-21', 'Out until Mon'],
    ['ending a week from now', TUESDAY, '2026-12-22', 'Out until Dec 22'],
    ['ending in two weeks', TUESDAY, '2026-12-29', 'Out until Dec 29'],
    ['ending next year', '2026-12-14', '2027-01-04', 'Out until Jan 4, 2027'],
  ])('reads %s', (_name, startDate, endDate, text) => {
    expect(absenceLabel({ startDate, endDate }, TUESDAY)).toBe(text);
  });

  it('comes back after the weekend when leave ends on a Friday', () => {
    expect(absenceLabel({ startDate: '2026-12-14', endDate: FRIDAY }, FRIDAY)).toBe('Back Mon');
  });

  it('counts "until" across a weekend by days, naming the weekday', () => {
    // From Friday, the Tuesday after the weekend is 4 days away.
    expect(absenceLabel({ startDate: FRIDAY, endDate: '2026-12-22' }, FRIDAY)).toBe(
      'Out until Tue',
    );
  });

  it('reads the same for half days: the pill is a hint, and the dates show the detail', () => {
    // A morning-only last day, or an afternoon-only single day, still read by their dates.
    expect(absenceLabel({ startDate: TUESDAY, endDate: TUESDAY }, TUESDAY)).toBe('Out today');
    expect(absenceLabel({ startDate: '2026-12-14', endDate: TUESDAY }, TUESDAY)).toBe('Back Wed');
  });

  it.each<[string, string, string, string]>([
    ['a single day today', TUESDAY, TUESDAY, 'Out today'],
    ['a longer absence ending today', '2026-12-11', TUESDAY, 'Back Wednesday'],
    ['ending later this week', '2026-12-14', FRIDAY, 'Out until Friday'],
    ['ending a week from now', TUESDAY, '2026-12-22', 'Out until December 22'],
    ['ending next year', '2026-12-14', '2027-01-04', 'Out until January 4, 2027'],
  ])('reads %s in full with `long`', (_name, startDate, endDate, text) => {
    expect(absenceLabel({ startDate, endDate }, TUESDAY, { long: true })).toBe(text);
  });
});

describe('isWithinDays', () => {
  it('counts from today, both ends included, and never the past', () => {
    expect(isWithinDays('2026-12-15', 14, '2026-12-15')).toBe(true);
    expect(isWithinDays('2026-12-29', 14, '2026-12-15')).toBe(true);
    expect(isWithinDays('2026-12-30', 14, '2026-12-15')).toBe(false);
    expect(isWithinDays('2026-12-14', 14, '2026-12-15')).toBe(false);
  });
});

describe('formatMomentDate', () => {
  const now = new Date('2026-12-18T19:00:00Z');

  it('is the month and day in Denver, with the year only outside this one', () => {
    expect(formatMomentDate('2026-11-29T17:00:00Z', now)).toBe('Nov 29');
    // 02:00 UTC on Dec 1 is still Nov 30 in Denver.
    expect(formatMomentDate('2026-12-01T02:00:00Z', now)).toBe('Nov 30');
    expect(formatMomentDate('2025-11-29T17:00:00Z', now)).toBe('Nov 29, 2025');
  });
});

describe('formatRelativeTime', () => {
  // Noon in Denver on Dec 18, 2026.
  const now = new Date('2026-12-18T19:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const minutes = (n: number) => n * 60_000;
  const hours = (n: number) => minutes(n * 60);
  const days = (n: number) => hours(n * 24);

  it.each([
    ['just now', 0, 'now'],
    ['59 seconds', 59_000, 'now'],
    ['a minute', minutes(1), '1m'],
    ['59 minutes', minutes(59) + 59_000, '59m'],
    ['an hour', hours(1), '1h'],
    ['23 hours', hours(23) + minutes(59), '23h'],
    ['a day', days(1), '1d'],
    ['6 days', days(6) + hours(23), '6d'],
    ['7 days', days(7), '1w'],
    ['13 days', days(13), '1w'],
    ['14 days', days(14), '2w'],
    ['27 days', days(27) + hours(23), '3w'],
  ])('%s ago is "%s"', (_name, ms, expected) => {
    expect(formatRelativeTime(ago(ms), now)).toBe(expected);
  });

  it('shows the date from 28 days, without the year in this year', () => {
    expect(formatRelativeTime(ago(days(28)), now)).toBe('Nov 20');
    expect(formatRelativeTime('2026-01-02T17:00:00Z', now)).toBe('Jan 2');
  });

  it('adds the year for an earlier year, judged in the company time zone', () => {
    expect(formatRelativeTime('2025-11-03T17:00:00Z', now)).toBe('Nov 3, 2025');
    // 2 a.m. UTC on Jan 1 is still Dec 31 in Denver.
    expect(formatRelativeTime('2026-01-01T02:00:00Z', now)).toBe('Dec 31, 2025');
  });

  it('treats a moment slightly in the future as now', () => {
    expect(formatRelativeTime(new Date(now.getTime() + 30_000).toISOString(), now)).toBe('now');
  });
});

describe('formatDateTime', () => {
  it('shows the full date and time in the company time zone', () => {
    expect(formatDateTime('2026-12-13T17:00:00Z')).toBe('Dec 13, 2026, 10:00 AM');
  });
});
