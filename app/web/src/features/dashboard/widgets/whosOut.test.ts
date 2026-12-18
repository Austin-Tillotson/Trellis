import { describe, expect, it } from 'vitest';
import { whosOutRows, whosOutWeek } from './whosOut';

/** A moment by company (Denver, UTC−7 in December) wall-clock time. */
const denver = (date: string, time: string) => new Date(`${date}T${time}-07:00`);

describe('whosOutWeek', () => {
  it.each<[string, Date, string, boolean]>([
    ['Monday morning', denver('2026-12-14', '08:00'), '2026-12-14', false],
    ['Wednesday', denver('2026-12-16', '15:00'), '2026-12-14', false],
    ['Friday morning', denver('2026-12-18', '11:59'), '2026-12-14', false],
    ['Friday afternoon', denver('2026-12-18', '12:00'), '2026-12-21', true],
    ['Saturday', denver('2026-12-19', '10:00'), '2026-12-21', true],
    ['Sunday night', denver('2026-12-20', '23:30'), '2026-12-21', true],
  ])('on %s shows the week from %s', (_name, now, monday, next) => {
    expect(whosOutWeek(now)).toEqual({ monday, friday: addFour(monday), next });
  });

  it('goes by the company date, not UTC: Thursday evening in Denver is Friday in UTC', () => {
    expect(whosOutWeek(new Date('2026-12-18T04:00:00Z'))).toMatchObject({
      monday: '2026-12-14',
      next: false,
    });
  });

  it('moves into the new year', () => {
    expect(whosOutWeek(denver('2026-12-26', '09:00'))).toEqual({
      monday: '2026-12-28',
      friday: '2027-01-01',
      next: true,
    });
  });
});

function addFour(monday: string): string {
  const date = new Date(`${monday}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 4);
  return date.toISOString().slice(0, 10);
}

describe('whosOutRows', () => {
  const MONDAY = '2026-12-14';
  const absence = (name: string, startDate: string, endDate: string) => ({
    startDate,
    endDate,
    employee: { id: name.toLowerCase(), displayName: name },
  });
  const rows = (...absences: ReturnType<typeof absence>[]) =>
    whosOutRows(absences, { monday: MONDAY }).map(
      (row) => `${row.person.displayName}: ${row.days}`,
    );

  it('writes one day, a run of days and the whole week', () => {
    expect(rows(absence('Ana', '2026-12-17', '2026-12-17'))).toEqual(['Ana: Thu']);
    expect(rows(absence('Ana', '2026-12-14', '2026-12-16'))).toEqual(['Ana: Mon – Wed']);
    expect(rows(absence('Ana', '2026-12-14', '2026-12-18'))).toEqual(['Ana: All week']);
  });

  it('clips leave that runs past either end of the week to its weekdays', () => {
    expect(rows(absence('Ana', '2026-12-10', '2026-12-16'))).toEqual(['Ana: Mon – Wed']);
    expect(rows(absence('Ana', '2026-12-17', '2027-01-04'))).toEqual(['Ana: Thu – Fri']);
    expect(rows(absence('Ana', '2026-12-01', '2026-12-31'))).toEqual(['Ana: All week']);
  });

  it('gives each person one row, with separate absences joined and touching ones merged', () => {
    expect(
      rows(absence('Ana', '2026-12-14', '2026-12-14'), absence('Ana', '2026-12-17', '2026-12-18')),
    ).toEqual(['Ana: Mon, Thu – Fri']);
    // Back-to-back requests (vacation, then sick) read as one run of days.
    expect(
      rows(absence('Ana', '2026-12-14', '2026-12-16'), absence('Ana', '2026-12-17', '2026-12-18')),
    ).toEqual(['Ana: All week']);
  });

  it('leaves out weekend-only leave, and orders by first day out, then name', () => {
    expect(
      rows(
        absence('Cleo', '2026-12-16', '2026-12-16'),
        absence('Ben', '2026-12-19', '2026-12-20'),
        absence('Ana', '2026-12-16', '2026-12-18'),
        absence('Dev', '2026-12-14', '2026-12-14'),
      ),
    ).toEqual(['Dev: Mon', 'Ana: Wed – Fri', 'Cleo: Wed']);
  });
});
