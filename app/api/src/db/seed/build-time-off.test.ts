// Unit tests for the time off seed builders: holidays, allowances and the leave stories, placed
// on fixed days so the results never depend on when the tests run.
import { describe, expect, it } from 'vitest';
import { addDays, isWeekend } from '../../time-off/company-date';
import { addWorkingDays } from '../../time-off/working-days';
import {
  buildAllowanceRows,
  buildHolidayRows,
  buildLeaveRequestRows,
  holidayDate,
  seedId,
  seedYears,
} from './build';
import { seedEmployees } from './data/employees';
import { seedHolidayRules, type HolidayRule } from './data/holidays';
import { seedLeaveStories, type SeedLeaveStory } from './data/time-off';

const rule = (key: string) => seedHolidayRules.find((r) => r.key === key) as HolidayRule;

/** The holidays in `years`, as `date name` lines, for readable expectations. */
function holidayList(years: number[], from: string, to: string): string[] {
  return buildHolidayRows(seedHolidayRules, years)
    .filter((row) => row.date >= from && row.date <= to)
    .map((row) => `${row.date} ${row.name}`);
}

/** Everything the leave builder needs for `today`, from the real seed data. */
function contextFor(today: string) {
  const years = seedYears(today);
  const holidayRows = buildHolidayRows(seedHolidayRules, years);
  return {
    today,
    holidayDates: new Set(holidayRows.map((row) => row.date)),
    allowances: buildAllowanceRows(seedEmployees, years),
  };
}

const build = (today: string, stories: readonly SeedLeaveStory[] = seedLeaveStories) =>
  buildLeaveRequestRows(stories, seedEmployees, contextFor(today));

const id = (key: string) => seedId('employee', key);

describe('holidayDate', () => {
  it('finds the nth weekday of a month', () => {
    expect(holidayDate(rule('mlk-day'), 2027)).toBe('2027-01-18');
    expect(holidayDate(rule('presidents-day'), 2027)).toBe('2027-02-15');
    expect(holidayDate(rule('labor-day'), 2027)).toBe('2027-09-06');
    expect(holidayDate(rule('thanksgiving'), 2026)).toBe('2026-11-26');
    expect(holidayDate(rule('day-after-thanksgiving'), 2026)).toBe('2026-11-27');
  });

  it('finds the last weekday of a month', () => {
    expect(holidayDate(rule('memorial-day'), 2026)).toBe('2026-05-25');
    expect(holidayDate(rule('memorial-day'), 2027)).toBe('2027-05-31');
  });
});

describe('buildHolidayRows', () => {
  it('gives twelve holidays a year with stable IDs', () => {
    const rows = buildHolidayRows(seedHolidayRules, [2026]);
    expect(rows).toHaveLength(12);
    expect(rows.find((row) => row.name === 'Christmas Day')).toEqual({
      id: seedId('holiday', '2026:christmas-day'),
      date: '2026-12-25',
      name: 'Christmas Day',
    });
  });

  it('observes a Saturday holiday on Friday and a Sunday one on Monday', () => {
    expect(holidayList([2027], '2027-06-01', '2027-07-31')).toEqual([
      '2027-06-18 Juneteenth', // Sat Jun 19
      '2027-07-05 Independence Day', // Sun Jul 4
    ]);
  });

  it('moves Christmas Eve back a day when Christmas is observed on Dec 24 (2027)', () => {
    expect(holidayList([2027], '2027-12-20', '2027-12-31')).toEqual([
      '2027-12-23 Christmas Eve',
      '2027-12-24 Christmas Day', // Sat Dec 25
      "2027-12-31 New Year's Eve",
    ]);
  });

  it("stores New Year's Day on Dec 31 when Jan 1 is a Saturday, moving New Year's Eve back", () => {
    const rows = buildHolidayRows(seedHolidayRules, [2027, 2028]);
    expect(rows.filter((row) => row.date >= '2027-12-29' && row.date <= '2028-01-03')).toEqual([
      { id: seedId('holiday', '2027:new-years-eve'), date: '2027-12-30', name: "New Year's Eve" },
      { id: seedId('holiday', '2028:new-years-day'), date: '2027-12-31', name: "New Year's Day" },
    ]);
  });

  it('moves Christmas Eve back over the weekend when both are observed on Monday (2028)', () => {
    // Sun Dec 24 would move to Mon Dec 25, which is Christmas Day.
    expect(holidayList([2028], '2028-12-20', '2028-12-26')).toEqual([
      '2028-12-22 Christmas Eve',
      '2028-12-25 Christmas Day',
    ]);
  });

  it('gives unique weekday dates for every three-year window from 2020 to 2060', () => {
    for (let year = 2020; year <= 2060; year++) {
      const rows = buildHolidayRows(seedHolidayRules, [year - 1, year, year + 1]);
      expect(rows, String(year)).toHaveLength(36);
      expect(new Set(rows.map((row) => row.date)).size, String(year)).toBe(36);
      expect(new Set(rows.map((row) => row.id)).size, String(year)).toBe(36);
      expect(
        rows.filter((row) => isWeekend(row.date)),
        String(year),
      ).toEqual([]);
    }
  });

  it('rejects two rules with the same key', () => {
    expect(() => buildHolidayRows([rule('juneteenth'), rule('juneteenth')], [2027])).toThrow(
      'Duplicate holiday key "juneteenth"',
    );
  });
});

describe('buildAllowanceRows', () => {
  it('gives everyone Vacation 20, Sick 8 and Personal 4 days for last, this and next year', () => {
    const rows = buildAllowanceRows(seedEmployees, seedYears('2026-12-15'));
    expect(rows).toHaveLength(seedEmployees.length * 3 * 3);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
    expect(rows.filter((row) => row.employeeId === id('sam') && row.year === 2027)).toEqual([
      expect.objectContaining({ leaveType: 'VACATION', allowanceHalfDays: 40 }),
      expect.objectContaining({ leaveType: 'SICK', allowanceHalfDays: 16 }),
      expect.objectContaining({ leaveType: 'PERSONAL', allowanceHalfDays: 8 }),
    ]);
    expect(new Set(rows.map((row) => row.year))).toEqual(new Set([2025, 2026, 2027]));
  });
});

describe('buildLeaveRequestRows with the demo stories', () => {
  // A Monday, a Friday, late December, early January, and a Saturday.
  describe.each(['2026-12-14', '2026-12-18', '2026-12-28', '2027-01-05', '2026-12-19'])(
    'on %s',
    (today) => {
      const rows = build(today);
      const byKey = (key: string) => rows.find((row) => row.id === seedId('leave-request', key))!;
      const day0 = addWorkingDays(today, 0, contextFor(today).holidayDates);

      it('builds every story, deterministically', () => {
        expect(rows).toHaveLength(seedLeaveStories.length);
        expect(build(today)).toEqual(rows);
      });

      it('never starts or ends a request on a weekend', () => {
        for (const row of rows) {
          expect(isWeekend(row.startDate), row.id).toBe(false);
          expect(isWeekend(row.endDate), row.id).toBe(false);
        }
      });

      it("sends each request to the employee's manager, and approves the CEO's automatically", () => {
        const managerOf = new Map(seedEmployees.map((e) => [id(e.key), e.manager]));
        for (const row of rows) {
          const manager = managerOf.get(row.employeeId);
          expect(row.approverId, row.id).toBe(manager ? id(manager) : null);
        }
        expect(byKey('helen-vacation')).toMatchObject({
          status: 'APPROVED',
          approverId: null,
          decidedById: id('helen'),
        });
      });

      it('gives decided requests a decider and a time, and cancelled ones a cancelled_at', () => {
        for (const row of rows) {
          const decided = row.status === 'APPROVED' || row.status === 'DENIED';
          expect(Boolean(row.decidedById && row.decidedAt), row.id).toBe(decided);
          expect(Boolean(row.cancelledAt), row.id).toBe(row.status === 'CANCELLED');
          expect(row.createdAt!.getTime(), row.id).toBeLessThan(Date.parse(`${today}T00:00:00Z`));
          const closedAt = row.decidedAt ?? row.cancelledAt;
          if (closedAt) expect(closedAt >= row.createdAt!, row.id).toBe(true);
        }
      });

      it('has the waiting requests the demo users need', () => {
        expect(byKey('sam-pending')).toMatchObject({ status: 'PENDING', approverId: id('jordan') });
        expect(byKey('jordan-pending')).toMatchObject({
          status: 'PENDING',
          approverId: id('marcus'),
        });
        expect(byKey('rosa-pending')).toMatchObject({ status: 'PENDING', approverId: id('priya') });
        const waitingOnJordan = rows.filter(
          (row) => row.status === 'PENDING' && row.approverId === id('jordan'),
        );
        expect(waitingOnJordan.map((row) => row.employeeId).toSorted()).toEqual(
          [id('leo'), id('nina'), id('sam')].toSorted(),
        );
        // Nina's overlaps Jordan's own pending leave.
        const jordan = byKey('jordan-pending');
        const nina = byKey('nina-pending');
        expect(nina.startDate <= jordan.endDate && jordan.startDate <= nina.endDate).toBe(true);
      });

      it('has people out today and about 15 approved absences in the last and next three weeks', () => {
        const approved = rows.filter((row) => row.status === 'APPROVED');
        const outToday = approved.filter((row) => row.startDate <= day0 && row.endDate >= day0);
        expect(outToday.length).toBeGreaterThanOrEqual(3);
        const nearby = approved.filter(
          (row) => row.endDate >= addDays(day0, -21) && row.startDate <= addDays(day0, 21),
        );
        expect(nearby.length).toBeGreaterThanOrEqual(15);
        expect(nearby.length).toBeLessThanOrEqual(25);
      });

      it("shows Sam's history: used, upcoming, denied with a reason, and pending", () => {
        expect(byKey('sam-spring-trip').status).toBe('APPROVED');
        expect(byKey('sam-spring-trip').endDate < day0).toBe(true);
        expect(byKey('sam-upcoming-vacation').startDate > day0).toBe(true);
        expect(byKey('sam-release-day')).toMatchObject({
          status: 'DENIED',
          decidedById: id('jordan'),
        });
        expect(byKey('sam-release-day').decisionNote).toContain('release day');
      });
    },
  );

  // Every weekday and weekend, both year ends, and the 2027 and 2028 holiday collisions.
  it('works on every day from Dec 2026 to Jan 2028', { timeout: 20_000 }, () => {
    let today = '2026-12-01';
    while (today < '2028-02-01') {
      expect(() => build(today), today).not.toThrow();
      today = addDays(today, 1);
    }
  });

  it('counts half days with the API’s rule', () => {
    const rows = build('2026-12-14');
    const appointment = rows.find((row) => row.id === seedId('leave-request', 'nina-appointment'));
    expect(appointment).toMatchObject({ startsMidday: true, halfDays: 1 });
  });

  it('sets times from the date, at 09:30 and 14:00 in Denver', () => {
    // Mon Dec 14, 2026: Yuki's sick day is submitted and approved on Fri Dec 11 (MST, UTC-7).
    const yuki = build('2026-12-14').find((row) => row.id === seedId('leave-request', 'yuki-sick'));
    expect(yuki?.createdAt).toEqual(new Date('2026-12-11T16:30:00Z'));
    expect(yuki?.decidedAt).toEqual(new Date('2026-12-11T21:00:00Z'));
  });
});

describe('buildLeaveRequestRows checks', () => {
  const today = '2026-12-14';
  const story = (change: Partial<SeedLeaveStory> = {}): SeedLeaveStory => ({
    key: 'test',
    employee: 'sam',
    type: 'VACATION',
    start: 5,
    length: 2,
    status: 'PENDING',
    ...change,
  });

  it('accepts a valid story', () => {
    expect(build(today, [story()])).toHaveLength(1);
  });

  it.each<[string, SeedLeaveStory[], string]>([
    ['an unknown employee', [story({ employee: 'nobody' })], 'unknown employee "nobody"'],
    ['a duplicate key', [story(), story({ start: 20 })], 'duplicate key'],
    ['a length of 0', [story({ length: 0 })], 'length must be at least 1'],
    [
      'a start before the hire date',
      [story({ employee: 'kai', start: -20 })],
      'before kai was hired',
    ],
    ['a submit on day 0', [story({ submitted: 0 })], 'must be submitted before day 0'],
    [
      'a decision before the submit',
      [story({ status: 'APPROVED', submitted: -3, closed: -4 })],
      'must be decided or cancelled after submitting',
    ],
    ['a pending request with `closed`', [story({ closed: -1 })], 'only a closed request has'],
    [
      'a decision note on a pending request',
      [story({ decisionNote: 'Sure' })],
      'only a decided request has a decision note',
    ],
    [
      'a pending request from the CEO',
      [story({ employee: 'helen' })],
      'must be APPROVED (automatically)',
    ],
    [
      'two overlapping pending or approved requests',
      [story({ key: 'a' }), story({ key: 'b', start: 6, status: 'APPROVED' })],
      'Leave stories "a" and "b" overlap',
    ],
    [
      'more days than the allowance',
      [story({ type: 'PERSONAL', length: 5 })],
      'takes sam over their PERSONAL allowance for 2026',
    ],
  ])('rejects %s', (_name, stories, message) => {
    expect(() => build(today, stories)).toThrow(message);
  });

  it("rejects a former employee's pending request", () => {
    expect(() => build(today, [story({ employee: 'ian', start: -80 })])).toThrow(
      'Leave story "test": ian has left, so it can\'t be pending',
    );
  });

  it("rejects a former employee's leave on or after the day they left", () => {
    // Ian left 90 calendar days before Dec 14: on Sep 15.
    expect(() =>
      build(today, [story({ employee: 'ian', start: -30, status: 'APPROVED' })]),
    ).toThrow(/ends .*, not before ian left on 2026-09-15/);
    expect(build(today, [story({ employee: 'ian', start: -80, status: 'APPROVED' })])).toHaveLength(
      1,
    );
  });

  it("sends Tom's and Ravi's pending requests to their managers, for Admin's demo", () => {
    const rows = build(today);
    const pending = (key: string) => rows.find((r) => r.id === seedId('leave-request', key));
    expect(pending('tom-pending')).toMatchObject({ status: 'PENDING', approverId: id('ravi') });
    expect(pending('ravi-pending')).toMatchObject({ status: 'PENDING', approverId: id('marcus') });
  });

  it('allows a denied or cancelled request to overlap another', () => {
    expect(build(today, [story({ key: 'a' }), story({ key: 'b', status: 'DENIED' })])).toHaveLength(
      2,
    );
  });

  it('rejects a request in a year with no allowance', () => {
    const stories = [story()];
    const context = { ...contextFor(today), allowances: [] };
    expect(() => buildLeaveRequestRows(stories, seedEmployees, context)).toThrow(
      'over their VACATION allowance for 2026',
    );
  });
});
