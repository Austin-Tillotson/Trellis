// myLeaveBalances and holidays through GraphQL, signed in as the demo users. Seeded leave is
// relative to the day the tests run, so expectations are checked as relationships (allowance =
// used + pending + remaining) or worked out from today, not written as fixed dates.
import assert from 'node:assert';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb } from '../../db/client';
import { buildHolidayRows, seedId, seedYears } from '../../db/seed/build';
import { seedHolidayRules } from '../../db/seed/data/holidays';
import { balancesFor } from '../../time-off/balances';
import { addDays, today, yearOf } from '../../time-off/company-date';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

async function execute(username: string, query: string, variables: Record<string, unknown> = {}) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: await buildContext({ username }, getDb()) },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

type Balance = {
  type: string;
  year: number;
  allowance: number;
  used: number;
  pending: number;
  remaining: number;
};

const BALANCES = `query ($year: Int) {
  myLeaveBalances(year: $year) { type year allowance used pending remaining }
}`;

const HOLIDAYS = `query ($from: Date!, $to: Date!) {
  holidays(from: $from, to: $to) { id date name }
}`;

describe.runIf(config.DATABASE_URL)('time off queries (integration)', () => {
  describe('myLeaveBalances', () => {
    it("gives Sam's balances for this year that add up, in type order", async () => {
      const result = await execute('demo-employee', BALANCES);
      expect(result.errors).toBeUndefined();
      const balances = (result.data as { myLeaveBalances: Balance[] }).myLeaveBalances;
      expect(balances.map((b) => [b.type, b.year, b.allowance])).toEqual([
        ['VACATION', yearOf(today()), 20],
        ['SICK', yearOf(today()), 8],
        ['PERSONAL', yearOf(today()), 4],
      ]);
      for (const b of balances) {
        expect(b.used + b.pending + b.remaining, b.type).toBe(b.allowance);
        expect(b.remaining, b.type).toBeGreaterThanOrEqual(0);
      }
    });

    it.each<[string, string]>([
      ['demo-employee', 'sam'],
      ['demo-manager', 'jordan'],
      ['demo-admin', 'priya'],
    ])('gives %s their own balances for each seeded year', async (username, key) => {
      for (const year of seedYears(today())) {
        const result = await execute(username, BALANCES, { year });
        expect(result.data).toEqual({
          myLeaveBalances: await balancesFor(getDb(), seedId('employee', key), year),
        });
      }
    });

    it('rejects a year out of range with a field error', async () => {
      const result = await execute('demo-employee', BALANCES, { year: 1999 });
      expect(result.errors?.[0]).toMatchObject({
        message: 'Pick a year from 2000 to 2100.',
        extensions: {
          code: 'BAD_USER_INPUT',
          fieldErrors: { year: 'Pick a year from 2000 to 2100.' },
        },
      });
    });
  });

  describe('holidays', () => {
    // The seeded holidays, from the same builder, for the range asked about.
    const seededHolidays = (from: string, to: string) =>
      buildHolidayRows(seedHolidayRules, seedYears(today()))
        .filter((row) => row.date >= from && row.date <= to)
        .map(({ id, date, name }) => ({ id, date, name }));

    it.each<[string, (year: number) => [string, string]]>([
      ['a whole year', (year) => [`${year}-01-01`, `${year}-12-31`]],
      ['Christmas week, both ends included', (year) => [`${year}-12-23`, `${year}-12-26`]],
      ['two days with no holidays', (year) => [`${year}-03-10`, `${year}-03-11`]],
    ])('lists the holidays in %s, sorted by date', async (_name, range) => {
      const [from, to] = range(yearOf(today()));
      const result = await execute('demo-employee', HOLIDAYS, { from, to });
      expect(result.errors).toBeUndefined();
      expect(result.data).toEqual({ holidays: seededHolidays(from, to) });
    });

    it.each<[string, string, string]>([
      ['the end is before the start', '2026-12-31', "The end date can't be before the start date."],
      ['the range is over 400 days', '2028-02-06', 'Ask for at most 400 days at a time.'],
    ])('rejects a range where %s', async (_name, to, message) => {
      const result = await execute('demo-employee', HOLIDAYS, { from: '2027-01-01', to });
      expect(result.errors?.[0]).toMatchObject({
        message,
        extensions: { code: 'BAD_USER_INPUT', fieldErrors: { to: message } },
      });
    });

    it('accepts exactly 400 days', async () => {
      const from = today();
      const result = await execute('demo-employee', HOLIDAYS, { from, to: addDays(from, 400) });
      expect(result.errors).toBeUndefined();
    });
  });

  it('sends hireDate as a Date', async () => {
    const result = await execute('demo-employee', '{ me { hireDate } }');
    expect(result.data).toEqual({ me: { hireDate: '2023-08-14' } });
  });
});
