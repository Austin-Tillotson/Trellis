// The approvals queue, recent decisions, and approving or denying, against Postgres. Seeded leave
// is relative to the day the tests run, so requests are found by their seed keys, never by date.
// Most writes happen in rolled-back transactions; the races need real commits on two
// connections, and delete what they made afterwards.
import assert from 'node:assert';
import { and, eq, inArray } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import { holidays, leaveAllowances, leaveRequests } from '../db/schema';
import { seedId } from '../db/seed/build';
import { describeOutcomes } from '../test/race-outcome';
import {
  approveArgsSchema,
  canSeeRequestDetails,
  decideRequest,
  denyArgsSchema,
  listApprovalQueue,
  listRecentDecisions,
  recentDecisionsArgsSchema,
} from './approvals';
import { isoDate, today, yearOf } from './company-date';
import { cancelRequest } from './requests';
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

/** The code and message an operation fails with. */
async function failure(promise: Promise<unknown>): Promise<[unknown, string]> {
  const error: unknown = await promise.then(
    () => assert.fail('expected an error'),
    (e: unknown) => e,
  );
  assert(error instanceof GraphQLError, String(error));
  return [error.extensions['code'], error.message];
}

const employee = (key: string) => seedId('employee', key);
const seeded = (key: string) => seedId('leave-request', key);
const jordan = employee('jordan');

describe.runIf(config.DATABASE_URL)('approvals (integration)', () => {
  describe('listApprovalQueue', () => {
    it('lists the pending requests waiting on Jordan, oldest first', async () => {
      const queue = await listApprovalQueue(getDb(), jordan);
      expect(queue.map((row) => row.id)).toEqual(
        ['nina-pending', 'sam-pending', 'leo-pending'].map(seeded),
      );
      expect(queue.every((row) => row.status === 'PENDING' && row.approverId === jordan)).toBe(
        true,
      );
    });

    it('is empty for someone nobody reports to', async () => {
      expect(await listApprovalQueue(getDb(), employee('sam'))).toEqual([]);
    });
  });

  describe('decideRequest', () => {
    it('approves, with an optional note, and the request leaves the queue', () =>
      withRollback(async (tx) => {
        const row = await decideRequest(tx, jordan, seeded('nina-pending'), {
          kind: 'APPROVE',
          note: 'Enjoy the snow!',
        });
        expect(row).toMatchObject({
          status: 'APPROVED',
          decidedById: jordan,
          decisionNote: 'Enjoy the snow!',
        });
        expect(row.decidedAt).toBeInstanceOf(Date);
        const queue = await listApprovalQueue(tx, jordan);
        expect(queue.map((r) => r.id)).not.toContain(seeded('nina-pending'));
        expect((await listRecentDecisions(tx, jordan, 1))[0]?.id).toBe(seeded('nina-pending'));
      }));

    it('denies with the reason as the decision note', () =>
      withRollback(async (tx) => {
        const row = await decideRequest(tx, jordan, seeded('leo-pending'), {
          kind: 'DENY',
          reason: 'Release week; can we move it?',
        });
        expect(row).toMatchObject({
          status: 'DENIED',
          decidedById: jordan,
          decisionNote: 'Release week; can we move it?',
        });
      }));

    it.each<[string, string, () => string]>([
      ['Sam, who is not the approver', 'sam', () => seeded('nina-pending')],
      ["Marcus, who is not Nina's approver", 'marcus', () => seeded('nina-pending')],
      ['Jordan, for his own request', 'jordan', () => seeded('jordan-pending')],
      [
        'Jordan, for a request that does not exist',
        'jordan',
        () => '00000000-0000-4000-8000-000000000000',
      ],
      ['Jordan, for an ID that is not a UUID', 'jordan', () => 'nope'],
    ])('gives NOT_FOUND to %s', async (_name, who, id) => {
      for (const decision of [
        { kind: 'APPROVE', note: null },
        { kind: 'DENY', reason: 'No.' },
      ] as const) {
        expect(await failure(decideRequest(getDb(), employee(who), id(), decision))).toEqual([
          'NOT_FOUND',
          "We couldn't find that request.",
        ]);
      }
    });

    it('gives CONFLICT when the request is already decided or cancelled', () =>
      withRollback(async (tx) => {
        const id = seeded('nina-pending');
        await decideRequest(tx, jordan, id, { kind: 'APPROVE', note: null });
        expect(
          await failure(decideRequest(tx, jordan, id, { kind: 'DENY', reason: 'No.' })),
        ).toEqual(['CONFLICT', 'This request has already been decided.']);
        expect(
          await failure(decideRequest(tx, jordan, id, { kind: 'APPROVE', note: null })),
        ).toEqual(['CONFLICT', 'This request has already been decided.']);

        await cancelRequest(tx, employee('sam'), seeded('sam-pending'));
        expect(
          await failure(
            decideRequest(tx, jordan, seeded('sam-pending'), { kind: 'APPROVE', note: null }),
          ),
        ).toEqual(['CONFLICT', 'This request has already been cancelled.']);
      }));

    it("refuses to approve over the requester's balance, but still allows a denial", () =>
      withRollback(async (tx) => {
        const id = seeded('nina-pending');
        const [request] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, id));
        assert(request);
        // Lower Nina's allowance below what she already has booked, as an admin might.
        await tx
          .update(leaveAllowances)
          .set({ allowanceHalfDays: 1 })
          .where(
            and(
              eq(leaveAllowances.employeeId, employee('nina')),
              eq(leaveAllowances.leaveType, 'VACATION'),
              eq(leaveAllowances.year, yearOf(request.startDate)),
            ),
          );
        expect(
          await failure(decideRequest(tx, jordan, id, { kind: 'APPROVE', note: null })),
        ).toEqual(['CONFLICT', 'Approving this would take Nina over their vacation balance.']);
        const [unchanged] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, id));
        expect(unchanged?.status).toBe('PENDING');
        expect(
          (await decideRequest(tx, jordan, id, { kind: 'DENY', reason: 'Over balance.' })).status,
        ).toBe('DENIED');
      }));

    it('approves a request that uses exactly the rest of the balance', () =>
      withRollback(async (tx) => {
        const id = seeded('nina-pending');
        const [request] = await tx.select().from(leaveRequests).where(eq(leaveRequests.id, id));
        assert(request);
        const where = and(
          eq(leaveAllowances.employeeId, employee('nina')),
          eq(leaveAllowances.leaveType, 'VACATION'),
          eq(leaveAllowances.year, yearOf(request.startDate)),
        );
        // Everything Nina has booked this year, this request included, and nothing more.
        const year = yearOf(request.startDate);
        const inYear = await tx
          .select({ halfDays: leaveRequests.halfDays, startDate: leaveRequests.startDate })
          .from(leaveRequests)
          .where(
            and(
              eq(leaveRequests.employeeId, employee('nina')),
              eq(leaveRequests.leaveType, 'VACATION'),
              inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
            ),
          );
        const total = inYear
          .filter((row) => yearOf(row.startDate) === year)
          .reduce((sum, row) => sum + row.halfDays, 0);
        await tx.update(leaveAllowances).set({ allowanceHalfDays: total }).where(where);
        expect((await decideRequest(tx, jordan, id, { kind: 'APPROVE', note: null })).status).toBe(
          'APPROVED',
        );
      }));
  });

  describe('listRecentDecisions', () => {
    it("lists Jordan's decisions, newest first, and only approvals and denials", async () => {
      const decisions = await listRecentDecisions(getDb(), jordan, 50);
      expect(decisions.length).toBeGreaterThan(0);
      for (const row of decisions) {
        expect(row.decidedById).toBe(jordan);
        expect(['APPROVED', 'DENIED']).toContain(row.status);
      }
      const times = decisions.map((row) => row.decidedAt!.getTime());
      expect(times).toEqual(times.toSorted((a, b) => b - a));
      expect(await listRecentDecisions(getDb(), jordan, 1)).toEqual(decisions.slice(0, 1));
    });

    it('leaves out requests that were approved automatically', async () => {
      const helen = employee('helen');
      const [auto] = await getDb()
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.employeeId, helen));
      expect(auto?.decidedById).toBe(helen);
      const decisions = await listRecentDecisions(getDb(), helen, 50);
      // Her reports' requests she decided are there; her own, approved automatically, aren't.
      expect(decisions.length).toBeGreaterThan(0);
      expect(decisions.filter((row) => row.employeeId === helen)).toEqual([]);
    });
  });

  describe('races, on two connections', () => {
    let a: { db: Db; pool: pg.Pool };
    let b: { db: Db; pool: pg.Pool };
    const made: string[] = [];

    beforeAll(() => {
      a = createDb(config.DATABASE_URL!);
      b = createDb(config.DATABASE_URL!);
    });
    afterEach(async () => {
      if (made.length > 0)
        await getDb().delete(leaveRequests).where(inArray(leaveRequests.id, made));
      made.length = 0;
    });
    afterAll(async () => {
      await a.pool.end();
      await b.pool.end();
    });

    /** A pending request from Sam to Jordan in March next year, committed. */
    async function pendingRequest() {
      const rows = await getDb().select({ date: holidays.date }).from(holidays);
      const day = addWorkingDays(
        isoDate(yearOf(today()) + 1, 3, 1),
        0,
        new Set(rows.map((row) => row.date)),
      );
      const [row] = await getDb()
        .insert(leaveRequests)
        .values({
          employeeId: employee('sam'),
          leaveType: 'VACATION',
          startDate: day,
          endDate: day,
          halfDays: 2,
          approverId: jordan,
        })
        .returning();
      made.push(row!.id);
      return row!.id;
    }

    /**
     * Runs both at once: one must succeed, the other fail with CONFLICT. The assertion messages
     * describe both outcomes.
     */
    async function race(first: Promise<{ status: string }>, second: Promise<{ status: string }>) {
      const results = await Promise.allSettled([first, second]);
      const outcome = describeOutcomes(results, (row) => row.status);
      expect(
        results.filter((r) => r.status === 'fulfilled'),
        outcome,
      ).toHaveLength(1);
      const [failed] = results.flatMap((r) =>
        r.status === 'rejected' ? [r.reason as unknown] : [],
      );
      assert(failed instanceof GraphQLError, outcome);
      expect(failed.extensions['code'], outcome).toBe('CONFLICT');
    }

    it('lets only one of two decisions on the same request through', async () => {
      const id = await pendingRequest();
      await race(
        decideRequest(a.db, jordan, id, { kind: 'APPROVE', note: null }),
        decideRequest(b.db, jordan, id, { kind: 'DENY', reason: 'No.' }),
      );
      const [row] = await getDb().select().from(leaveRequests).where(eq(leaveRequests.id, id));
      expect(['APPROVED', 'DENIED']).toContain(row?.status);
    });

    it('lets only one of an approval and a cancellation through', async () => {
      const id = await pendingRequest();
      await race(
        decideRequest(a.db, jordan, id, { kind: 'APPROVE', note: null }),
        cancelRequest(b.db, employee('sam'), id),
      );
      const [row] = await getDb().select().from(leaveRequests).where(eq(leaveRequests.id, id));
      expect(['APPROVED', 'CANCELLED']).toContain(row?.status);
    });
  });
});

describe('approval input', () => {
  it('trims the approve note, treats blank as none, and allows up to 500 characters', () => {
    expect(approveArgsSchema.parse({ id: 'x', note: '  ok  ' }).note).toBe('ok');
    expect(approveArgsSchema.parse({ id: 'x', note: '   ' }).note).toBeNull();
    expect(approveArgsSchema.parse({ id: 'x' }).note).toBeNull();
    expect(approveArgsSchema.safeParse({ id: 'x', note: 'a'.repeat(500) }).success).toBe(true);
    const long = approveArgsSchema.safeParse({ id: 'x', note: 'a'.repeat(501) });
    assert(!long.success);
    expect(long.error.issues[0]).toMatchObject({
      path: ['note'],
      message: 'Keep the note under 500 characters.',
    });
  });

  it.each<[string, string]>([
    ['', 'Give a reason.'],
    ['   ', 'Give a reason.'],
    ['a'.repeat(501), 'Keep the reason under 500 characters.'],
  ])('rejects the deny reason %j', (reason, message) => {
    const result = denyArgsSchema.safeParse({ id: 'x', reason });
    assert(!result.success);
    expect(result.error.issues[0]).toMatchObject({ path: ['reason'], message });
  });

  it('trims the deny reason and allows 500 characters', () => {
    expect(denyArgsSchema.parse({ id: 'x', reason: '  Busy week  ' }).reason).toBe('Busy week');
    expect(denyArgsSchema.parse({ id: 'x', reason: 'a'.repeat(500) }).reason).toHaveLength(500);
  });

  it('defaults recentDecisions to 10 and allows 1 to 50', () => {
    expect(recentDecisionsArgsSchema.parse({}).first).toBe(10);
    expect(recentDecisionsArgsSchema.parse({ first: null }).first).toBe(10);
    expect(recentDecisionsArgsSchema.parse({ first: 50 }).first).toBe(50);
    for (const first of [0, 51]) {
      expect(recentDecisionsArgsSchema.safeParse({ first }).success).toBe(false);
    }
  });
});

describe('canSeeRequestDetails', () => {
  const row = { employeeId: 'sam', approverId: 'jordan' };
  it.each<[string, string, boolean]>([
    ['sam', 'EMPLOYEE', true],
    ['jordan', 'MANAGER', true],
    ['priya', 'ADMIN', true],
    ['marcus', 'MANAGER', false],
    ['nina', 'EMPLOYEE', false],
  ])('lets %s (%s) see it: %s', (id, role, expected) => {
    expect(canSeeRequestDetails(row, { id, role })).toBe(expected);
  });
});
