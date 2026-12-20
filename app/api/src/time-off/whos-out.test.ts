// Who's out, the current and next absence, and the pending count, against the seed. Seeded leave
// is placed relative to the day the tests run, so the expected absences are worked out here from
// the same seed builders for today, never written as fixed dates.
import assert from 'node:assert';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../config';
import { eq } from 'drizzle-orm';
import { createDb, getDb, type Db } from '../db/client';
import { employees, holidays, leaveRequests } from '../db/schema';
import {
  buildAllowanceRows,
  buildHolidayRows,
  buildLeaveRequestRows,
  seedId,
  seedYears,
} from '../db/seed/build';
import { activeSeedEmployees, seedEmployees } from '../db/seed/data/employees';
import { seedHolidayRules } from '../db/seed/data/holidays';
import { seedLeaveStories } from '../db/seed/data/time-off';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { currentAbsences, nextAbsences, whosOut, type AbsenceScope } from './absences';
import { addDays, dayOfWeek, isoDate, today, yearOf } from './company-date';
import { addWorkingDays } from './working-days';

/** The seed's requests for today, as the seed built them. */
function seededRequests() {
  const day = today();
  const years = seedYears(day);
  return buildLeaveRequestRows(seedLeaveStories, seedEmployees, {
    today: day,
    holidayDates: new Set(buildHolidayRows(seedHolidayRules, years).map((row) => row.date)),
    allowances: buildAllowanceRows(seedEmployees, years),
  });
}

const byKey = new Map(seedEmployees.map((e) => [e.key, e]));
const keyOf = new Map(seedEmployees.map((e) => [seedId('employee', e.key), e.key]));

/** The seed keys a scope covers for `viewer`, worked out from the seed data. */
function scopeKeys(viewer: string, scope: AbsenceScope): Set<string> {
  const me = byKey.get(viewer)!;
  return new Set(
    activeSeedEmployees
      .filter((e) => {
        if (scope === 'COMPANY') return true;
        if (scope === 'DEPARTMENT') return e.department === me.department;
        return (
          e.key === viewer ||
          e.manager === viewer ||
          (me.manager !== null && e.manager === me.manager)
        );
      })
      .map((e) => e.key),
  );
}

/** Monday to Friday of this week. */
function thisWeek(): [string, string] {
  const day = today();
  const monday = addDays(day, -((dayOfWeek(day) + 6) % 7));
  return [monday, addDays(monday, 4)];
}

async function viewerRow(key: string) {
  const context = await buildContext({ username: byKey.get(key)!.authUsername! }, getDb());
  return context.viewer;
}

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

async function withRollback(body: (tx: Db) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

describe.runIf(config.DATABASE_URL)("who's out (integration)", () => {
  /** The Monday of a week in March next year, far from the seeded leave. */
  async function quietMonday(): Promise<string> {
    const rows = await getDb().select({ date: holidays.date }).from(holidays);
    let day = addWorkingDays(
      isoDate(yearOf(today()) + 1, 3, 8),
      0,
      new Set(rows.map((r) => r.date)),
    );
    while (dayOfWeek(day) !== 1) day = addDays(day, 1);
    return day;
  }

  /** Inserts an approved request for `key`; returns its ID. */
  async function approved(tx: Db, key: string, startDate: string, endDate: string) {
    const [row] = await tx
      .insert(leaveRequests)
      .values({
        employeeId: seedId('employee', key),
        leaveType: 'SICK',
        startDate,
        endDate,
        halfDays: 2 * (1 + (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000),
        status: 'APPROVED',
        decidedById: seedId('employee', 'helen'),
        decidedAt: new Date(),
      })
      .returning();
    return row!.id;
  }

  async function employeeRow(tx: Db, key: string) {
    const [row] = await tx
      .select()
      .from(employees)
      .where(eq(employees.id, seedId('employee', key)));
    assert(row);
    return row;
  }

  it.each(['MY_TEAM', 'DEPARTMENT', 'COMPANY'] as const)('includes the viewer in %s', (scope) =>
    withRollback(async (tx) => {
      const monday = await quietMonday();
      const own = await approved(tx, 'sam', monday, monday);
      const absences = await whosOut(tx, await employeeRow(tx, 'sam'), monday, monday, scope);
      expect(absences.map((a) => a.id)).toEqual([own]);
    }),
  );

  it('gives Helen, who has no manager, her reports and herself as MY_TEAM', () =>
    withRollback(async (tx) => {
      const monday = await quietMonday();
      const helen = await approved(tx, 'helen', monday, monday);
      const marcus = await approved(tx, 'marcus', monday, monday); // reports to Helen
      await approved(tx, 'jordan', monday, monday); // reports to Marcus: not Helen's team
      const absences = await whosOut(tx, await employeeRow(tx, 'helen'), monday, monday, 'MY_TEAM');
      expect(absences.map((a) => a.id).toSorted()).toEqual([helen, marcus].toSorted());
    }));

  it('keeps back-to-back absences separate', () =>
    withRollback(async (tx) => {
      const monday = await quietMonday();
      const first = await approved(tx, 'sam', monday, addDays(monday, 2)); // Mon–Wed
      const second = await approved(tx, 'sam', addDays(monday, 3), addDays(monday, 4)); // Thu–Fri
      const ids = [seedId('employee', 'sam')];
      expect((await currentAbsences(tx, ids, monday))[0]).toMatchObject({
        id: first,
        endDate: addDays(monday, 2),
      });
      expect((await nextAbsences(tx, ids, monday))[0]?.id).toBe(second);
      expect((await currentAbsences(tx, ids, addDays(monday, 3)))[0]?.id).toBe(second);
      const week = await whosOut(
        tx,
        await employeeRow(tx, 'sam'),
        monday,
        addDays(monday, 4),
        'MY_TEAM',
      );
      expect(week.map((a) => a.id)).toEqual([first, second]);
    }));

  describe('whosOut', () => {
    it.each<[string, AbsenceScope]>(
      ['sam', 'jordan', 'priya'].flatMap((key) =>
        (['MY_TEAM', 'DEPARTMENT', 'COMPANY'] as const).map(
          (scope) => [key, scope] as [string, AbsenceScope],
        ),
      ),
    )("gives %s this week's seeded absences in %s", async (key, scope) => {
      const [from, to] = thisWeek();
      const people = scopeKeys(key, scope);
      const expected = seededRequests().filter(
        (row) =>
          row.status === 'APPROVED' &&
          row.startDate <= to &&
          row.endDate >= from &&
          people.has(keyOf.get(row.employeeId)!),
      );
      const absences = await whosOut(getDb(), await viewerRow(key), from, to, scope);
      // The seed always has people out around today, so the company scope is never empty.
      if (scope === 'COMPANY') expect(expected.length).toBeGreaterThan(0);
      expect(absences.map((a) => a.id).toSorted()).toEqual(
        expected.map((row) => row.id).toSorted(),
      );
      const starts = absences.map((a) => a.startDate);
      expect(starts).toEqual(starts.toSorted());
    });

    it('never includes pending requests, and finds everyone in a wider range', async () => {
      const from = addDays(today(), -30);
      const to = addDays(today(), 30);
      const absences = await whosOut(getDb(), await viewerRow('priya'), from, to, 'COMPANY');
      const pending = new Set(
        seededRequests()
          .filter((r) => r.status !== 'APPROVED')
          .map((r) => r.id),
      );
      expect(absences.length).toBeGreaterThan(0);
      expect(absences.filter((a) => pending.has(a.id))).toEqual([]);
    });

    it('sorts people who start on the same day by last name', async () => {
      const from = addDays(today(), -60);
      const to = addDays(today(), 2);
      const absences = await whosOut(getDb(), await viewerRow('priya'), from, to, 'COMPANY');
      for (let i = 1; i < absences.length; i++) {
        const [a, b] = [absences[i - 1]!, absences[i]!];
        if (a.startDate !== b.startDate) continue;
        const [lastA, lastB] = [a, b].map((x) => byKey.get(keyOf.get(x.employeeId)!)!.lastName);
        expect(lastA!.localeCompare(lastB!, 'en') <= 0, `${lastA} before ${lastB}`).toBe(true);
      }
    });
  });

  it('gives each employee their current and next approved absence, matching the seed', async () => {
    const day = today();
    const ids = seedEmployees.map((e) => seedId('employee', e.key));
    const approved = seededRequests().filter((row) => row.status === 'APPROVED');
    const current = await currentAbsences(getDb(), ids, day);
    const next = await nextAbsences(getDb(), ids, day);
    ids.forEach((id, i) => {
      const own = approved.filter((row) => row.employeeId === id);
      const now = own.find((row) => row.startDate <= day && row.endDate >= day);
      const later = own
        .filter((row) => row.startDate > day)
        .toSorted((a, b) => (a.startDate < b.startDate ? -1 : 1))[0];
      expect(current[i]?.id ?? null, `current for ${keyOf.get(id)}`).toBe(now?.id ?? null);
      expect(next[i]?.id ?? null, `next for ${keyOf.get(id)}`).toBe(later?.id ?? null);
    });
    expect(current.some((a) => a !== null)).toBe(true);
    expect(next.some((a) => a !== null)).toBe(true);
  });

  describe('through GraphQL', () => {
    async function run(username: string, query: string, variables: Record<string, unknown> = {}) {
      const { db, pool } = createDb(config.DATABASE_URL!);
      try {
        const contextValue = await buildContext({ username }, db);
        const spy = vi.spyOn(pool, 'query');
        const response = await createApolloServer().executeOperation(
          { query, variables },
          { contextValue },
        );
        assert(response.body.kind === 'single');
        return { result: response.body.singleResult, queries: spy.mock.calls.length };
      } finally {
        await pool.end();
      }
    }

    it('adds one query each for currentAbsence and nextAbsence to the org chart, however many people', async () => {
      const plain = await run('demo-employee', '{ orgChart { id } }');
      const withAbsences = await run(
        'demo-employee',
        '{ orgChart { id currentAbsence { endDate } nextAbsence { startDate employee { id } } } }',
      );
      expect(withAbsences.result.errors).toBeUndefined();
      const people = (withAbsences.result.data as { orgChart: unknown[] }).orgChart;
      expect(people).toHaveLength(activeSeedEmployees.length);
      expect(withAbsences.queries).toBe(plain.queries + 2);
    });

    it('adds one query for currentAbsence to a directory page, whatever its size', async () => {
      const page = (first: number, fields: string) =>
        run('demo-employee', `{ employees(first: ${first}) { edges { node { id ${fields} } } } }`);
      const absence = 'currentAbsence { id startDate endDate }';
      const plain = await page(50, '');
      const small = await page(5, absence);
      const large = await page(50, absence);
      expect(large.result.errors).toBeUndefined();
      const edges = (large.result.data as { employees: { edges: unknown[] } }).employees.edges;
      expect(edges).toHaveLength(Math.min(50, activeSeedEmployees.length));
      expect(large.queries).toBe(plain.queries + 1);
      expect(small.queries).toBe(large.queries);
    });

    it.each<[string, number]>([
      ['demo-manager', 3],
      ['demo-admin', 1],
      ['demo-employee', 0],
    ])('counts the pending approvals for %s: %i', async (username, count) => {
      const { result } = await run(username, '{ pendingApprovalCount }');
      expect(result.data).toEqual({ pendingApprovalCount: count });
    });

    it('defaults whosOut to the company, and gives the Absence type no leave type or note', async () => {
      const [from, to] = thisWeek();
      const query =
        'query ($from: Date!, $to: Date!, $scope: AbsenceScope) { whosOut(from: $from, to: $to, scope: $scope) { id } }';
      const byDefault = await run('demo-employee', query, { from, to });
      const company = await run('demo-employee', query, { from, to, scope: 'COMPANY' });
      expect(byDefault.result.data).toEqual(company.result.data);

      const fields = await run('demo-employee', '{ __type(name: "Absence") { fields { name } } }');
      expect(
        (fields.result.data as { __type: { fields: { name: string }[] } }).__type.fields.map(
          (f) => f.name,
        ),
      ).toEqual(['id', 'employee', 'startDate', 'endDate', 'startsMidday', 'endsMidday']);
    });

    it.each<[string, string, string]>([
      ['the end is before the start', '2027-01-09', "The end date can't be before the start date."],
      ['the range is over 62 days', '2027-03-15', 'Ask for at most 62 days at a time.'],
    ])('rejects a range where %s', async (_name, to, message) => {
      const { result } = await run(
        'demo-employee',
        'query ($to: Date!) { whosOut(from: "2027-01-10", to: $to) { id } }',
        { to },
      );
      expect(result.errors?.[0]).toMatchObject({
        message,
        extensions: { code: 'BAD_USER_INPUT', fieldErrors: { to: message } },
      });
    });

    it('accepts exactly 62 days', async () => {
      const { result } = await run(
        'demo-employee',
        '{ whosOut(from: "2027-01-10", to: "2027-03-13") { id } }',
      );
      expect(result.errors).toBeUndefined();
    });
  });
});
