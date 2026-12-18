// The impact of approving a request. The team-day rules are pure, so their dates are fixed; the
// batched queries run against the seeded queue, whose dates are relative to today.
import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../config';
import { createDb, getDb } from '../db/client';
import { leaveRequests } from '../db/schema';
import { seedId } from '../db/seed/build';
import { buildContext } from '../graphql/context';
import { createLoaders } from '../graphql/loaders';
import { createApolloServer } from '../graphql/server';
import { listApprovalQueue } from './approvals';
import { balancesFor } from './balances';
import { yearOf } from './company-date';
import { busiestTeamDay } from './impact';

const NONE = new Set<string>();

describe('busiestTeamDay', () => {
  // Week of Mon 2027-02-15.
  const nina = { employeeId: 'nina', startDate: '2027-02-16', endDate: '2027-02-17' };
  const team = ['nina', 'leo', 'sam'];

  it('counts the requester as out: Nina asks Tue–Wed, Leo is out Wed, so Wed has 1 in', () => {
    const away = [{ employeeId: 'leo', startDate: '2027-02-17', endDate: '2027-02-17' }];
    expect(busiestTeamDay(nina, team, away, NONE)).toEqual({
      busiestDate: '2027-02-17',
      teamIn: 1,
    });
  });

  it('counts a half day out as out', () => {
    // Leo's approved afternoon off on Tuesday is stored as that whole date.
    const away = [{ employeeId: 'leo', startDate: '2027-02-16', endDate: '2027-02-16' }];
    expect(busiestTeamDay(nina, team, away, NONE)).toEqual({
      busiestDate: '2027-02-16',
      teamIn: 1,
    });
  });

  it('picks the earliest day on a tie', () => {
    expect(busiestTeamDay(nina, team, [], NONE)).toEqual({ busiestDate: '2027-02-16', teamIn: 2 });
    const away = [
      { employeeId: 'leo', startDate: '2027-02-16', endDate: '2027-02-16' },
      { employeeId: 'sam', startDate: '2027-02-17', endDate: '2027-02-17' },
    ];
    expect(busiestTeamDay(nina, team, away, NONE)).toEqual({
      busiestDate: '2027-02-16',
      teamIn: 1,
    });
  });

  it('skips weekends and holidays, and ignores people outside the team', () => {
    const request = { employeeId: 'nina', startDate: '2027-02-12', endDate: '2027-02-16' };
    const away = [
      { employeeId: 'leo', startDate: '2027-02-12', endDate: '2027-02-12' },
      { employeeId: 'wei', startDate: '2027-02-16', endDate: '2027-02-16' },
    ];
    // Fri 12 is a holiday here, Sat and Sun are weekend, Mon 15 has 2 in, Tue 16 has 2 in.
    expect(busiestTeamDay(request, team, away, new Set(['2027-02-12']))).toEqual({
      busiestDate: '2027-02-15',
      teamIn: 2,
    });
  });

  it('counts nobody twice, and the requester even if missing from the team list', () => {
    const away = [
      { employeeId: 'nina', startDate: '2027-02-16', endDate: '2027-02-16' },
      { employeeId: 'leo', startDate: '2027-02-15', endDate: '2027-02-19' },
      { employeeId: 'leo', startDate: '2027-02-16', endDate: '2027-02-16' },
    ];
    expect(busiestTeamDay(nina, ['leo', 'sam'], away, NONE)).toEqual({
      busiestDate: '2027-02-16',
      teamIn: 1,
    });
  });

  it('gives no date when the range has no working days', () => {
    const weekend = { employeeId: 'nina', startDate: '2027-02-13', endDate: '2027-02-14' };
    expect(busiestTeamDay(weekend, team, [], NONE)).toEqual({ busiestDate: null, teamIn: 3 });
  });
});

describe.runIf(config.DATABASE_URL)('computeImpacts (integration)', () => {
  const jordan = seedId('employee', 'jordan');

  it("gives Jordan's queue its impact, with Nina's request overlapping Jordan's pending leave", async () => {
    const db = getDb();
    const queue = await listApprovalQueue(db, jordan);
    const impacts = await createLoaders(db, jordan).approvalImpactByRequest.loadMany(queue);
    const byKey = new Map(queue.map((row, i) => [row.id, impacts[i]]));

    const [jordanLeave] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, seedId('leave-request', 'jordan-pending')));
    assert(jordanLeave?.status === 'PENDING');

    for (const row of queue) {
      const impact = byKey.get(row.id);
      assert(impact && !(impact instanceof Error));
      const balance = (await balancesFor(db, row.employeeId, yearOf(row.startDate))).find(
        (b) => b.type === row.leaveType,
      )!;
      expect(impact.allowanceHalfDays / 2).toBe(balance.allowance);
      // The request is already counted as pending, so the remaining balance is what's left after it.
      expect(impact.remainingAfterHalfDays / 2).toBe(balance.remaining);
      // Jordan's team: Nina, Sam and Leo.
      expect(impact.teamSize).toBe(3);
      expect(impact.teamIn).toBeLessThanOrEqual(2);
      expect(impact.busiestDate! >= row.startDate && impact.busiestDate! <= row.endDate).toBe(true);
      expect(impact.overlapsYourLeave, row.id).toBe(
        row.startDate <= jordanLeave.endDate && row.endDate >= jordanLeave.startDate,
      );
    }
    expect(byKey.get(seedId('leave-request', 'nina-pending'))).toMatchObject({
      overlapsYourLeave: true,
    });
  });

  it('runs the same number of queries for a queue of 1 and of 3', async () => {
    const QUERY = `{ approvalQueue { id type employee { displayName }
      impact { remainingAfter allowance busiestDate teamIn teamSize overlapsYourLeave } } }`;
    async function count(username: string) {
      const { db, pool } = createDb(config.DATABASE_URL!);
      try {
        const contextValue = await buildContext({ username }, db);
        const spy = vi.spyOn(pool, 'query');
        const response = await createApolloServer().executeOperation(
          { query: QUERY },
          { contextValue },
        );
        assert(response.body.kind === 'single');
        expect(response.body.singleResult.errors).toBeUndefined();
        const queue = (response.body.singleResult.data as { approvalQueue: { impact: unknown }[] })
          .approvalQueue;
        expect(queue.every((r) => r.impact !== null)).toBe(true);
        return { requests: queue.length, queries: spy.mock.calls.length };
      } finally {
        await pool.end();
      }
    }
    const priya = await count('demo-admin'); // Rosa's request
    const jordanQueue = await count('demo-manager'); // Nina's, Sam's and Leo's
    expect([priya.requests, jordanQueue.requests]).toEqual([1, 3]);
    // Counted at all: the queue, the requesters, the team, holidays, absences, the approver's
    // leave and the balances.
    expect(priya.queries).toBeGreaterThanOrEqual(5);
    expect(jordanQueue.queries).toBe(priya.queries);
  });
});
