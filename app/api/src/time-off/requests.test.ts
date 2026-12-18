// Submitting, cancelling and listing requests against Postgres. Seeded leave is placed relative to
// the day the tests run, so dates here are working days counted from today, in a window far past
// every seeded story. Most writes happen in rolled-back transactions; the races need real commits
// on two connections, and delete what they made afterwards.
import assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import { holidays, leaveAllowances, leaveRequests } from '../db/schema';
import { buildHolidayRows, seedId } from '../db/seed/build';
import { seedHolidayRules } from '../db/seed/data/holidays';
import { seedLeaveStories } from '../db/seed/data/time-off';
import { createLoaders } from '../graphql/loaders';
import { describeOutcomes } from '../test/race-outcome';
import { balancesFor } from './balances';
import { addDays, isoDate, today, yearOf } from './company-date';
import { isOverlapViolation, OVERLAP_CONSTRAINT } from './errors';
import type { RequestInput } from './request-input';
import { cancelRequest, evaluateRequest, listRequests, submitRequest } from './requests';
import { addWorkingDays } from './working-days';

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

const sam = seedId('employee', 'sam');
const jordan = seedId('employee', 'jordan');
const helen = seedId('employee', 'helen');

/** The fieldErrors of a BAD_USER_INPUT error, failing the test if it's anything else. */
function fieldErrorsIn(error: unknown, context?: string): Record<string, string> {
  assert(error instanceof GraphQLError, context ?? String(error));
  expect(error.extensions['code'], context).toBe('BAD_USER_INPUT');
  return error.extensions['fieldErrors'] as Record<string, string>;
}

/** The fieldErrors a promise rejects with, failing the test if it resolves. */
async function fieldErrorsOf(promise: Promise<unknown>): Promise<Record<string, string>> {
  return fieldErrorsIn(
    await promise.then(
      () => assert.fail('expected BAD_USER_INPUT'),
      (e: unknown) => e,
    ),
  );
}

/**
 * Where the races put their requests: the first working days on or after March 1 and March 15
 * of next year. Next year is always allowed ("up to the end of next year") and always has a
 * seeded allowance, and both dates are in it whatever day the tests run, so both balance-race
 * requests charge the same year. (Working days counted from today would straddle New Year on
 * some days in summer.)
 */
function raceDays(day: string, holidayDates: ReadonlySet<string>) {
  const year = yearOf(day) + 1;
  return {
    first: addWorkingDays(isoDate(year, 3, 1), 0, holidayDates),
    second: addWorkingDays(isoDate(year, 3, 15), 0, holidayDates),
  };
}

describe('raceDays', () => {
  it('gives two dates in one year, allowed and clear of the seeded leave, for any run date', () => {
    const lastSeeded = Math.max(...seedLeaveStories.map((story) => story.start + story.length));
    for (let day = '2026-01-01'; day <= '2030-12-31'; day = addDays(day, 1)) {
      const years = [yearOf(day) - 1, yearOf(day), yearOf(day) + 1];
      const dates = new Set(buildHolidayRows(seedHolidayRules, years).map((row) => row.date));
      const { first, second } = raceDays(day, dates);
      const wrong = (problem: string) => `${problem} when run on ${day}`;
      expect(yearOf(first), wrong('first not next year')).toBe(yearOf(day) + 1);
      expect(yearOf(second), wrong('different years')).toBe(yearOf(first));
      // Each request is two working days; the second starts well after the first ends.
      expect(addWorkingDays(first, 1, dates) < second, wrong('overlapping')).toBe(true);
      expect(addWorkingDays(second, 1, dates) <= isoDate(yearOf(day) + 1, 12, 31)).toBe(true);
      expect(first > addWorkingDays(day, lastSeeded, dates), wrong('inside seeded leave')).toBe(
        true,
      );
    }
  });
});

function request(fields: Partial<RequestInput>): RequestInput {
  return {
    type: 'VACATION',
    startDate: today(),
    endDate: today(),
    startsMidday: false,
    endsMidday: false,
    note: null,
    ...fields,
  };
}

describe.runIf(config.DATABASE_URL)('requests (integration)', () => {
  let holidayDates: Set<string>;
  /** The working day `n` working days from today. 100+ is past every seeded story. */
  let workday: (n: number) => string;
  const loadHolidays = (from: string, to: string) =>
    createLoaders(getDb(), seedId('employee', 'sam')).holidaysForRequest(from, to);

  beforeAll(async () => {
    const rows = await getDb().select({ date: holidays.date }).from(holidays);
    holidayDates = new Set(rows.map((row) => row.date));
    workday = (n) => addWorkingDays(today(), n, holidayDates);
  });

  describe('submitRequest', () => {
    it("saves Sam's request as pending, waiting on Jordan, with its half-days", () =>
      withRollback(async (tx) => {
        const input = request({
          startDate: workday(100),
          endDate: workday(102),
          endsMidday: true,
          note: 'Family visit',
        });
        const year = yearOf(input.startDate);
        const [before] = await balancesFor(tx, sam, year);
        const row = await submitRequest(tx, sam, input, today(), loadHolidays);
        expect(row).toMatchObject({
          employeeId: sam,
          leaveType: 'VACATION',
          startDate: workday(100),
          endDate: workday(102),
          startsMidday: false,
          endsMidday: true,
          halfDays: 5,
          note: 'Family visit',
          status: 'PENDING',
          approverId: jordan,
          decidedById: null,
          decidedAt: null,
        });
        const [after] = await balancesFor(tx, sam, year);
        expect(after?.pending).toBe(before!.pending + 2.5);
        expect(after?.remaining).toBe(before!.remaining - 2.5);
      }));

    it("approves Helen's request automatically: she has no manager", () =>
      withRollback(async (tx) => {
        const row = await submitRequest(
          tx,
          helen,
          request({ startDate: workday(100), endDate: workday(100) }),
          today(),
          loadHolidays,
        );
        expect(row).toMatchObject({ status: 'APPROVED', approverId: null, decidedById: helen });
        expect(row.decidedAt).toEqual(row.createdAt);
      }));

    it('saves nothing when a rule fails', () =>
      withRollback(async (tx) => {
        const count = async () => await tx.$count(leaveRequests, eq(leaveRequests.employeeId, sam));
        const before = await count();
        const errors = await fieldErrorsOf(
          submitRequest(
            tx,
            sam,
            request({ type: 'PERSONAL', startDate: workday(100), endDate: workday(109) }),
            today(),
            loadHolidays,
          ),
        );
        expect(Object.keys(errors)).toEqual(['type']);
        expect(await count()).toBe(before);
      }));

    it('gives the overlap field error when the exclusion constraint fires', async () => {
      // A race the API's own check can't see: the database's error comes back from the insert.
      const cause = Object.assign(new Error('conflicting key value'), {
        code: '23P01',
        constraint: OVERLAP_CONSTRAINT,
      });
      const racing = {
        transaction: () => Promise.reject(new Error('Failed query', { cause })),
      } as unknown as Db;
      expect(
        await fieldErrorsOf(submitRequest(racing, sam, request({}), today(), loadHolidays)),
      ).toEqual({ startDate: 'You already have time off on some of these days.' });
    });

    it('recognises the real constraint error, and nothing else', () =>
      withRollback(async (tx) => {
        const row = { employeeId: sam, leaveType: 'SICK' as const, halfDays: 2 };
        const day = workday(100);
        await tx.insert(leaveRequests).values({ ...row, startDate: day, endDate: day });
        const error: unknown = await tx
          .transaction((inner) =>
            inner
              .insert(leaveRequests)
              .values({ ...row, startDate: day, endDate: day })
              .then(() => null),
          )
          .catch((e: unknown) => e);
        expect(isOverlapViolation(error)).toBe(true);
        expect(isOverlapViolation(new Error('boom'))).toBe(false);
        expect(isOverlapViolation({ code: '23P01', constraint: 'something_else' })).toBe(false);
      }));
  });

  describe('races, on two connections', () => {
    let a: { db: Db; pool: pg.Pool };
    let b: { db: Db; pool: pg.Pool };
    const made: string[] = [];
    let restoreAllowance: (() => Promise<void>) | null = null;

    beforeAll(() => {
      a = createDb(config.DATABASE_URL!);
      b = createDb(config.DATABASE_URL!);
    });
    afterEach(async () => {
      if (made.length > 0)
        await getDb().delete(leaveRequests).where(inArray(leaveRequests.id, made));
      made.length = 0;
      await restoreAllowance?.();
      restoreAllowance = null;
    });
    afterAll(async () => {
      await a.pool.end();
      await b.pool.end();
    });

    /**
     * Runs both submissions at once and returns the one that succeeded and the one that failed,
     * with `outcome` describing both, for the assertion messages.
     */
    async function race(first: RequestInput, second: RequestInput) {
      const results = await Promise.allSettled([
        submitRequest(a.db, sam, first, today(), loadHolidays),
        submitRequest(b.db, sam, second, today(), loadHolidays),
      ]);
      const saved = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      const failed = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as unknown] : []));
      made.push(...saved.map((row) => row.id));
      const outcome = describeOutcomes(
        results,
        (row) => `${row.leaveType} ${row.startDate} – ${row.endDate}`,
      );
      expect(saved, outcome).toHaveLength(1);
      expect(failed, outcome).toHaveLength(1);
      return { saved: saved[0]!, error: failed[0], outcome };
    }

    it('lets only one of two requests through when together they exceed the balance', async () => {
      const days = raceDays(today(), holidayDates);
      const twoDays = (start: string) => ({
        startDate: start,
        endDate: addWorkingDays(start, 1, holidayDates),
      });
      const first = request({ type: 'PERSONAL', ...twoDays(days.first) });
      const second = request({ type: 'PERSONAL', ...twoDays(days.second) });
      const year = yearOf(first.startDate);
      assert(yearOf(second.startDate) === year, 'both requests charge the same year');

      // Leave exactly 2 days of personal time: room for one request, not both.
      const where = and(
        eq(leaveAllowances.employeeId, sam),
        eq(leaveAllowances.leaveType, 'PERSONAL'),
        eq(leaveAllowances.year, year),
      );
      const [allowance] = await getDb().select().from(leaveAllowances).where(where);
      assert(allowance);
      const personal = (await balancesFor(getDb(), sam, year))[2]!;
      restoreAllowance = async () => {
        await getDb()
          .update(leaveAllowances)
          .set({ allowanceHalfDays: allowance.allowanceHalfDays })
          .where(where);
      };
      await getDb()
        .update(leaveAllowances)
        .set({ allowanceHalfDays: allowance.allowanceHalfDays - personal.remaining * 2 + 4 })
        .where(where);

      const { error, outcome } = await race(first, second);
      expect(fieldErrorsIn(error, outcome), outcome).toEqual({
        type: 'You have 0 personal days left; this needs 2.',
      });
      expect((await balancesFor(getDb(), sam, year))[2]).toMatchObject({ remaining: 0 });
    });

    it('lets only one of two overlapping requests through, even of different types', async () => {
      // Different types lock different allowance rows, so only the constraint can stop this one.
      const { first } = raceDays(today(), holidayDates);
      const day = { startDate: first, endDate: first };
      const { error, outcome } = await race(
        request({ type: 'VACATION', ...day }),
        request({ type: 'SICK', ...day }),
      );
      expect(Object.keys(fieldErrorsIn(error, outcome)), outcome).toEqual(['startDate']);
    });
  });

  describe('evaluateRequest', () => {
    it("finds Sam's own seeded pending request as an overlap, by whole day", async () => {
      const [pending] = await getDb()
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.id, seedId('leave-request', 'sam-pending')));
      assert(pending?.status === 'PENDING' && pending.endsMidday);
      // Its last day is a morning only; the afternoon of that day still overlaps.
      const { problems } = await evaluateRequest(
        getDb(),
        sam,
        request({ startDate: pending.endDate, endDate: pending.endDate, startsMidday: true }),
        today(),
        loadHolidays,
      );
      expect(problems['startDate']).toMatch(
        /^You already have time off on .+ \(Vacation, pending\)\.$/,
      );
    });

    it("ignores other people's leave, and Sam's denied and cancelled requests", async () => {
      const ids = ['sam-long-weekend', 'sam-release-day', 'jordan-pending'].map((key) =>
        seedId('leave-request', key),
      );
      const rows = await getDb().select().from(leaveRequests).where(inArray(leaveRequests.id, ids));
      expect(rows.map((row) => row.status).toSorted()).toEqual(['CANCELLED', 'DENIED', 'PENDING']);
      for (const row of rows) {
        if (row.startDate < today()) continue; // already past: the date rule would answer first
        const { problems } = await evaluateRequest(
          getDb(),
          sam,
          request({ type: 'SICK', startDate: row.startDate, endDate: row.endDate }),
          today(),
          loadHolidays,
        );
        expect(problems['startDate'], row.id).toBeUndefined();
      }
    });

    it('skips the cost, overlap and balance rules when the dates are wrong', async () => {
      const evaluation = await evaluateRequest(
        getDb(),
        sam,
        request({ type: 'PERSONAL', startDate: workday(100), endDate: workday(80) }),
        today(),
        () => assert.fail('holidays are not needed'),
      );
      expect(evaluation).toMatchObject({
        halfDays: 0,
        holidays: [],
        problems: { endDate: "The end date can't be before the start date." },
      });
    });
  });

  describe('cancelRequest', () => {
    it('cancels your own pending request', () =>
      withRollback(async (tx) => {
        const id = seedId('leave-request', 'sam-pending');
        const row = await cancelRequest(tx, sam, id);
        expect(row).toMatchObject({ id, status: 'CANCELLED' });
        expect(row.cancelledAt).toBeInstanceOf(Date);
      }));

    it.each<[string, () => string, string, string]>([
      [
        "someone else's request",
        () => seedId('leave-request', 'jordan-pending'),
        'NOT_FOUND',
        "We couldn't find that request.",
      ],
      [
        'a request that does not exist',
        () => '00000000-0000-4000-8000-000000000000',
        'NOT_FOUND',
        "We couldn't find that request.",
      ],
      [
        'an ID that is not a UUID',
        () => 'not-an-id',
        'NOT_FOUND',
        "We couldn't find that request.",
      ],
      [
        'your approved request',
        () => seedId('leave-request', 'sam-upcoming-vacation'),
        'CONFLICT',
        'This request has already been decided.',
      ],
      [
        'your denied request',
        () => seedId('leave-request', 'sam-release-day'),
        'CONFLICT',
        'This request has already been decided.',
      ],
      [
        'your cancelled request',
        () => seedId('leave-request', 'sam-long-weekend'),
        'CONFLICT',
        'This request has already been cancelled.',
      ],
    ])('refuses %s', async (_name, id, code, message) => {
      const error: unknown = await cancelRequest(getDb(), sam, id()).catch((e: unknown) => e);
      assert(error instanceof GraphQLError);
      expect([error.extensions['code'], error.message]).toEqual([code, message]);
    });

    it("leaves Jordan's request alone when Sam tries to cancel it", async () => {
      const id = seedId('leave-request', 'jordan-pending');
      await cancelRequest(getDb(), sam, id).catch(() => null);
      const [row] = await getDb().select().from(leaveRequests).where(eq(leaveRequests.id, id));
      expect(row?.status).toBe('PENDING');
    });
  });

  describe('listRequests', () => {
    it('splits upcoming and past at today, in the right order, covering every request', async () => {
      const day = today();
      const upcoming = await listRequests(getDb(), sam, 'UPCOMING', day);
      const past = await listRequests(getDb(), sam, 'PAST', day);
      const all = await listRequests(getDb(), sam, 'ALL', day);

      expect(upcoming.every((row) => row.employeeId === sam && row.endDate >= day)).toBe(true);
      expect(past.every((row) => row.employeeId === sam && row.endDate < day)).toBe(true);
      const starts = (rows: { startDate: string }[]) => rows.map((row) => row.startDate);
      expect(starts(upcoming)).toEqual(starts(upcoming).toSorted());
      expect(starts(past)).toEqual(starts(past).toSorted().toReversed());
      expect(starts(all)).toEqual(starts(all).toSorted().toReversed());
      expect(all.map((row) => row.id).toSorted()).toEqual(
        [...upcoming, ...past].map((row) => row.id).toSorted(),
      );
      // Every status shows.
      expect(new Set(all.map((row) => row.status))).toEqual(
        new Set(['PENDING', 'APPROVED', 'DENIED', 'CANCELLED']),
      );
    });
  });
});
