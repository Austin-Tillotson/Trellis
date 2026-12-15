import { describe, expect, it } from 'vitest';
import { addWorkingDays, countHalfDays, isWorkingDay, type LeaveRange } from './working-days';

// Dec 2026: Mon 14 – Fri 18, Thu 24 Christmas Eve, Fri 25 Christmas Day, Thu 31 New Year's Eve;
// Fri Jan 1 2027 New Year's Day.
const holidays = new Set(['2026-12-24', '2026-12-25', '2026-12-31', '2027-01-01']);
const none = new Set<string>();

function range(startDate: string, endDate: string, flags: Partial<LeaveRange> = {}): LeaveRange {
  return { startDate, endDate, startsMidday: false, endsMidday: false, ...flags };
}

describe('countHalfDays', () => {
  it('counts a single working day as 2', () => {
    expect(countHalfDays(range('2026-12-15', '2026-12-15'), holidays)).toEqual({
      halfDays: 2,
      holidays: [],
    });
  });

  it('counts a half day as 1, starting or ending at midday', () => {
    expect(countHalfDays(range('2026-12-15', '2026-12-15', { startsMidday: true }), none)).toEqual({
      halfDays: 1,
      holidays: [],
    });
    expect(countHalfDays(range('2026-12-15', '2026-12-15', { endsMidday: true }), none)).toEqual({
      halfDays: 1,
      holidays: [],
    });
  });

  it('takes half a day off each end of a longer range', () => {
    const result = countHalfDays(
      range('2026-12-14', '2026-12-18', { startsMidday: true, endsMidday: true }),
      none,
    );
    expect(result.halfDays).toBe(8);
  });

  it('skips weekends', () => {
    // Fri 18 to Mon 21: two working days.
    expect(countHalfDays(range('2026-12-18', '2026-12-21'), none).halfDays).toBe(4);
  });

  it("doesn't count holidays, and lists them", () => {
    // Mon 21 – Wed 23 count; Thu 24 and Fri 25 are holidays.
    expect(countHalfDays(range('2026-12-21', '2026-12-25'), holidays)).toEqual({
      halfDays: 6,
      holidays: ['2026-12-24', '2026-12-25'],
    });
  });

  it('ignores a midday flag on a day that doesn’t count', () => {
    // Starts at midday on a holiday, ends at midday on a Saturday: only Mon 28 – Wed 30 count.
    expect(
      countHalfDays(
        range('2026-12-25', '2027-01-02', { startsMidday: true, endsMidday: true }),
        holidays,
      ).halfDays,
    ).toBe(6);
  });

  it('gives 0 for a range of only weekends and holidays', () => {
    expect(countHalfDays(range('2026-12-24', '2026-12-27'), holidays)).toEqual({
      halfDays: 0,
      holidays: ['2026-12-24', '2026-12-25'],
    });
  });

  it('counts a range over New Year', () => {
    // Mon Dec 28 – Mon Jan 4: Dec 31 and Jan 1 are holidays, Jan 2–3 the weekend.
    expect(countHalfDays(range('2026-12-28', '2027-01-04'), holidays)).toEqual({
      halfDays: 8,
      holidays: ['2026-12-31', '2027-01-01'],
    });
  });

  it('counts a leap day', () => {
    // Mon Feb 28 – Wed Mar 1, 2028, with Tue Feb 29 in between.
    expect(countHalfDays(range('2028-02-28', '2028-03-01'), none).halfDays).toBe(6);
  });

  it('gives 0 when the end is before the start', () => {
    expect(countHalfDays(range('2026-12-16', '2026-12-15'), none).halfDays).toBe(0);
  });
});

describe('isWorkingDay', () => {
  it('is true for a weekday that isn’t a holiday only', () => {
    expect(isWorkingDay('2026-12-23', holidays)).toBe(true);
    expect(isWorkingDay('2026-12-24', holidays)).toBe(false);
    expect(isWorkingDay('2026-12-26', holidays)).toBe(false);
  });
});

describe('addWorkingDays', () => {
  it('returns today for 0 when today is a working day', () => {
    expect(addWorkingDays('2026-12-16', 0, holidays)).toBe('2026-12-16');
  });

  it('starts from the next working day when today isn’t one', () => {
    expect(addWorkingDays('2026-12-19', 0, holidays)).toBe('2026-12-21'); // Saturday → Monday
    expect(addWorkingDays('2026-12-19', -1, holidays)).toBe('2026-12-18');
  });

  it('skips weekends and holidays both ways', () => {
    // Wed 23 + 1 skips Christmas Eve, Christmas and the weekend.
    expect(addWorkingDays('2026-12-23', 1, holidays)).toBe('2026-12-28');
    expect(addWorkingDays('2026-12-28', -1, holidays)).toBe('2026-12-23');
    expect(addWorkingDays('2026-12-30', 1, holidays)).toBe('2027-01-04');
  });
});
