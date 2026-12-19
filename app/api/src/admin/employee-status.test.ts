// Deactivating and reactivating employees against Postgres, as Priya (the demo admin). The rule
// tests run in a transaction that is rolled back; the races need real commits on two connections,
// so they put back every employee and request they change.
import assert from 'node:assert';
import { and, asc, eq } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import { employees, leaveAllowances, leaveRequests } from '../db/schema';
import { seedId } from '../db/seed/build';
import { buildContext } from '../graphql/context';
import { createApolloServer } from '../graphql/server';
import { waitUntilBlockedBy } from '../test/locks';
import { isoDate, today, yearOf } from '../time-off/company-date';
import { deactivateEmployee, deactivationImpact, reactivateEmployee } from './employee-status';
import { ORG_CHANGED } from './employee-writes';
import { MANAGER_OUTSIDE_TEAM } from './org-rules';
import {
  ALREADY_ACTIVE,
  ALREADY_DEACTIVATED,
  CANT_DEACTIVATE_DEMO,
  CANT_DEACTIVATE_HEAD,
  CANT_DEACTIVATE_SELF,
  CHOOSE_REASSIGN_TARGET,
  OLD_MANAGER_CANT,
  OLD_MANAGER_INACTIVE,
} from './status-rules';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

async function inRollback(body: (tx: Db) => Promise<void>): Promise<void> {
  try {
    await getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    });
  } catch (error) {
    // Anything else is the test failing: let it through, with its own message.
    if (!(error instanceof Rollback)) throw error;
    return;
  }
  assert.fail('the transaction should have been rolled back');
}

const id = (key: string) => seedId('employee', key);
const priya = { id: id('priya') };

/** The error a promise rejects with, failing the test if it resolves. */
async function errorOf(promise: Promise<unknown>): Promise<GraphQLError> {
  const error = await promise.then(
    () => assert.fail('expected an error'),
    (e: unknown) => e,
  );
  assert(error instanceof GraphQLError, String(error));
  return error;
}

async function execute(username: string, query: string, variables = {}, db: Db = getDb()) {
  const contextValue = await buildContext({ username }, db);
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
}

async function row(db: Db, key: string) {
  const [found] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, id(key)));
  assert(found, key);
  return found;
}

/** Ravi's approved week off next March: upcoming, and clear of every seeded request. */
async function addUpcomingLeave(db: Db) {
  const year = yearOf(today()) + 1;
  await db.insert(leaveRequests).values({
    employeeId: id('ravi'),
    leaveType: 'VACATION',
    startDate: isoDate(year, 3, 9),
    endDate: isoDate(year, 3, 13),
    halfDays: 10,
    approverId: id('marcus'),
    status: 'APPROVED',
    decidedById: id('marcus'),
    decidedAt: new Date(),
  });
  return { from: isoDate(year, 3, 9), to: isoDate(year, 3, 13) };
}

describe.runIf(config.DATABASE_URL)('employee status (integration)', () => {
  describe('deactivationImpact', () => {
    it('counts what deactivating Ravi changes, and the mutation does exactly that', () =>
      inRollback(async (tx) => {
        await addUpcomingLeave(tx);
        const impact = await deactivationImpact(tx, id('ravi'), today());
        expect(impact.activeDirectReports.map((r) => r.firstName)).toEqual([
          'Tom', // Becker
          'Aisha', // Bello
          'Mia', // Torres
        ]);
        expect(impact).toMatchObject({
          pendingRequestCount: 1,
          waitingOnThemCount: 1,
          upcomingApprovedCount: 1,
        });

        const requests = () => tx.select().from(leaveRequests).orderBy(asc(leaveRequests.id));
        const before = await requests();
        await deactivateEmployee(tx, priya, id('ravi'), id('hannah'));
        const after = await requests();

        const changed = after.filter(
          (r) => JSON.stringify(r) !== JSON.stringify(before.find((b) => b.id === r.id)),
        );
        const cancelled = changed.filter((r) => r.status === 'CANCELLED');
        const moved = changed.filter((r) => r.approverId === id('hannah'));
        expect(cancelled).toHaveLength(impact.pendingRequestCount);
        expect(moved).toHaveLength(impact.waitingOnThemCount);
        expect(changed).toHaveLength(cancelled.length + moved.length);
        const upcoming = after.filter(
          (r) => r.employeeId === id('ravi') && r.status === 'APPROVED' && r.startDate > today(),
        );
        expect(upcoming).toHaveLength(impact.upcomingApprovedCount);
      }));

    it('is NOT_FOUND for a malformed or unknown ID', async () => {
      for (const bad of ['not-an-id', '00000000-0000-4000-8000-000000000000']) {
        const error = await errorOf(deactivationImpact(getDb(), bad, today()));
        expect(error.extensions['code'], bad).toBe('NOT_FOUND');
      }
    });
  });

  describe('deactivateEmployee', () => {
    it.each([
      ['yourself', 'priya', 'FORBIDDEN', CANT_DEACTIVATE_SELF],
      ['a demo account', 'jordan', 'FORBIDDEN', CANT_DEACTIVATE_DEMO],
      ['the head of the company', 'helen', 'FORBIDDEN', CANT_DEACTIVATE_HEAD],
      ['someone already deactivated', 'ian', 'CONFLICT', ALREADY_DEACTIVATED],
    ])('refuses %s, before the new manager is checked', async (_name, key, code, message) => {
      const error = await errorOf(deactivateEmployee(getDb(), priya, id(key), null));
      expect([error.extensions['code'], error.message]).toEqual([code, message]);
    });

    it('is NOT_FOUND for a malformed or unknown ID', async () => {
      for (const bad of ['not-an-id', '00000000-0000-4000-8000-000000000000']) {
        const error = await errorOf(deactivateEmployee(getDb(), priya, bad, null));
        expect(error.extensions['code'], bad).toBe('NOT_FOUND');
      }
    });

    it.each<[string, string | null, string]>([
      ['no new manager', null, CHOOSE_REASSIGN_TARGET],
      ['a malformed ID', 'x', MANAGER_OUTSIDE_TEAM],
      ['the person themself', 'ravi', MANAGER_OUTSIDE_TEAM],
      ['one of their reports', 'tom', MANAGER_OUTSIDE_TEAM],
      ['an inactive manager', 'rachel', MANAGER_OUTSIDE_TEAM],
      ['someone who is not a manager', 'nina', MANAGER_OUTSIDE_TEAM],
    ])('needs a suitable manager for their reports: refuses %s', (_name, target, message) =>
      inRollback(async (tx) => {
        const targetId = target === null || target === 'x' ? target : id(target);
        const error = await errorOf(deactivateEmployee(tx, priya, id('ravi'), targetId));
        expect(error.extensions).toMatchObject({
          code: 'BAD_USER_INPUT',
          fieldErrors: { reassignReportsTo: message },
        });
        expect((await row(tx, 'ravi')).isActive).toBe(true);
      }),
    );

    it('needs no new manager for someone with no active reports', () =>
      inRollback(async (tx) => {
        const nina = await deactivateEmployee(tx, priya, id('nina'), null);
        expect(nina).toMatchObject({ isActive: false });
        expect(nina.deactivatedAt).toBeInstanceOf(Date);
      }));

    it('moves Ravi’s reports and their pending requests to Hannah, and cancels his own', () =>
      inRollback(async (tx) => {
        const allowancesBefore = await tx
          .select()
          .from(leaveAllowances)
          .where(eq(leaveAllowances.employeeId, id('ravi')));
        await deactivateEmployee(tx, priya, id('ravi'), id('hannah'));

        for (const key of ['aisha', 'tom', 'mia']) {
          expect((await row(tx, key)).managerId, key).toBe(id('hannah'));
        }
        const [tomPending] = await tx
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.id, seedId('leave-request', 'tom-pending')));
        expect(tomPending).toMatchObject({ status: 'PENDING', approverId: id('hannah') });
        const [raviPending] = await tx
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.id, seedId('leave-request', 'ravi-pending')));
        expect(raviPending?.status).toBe('CANCELLED');
        expect(raviPending?.cancelledAt).toBeInstanceOf(Date);
        const [raviApproved] = await tx
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.id, seedId('leave-request', 'ravi-vacation')));
        expect(raviApproved?.status).toBe('APPROVED');
        expect(
          await tx
            .select()
            .from(leaveAllowances)
            .where(eq(leaveAllowances.employeeId, id('ravi'))),
        ).toEqual(allowancesBefore);
        expect(await row(tx, 'ravi')).toMatchObject({ isActive: false, managerId: id('marcus') });
      }));

    it('takes Ravi out of the directory, the org chart and Who’s out, but keeps his post', () =>
      inRollback(async (tx) => {
        const { from, to } = await addUpcomingLeave(tx);
        const QUERY = `query ($from: Date!, $to: Date!, $post: ID!) {
          employees(filter: { search: "Kumar" }) { edges { node { id } } }
          orgChart { id }
          whosOut(from: $from, to: $to) { employee { id } }
          announcement(id: $post) { author { displayName } }
        }`;
        const variables = { from, to, post: seedId('announcement', 'on-call-rotation') };
        type Data = {
          employees: { edges: { node: { id: string } }[] };
          orgChart: { id: string }[];
          whosOut: { employee: { id: string } }[];
          announcement: { author: { displayName: string } };
        };
        const before = (await execute('demo-employee', QUERY, variables, tx)).data as Data;
        expect(before.employees.edges.map((e) => e.node.id)).toEqual([id('ravi')]);
        expect(before.orgChart.map((e) => e.id)).toContain(id('ravi'));
        expect(before.whosOut.map((a) => a.employee.id)).toContain(id('ravi'));

        await deactivateEmployee(tx, priya, id('ravi'), id('hannah'));

        const result = await execute('demo-employee', QUERY, variables, tx);
        expect(result.errors).toBeUndefined();
        const after = result.data as Data;
        expect(after.employees.edges).toEqual([]);
        expect(after.orgChart.map((e) => e.id)).not.toContain(id('ravi'));
        expect(after.whosOut.map((a) => a.employee.id)).not.toContain(id('ravi'));
        expect(after.announcement.author.displayName).toBe('Ravi Kumar');
      }));
  });

  describe('stray requests', () => {
    it('moves any pending request waiting on them to its requester’s manager, and counts it', () =>
      inRollback(async (tx) => {
        // Nina's request somehow waits on Ravi, not on Jordan, her manager.
        const year = yearOf(today()) + 1;
        const [stray] = await tx
          .insert(leaveRequests)
          .values({
            employeeId: id('nina'),
            leaveType: 'VACATION',
            startDate: isoDate(year, 4, 6),
            endDate: isoDate(year, 4, 6),
            halfDays: 2,
            approverId: id('ravi'),
          })
          .returning();
        const impact = await deactivationImpact(tx, id('ravi'), today());
        expect(impact.waitingOnThemCount).toBe(2); // Tom's and Nina's.
        await deactivateEmployee(tx, priya, id('ravi'), id('hannah'));
        const [moved] = await tx
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.id, stray!.id));
        expect(moved?.approverId).toBe(id('jordan'));
        const waiting = await tx
          .select()
          .from(leaveRequests)
          .where(
            and(eq(leaveRequests.approverId, id('ravi')), eq(leaveRequests.status, 'PENDING')),
          );
        expect(waiting).toEqual([]);
      }));
  });

  describe('reactivateEmployee', () => {
    it('brings Ian back under his old manager, with the allowances he is missing', () =>
      inRollback(async (tx) => {
        const nextYear = yearOf(today()) + 1;
        await tx
          .delete(leaveAllowances)
          .where(
            and(eq(leaveAllowances.employeeId, id('ian')), eq(leaveAllowances.year, nextYear)),
          );
        const ian = await reactivateEmployee(tx, id('ian'), null, today());
        expect(ian).toMatchObject({ isActive: true, deactivatedAt: null, managerId: id('hannah') });
        const years = await tx
          .select({ year: leaveAllowances.year })
          .from(leaveAllowances)
          .where(eq(leaveAllowances.employeeId, id('ian')));
        expect(years.filter((y) => y.year === nextYear)).toHaveLength(3);
      }));

    it('uses a chosen manager even when the old one could take them', () =>
      inRollback(async (tx) => {
        const ian = await reactivateEmployee(tx, id('ian'), id('jordan'), today());
        expect(ian.managerId).toBe(id('jordan'));
      }));

    it('needs a new manager when the old one has left, or can no longer manage', () =>
      inRollback(async (tx) => {
        await tx
          .update(employees)
          .set({ role: 'EMPLOYEE' })
          .where(eq(employees.id, id('hannah')));
        let error = await errorOf(reactivateEmployee(tx, id('ian'), null, today()));
        expect(error.extensions).toMatchObject({ fieldErrors: { managerId: OLD_MANAGER_CANT } });

        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, id('hannah')));
        error = await errorOf(reactivateEmployee(tx, id('ian'), null, today()));
        expect(error.extensions).toMatchObject({
          code: 'BAD_USER_INPUT',
          fieldErrors: { managerId: OLD_MANAGER_INACTIVE },
        });
        const ian = await reactivateEmployee(tx, id('ian'), id('marcus'), today());
        expect(ian.managerId).toBe(id('marcus'));
      }));

    it.each<[string, string]>([
      ['a malformed ID', 'x'],
      ['an inactive manager', 'rachel'],
      ['someone who is not a manager', 'leo'],
      ['the person themself', 'ian'],
    ])('rejects %s as the chosen manager', (_name, key) =>
      inRollback(async (tx) => {
        const managerId = key === 'x' ? key : id(key);
        const error = await errorOf(reactivateEmployee(tx, id('ian'), managerId, today()));
        expect(error.extensions).toMatchObject({
          code: 'BAD_USER_INPUT',
          fieldErrors: { managerId: MANAGER_OUTSIDE_TEAM },
        });
      }),
    );

    it('is CONFLICT for someone already active, and NOT_FOUND for an unknown ID', async () => {
      let error = await errorOf(reactivateEmployee(getDb(), id('nina'), null, today()));
      expect([error.extensions['code'], error.message]).toEqual(['CONFLICT', ALREADY_ACTIVE]);
      for (const bad of ['not-an-id', '00000000-0000-4000-8000-000000000000']) {
        error = await errorOf(reactivateEmployee(getDb(), bad, null, today()));
        expect(error.extensions['code'], bad).toBe('NOT_FOUND');
      }
    });

    it('leaves cancelled requests cancelled and moved reports moved', () =>
      inRollback(async (tx) => {
        await deactivateEmployee(tx, priya, id('ravi'), id('hannah'));
        const ravi = await reactivateEmployee(tx, id('ravi'), null, today());
        expect(ravi).toMatchObject({ isActive: true, managerId: id('marcus') });
        const [pending] = await tx
          .select()
          .from(leaveRequests)
          .where(eq(leaveRequests.id, seedId('leave-request', 'ravi-pending')));
        expect(pending?.status).toBe('CANCELLED');
        expect((await row(tx, 'tom')).managerId).toBe(id('hannah'));
      }));
  });

  describe('races, on two connections', () => {
    let a: { db: Db; pool: pg.Pool };
    let b: { db: Db; pool: pg.Pool };
    let people: (typeof employees.$inferSelect)[] = [];
    let requests: (typeof leaveRequests.$inferSelect)[] = [];

    beforeAll(async () => {
      a = createDb(config.DATABASE_URL!);
      b = createDb(config.DATABASE_URL!);
      people = await getDb().select().from(employees);
      requests = await getDb().select().from(leaveRequests);
    });
    // Put back every employee's manager, role and status, and every request's status and approver.
    afterEach(async () => {
      for (const p of people) {
        await getDb()
          .update(employees)
          .set({
            managerId: p.managerId,
            role: p.role,
            isActive: p.isActive,
            deactivatedAt: p.deactivatedAt,
          })
          .where(eq(employees.id, p.id));
      }
      for (const r of requests) {
        await getDb()
          .update(leaveRequests)
          .set({ status: r.status, approverId: r.approverId, cancelledAt: r.cancelledAt })
          .where(eq(leaveRequests.id, r.id));
      }
    });
    afterAll(async () => {
      await a.pool.end();
      await b.pool.end();
    });

    /** Runs `first` on `a`, and `second` on `b` while `first`'s transaction holds the lock. */
    async function whileLocked(
      first: (tx: Db) => Promise<unknown>,
      second: () => Promise<unknown>,
    ): Promise<GraphQLError> {
      let pending: Promise<unknown> | undefined;
      await a.db.transaction(async (tx) => {
        await first(tx);
        pending = second();
        pending.catch(() => {}); // Checked below; don't count it as unhandled meanwhile.
        await waitUntilBlockedBy(tx, 'The second change');
      });
      return errorOf(pending!);
    }

    it('lets only one of two admins deactivate the same person', async () => {
      const error = await whileLocked(
        (tx) => deactivateEmployee(tx, priya, id('nina'), null),
        () => deactivateEmployee(b.db, priya, id('nina'), null),
      );
      expect([error.extensions['code'], error.message]).toEqual(['CONFLICT', ALREADY_DEACTIVATED]);
    });

    it('is CONFLICT when the chosen new manager leaves during a deactivation', async () => {
      const error = await whileLocked(
        (tx) => deactivateEmployee(tx, priya, id('hannah'), id('marcus')),
        () => deactivateEmployee(b.db, priya, id('ravi'), id('hannah')),
      );
      expect([error.extensions['code'], error.message]).toEqual(['CONFLICT', ORG_CHANGED]);
      expect((await row(getDb(), 'ravi')).isActive).toBe(true);
      // Tried again, it fails both times: the normal field error.
      const again = await errorOf(deactivateEmployee(b.db, priya, id('ravi'), id('hannah')));
      expect(again.extensions).toMatchObject({
        fieldErrors: { reassignReportsTo: MANAGER_OUTSIDE_TEAM },
      });
    });

    it('is CONFLICT when someone with no reports gains one during a deactivation', async () => {
      // Another admin moves Leo under Nina (made a manager) while Nina is being deactivated.
      const error = await whileLocked(
        async (tx) => {
          await tx
            .update(employees)
            .set({ role: 'MANAGER' })
            .where(eq(employees.id, id('nina')));
          await tx
            .update(employees)
            .set({ managerId: id('nina') })
            .where(eq(employees.id, id('leo')));
        },
        () => deactivateEmployee(b.db, priya, id('nina'), null),
      );
      expect([error.extensions['code'], error.message]).toEqual(['CONFLICT', ORG_CHANGED]);
      expect((await row(getDb(), 'nina')).isActive).toBe(true);
      // Tried again, she had reports before the lock too: the normal field error.
      const again = await errorOf(deactivateEmployee(b.db, priya, id('nina'), null));
      expect(again.extensions).toMatchObject({
        code: 'BAD_USER_INPUT',
        fieldErrors: { reassignReportsTo: CHOOSE_REASSIGN_TARGET },
      });
    });

    it('is CONFLICT when the chosen manager leaves during a reactivation', async () => {
      const error = await whileLocked(
        (tx) => deactivateEmployee(tx, priya, id('hannah'), id('marcus')),
        () => reactivateEmployee(b.db, id('rachel'), id('hannah'), today()),
      );
      expect([error.extensions['code'], error.message]).toEqual(['CONFLICT', ORG_CHANGED]);
      expect((await row(getDb(), 'rachel')).isActive).toBe(false);
    });
  });

  describe('through GraphQL', () => {
    it.each(['demo-employee', 'demo-manager'])(
      'refuses %s the preview and the mutations, before the ID, changing nothing',
      (username) =>
        inRollback(async (tx) => {
          for (const query of [
            `{ deactivationImpact(id: "${id('nina')}") { pendingRequestCount } }`,
            `{ deactivationImpact(id: "not-an-id") { pendingRequestCount } }`,
            `mutation { deactivateEmployee(id: "${id('nina')}") { id } }`,
            `mutation { deactivateEmployee(id: "not-an-id") { id } }`,
            `mutation { reactivateEmployee(id: "${id('ian')}") { id } }`,
            `mutation { reactivateEmployee(id: "not-an-id") { id } }`,
          ]) {
            const result = await execute(username, query, {}, tx);
            expect(
              result.errors?.map((e) => e.extensions?.['code']),
              query,
            ).toEqual(['FORBIDDEN']);
          }
          expect((await row(tx, 'nina')).isActive).toBe(true);
          expect((await row(tx, 'ian')).isActive).toBe(false);
        }),
    );

    it('returns the preview and the deactivated record', () =>
      inRollback(async (tx) => {
        const preview = await execute(
          'demo-admin',
          `{ deactivationImpact(id: "${id('ravi')}") {
            activeDirectReports { displayName } pendingRequestCount waitingOnThemCount upcomingApprovedCount
          } }`,
          {},
          tx,
        );
        expect(preview.errors).toBeUndefined();
        expect(preview.data).toEqual({
          deactivationImpact: {
            activeDirectReports: [
              { displayName: 'Tom Becker' },
              { displayName: 'Aisha Bello' },
              { displayName: 'Mia Torres' },
            ],
            pendingRequestCount: 1,
            waitingOnThemCount: 1,
            upcomingApprovedCount: 0,
          },
        });
        const result = await execute(
          'demo-admin',
          `mutation ($id: ID!, $to: ID) {
            deactivateEmployee(id: $id, reassignReportsTo: $to) { status canDeactivate activeDirectReportCount }
          }`,
          { id: id('ravi'), to: id('hannah') },
          tx,
        );
        expect(result.errors).toBeUndefined();
        expect(result.data).toEqual({
          deactivateEmployee: {
            status: 'DEACTIVATED',
            canDeactivate: false,
            activeDirectReportCount: 0,
          },
        });
        expect(
          await tx
            .select({ id: employees.id })
            .from(employees)
            .where(and(eq(employees.managerId, id('ravi')), eq(employees.isActive, true))),
        ).toEqual([]);
      }));
  });
});
