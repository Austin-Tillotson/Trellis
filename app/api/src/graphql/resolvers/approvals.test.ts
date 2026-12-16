// approvalQueue, recentDecisions, approveTimeOffRequest and denyTimeOffRequest through GraphQL,
// signed in as the demo users, plus the guards on LeaveRequest.type and note. Seeded requests
// are found by their seed keys; writes happen in rolled-back transactions.
import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import { employees, leaveRequests, type LeaveRequestRow } from '../../db/schema';
import { seedId } from '../../db/seed/build';
import type { GraphQLContext } from '../context';
import { buildContext } from '../context';
import { createApolloServer } from '../server';
import { timeOffResolvers } from './time-off';

async function execute(
  username: string,
  query: string,
  variables: Record<string, unknown> = {},
  db: Db = getDb(),
) {
  const response = await createApolloServer().executeOperation(
    { query, variables },
    { contextValue: await buildContext({ username }, db) },
  );
  assert(response.body.kind === 'single');
  return response.body.singleResult;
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

const FIELDS = 'id type note status decisionNote decidedBy { id } employee { displayName }';
const QUEUE = `{ approvalQueue { ${FIELDS} } }`;
const RECENT = `query ($first: Int) { recentDecisions(first: $first) { ${FIELDS} } }`;
const APPROVE = `mutation ($id: ID!, $note: String) { approveTimeOffRequest(id: $id, note: $note) { ${FIELDS} } }`;
const DENY = `mutation ($id: ID!, $reason: String!) { denyTimeOffRequest(id: $id, reason: $reason) { ${FIELDS} } }`;
const MINE = `query { myLeaveRequests(when: ALL) { ${FIELDS} } }`;

type Request = { id: string; status: string; decisionNote: string | null };
const seeded = (key: string) => seedId('leave-request', key);
const jordan = seedId('employee', 'jordan');

describe.runIf(config.DATABASE_URL)('approvals through GraphQL (integration)', () => {
  it('shows Jordan the requests from Nina, Sam and Leo, oldest first, with type and note', async () => {
    const result = await execute('demo-manager', QUEUE);
    expect(result.errors).toBeUndefined();
    const queue = (result.data as { approvalQueue: (Request & Record<string, unknown>)[] })
      .approvalQueue;
    expect(queue.map((r) => r['employee'])).toEqual([
      { displayName: 'Nina Alvarez' },
      { displayName: 'Sam Chen' },
      { displayName: 'Leo Park' },
    ]);
    expect(queue[0]).toMatchObject({ type: 'VACATION', note: 'Ski trip with my sister.' });
  });

  it('gives the impact to the approver only, and only while pending', () =>
    withRollback(async (tx) => {
      const IMPACT = `{ myLeaveRequests(when: ALL) { id status impact { teamSize } } }`;
      const queue = await execute(
        'demo-manager',
        `{ approvalQueue { id impact { teamSize overlapsYourLeave } } }`,
        {},
        tx,
      );
      const nina = (queue.data as { approvalQueue: { id: string; impact: unknown }[] })
        .approvalQueue[0];
      expect(nina).toEqual({
        id: seeded('nina-pending'),
        impact: { teamSize: 3, overlapsYourLeave: true },
      });

      // Sam, the requester, never sees it on his own requests.
      const mine = await execute('demo-employee', IMPACT, {}, tx);
      const own = (mine.data as { myLeaveRequests: { impact: unknown }[] }).myLeaveRequests;
      expect(own.length).toBeGreaterThan(0);
      expect(own.every((r) => r.impact === null)).toBe(true);

      // Once decided, it's gone for the approver too.
      const decided = await execute(
        'demo-manager',
        `mutation ($id: ID!) { approveTimeOffRequest(id: $id) { status impact { teamSize } } }`,
        { id: seeded('nina-pending') },
        tx,
      );
      expect(decided.data).toEqual({ approveTimeOffRequest: { status: 'APPROVED', impact: null } });
    }));

  it('gives Sam an empty queue', async () => {
    const result = await execute('demo-employee', QUEUE);
    expect(result.data).toEqual({ approvalQueue: [] });
  });

  it('lets Jordan approve one and deny another; both leave the queue, and Sam sees the outcome', () =>
    withRollback(async (tx) => {
      const approved = await execute(
        'demo-manager',
        APPROVE,
        { id: seeded('sam-pending'), note: 'Have fun!' },
        tx,
      );
      expect(approved.errors).toBeUndefined();
      expect(approved.data).toMatchObject({
        approveTimeOffRequest: {
          status: 'APPROVED',
          decisionNote: 'Have fun!',
          decidedBy: { id: jordan },
        },
      });
      const denied = await execute(
        'demo-manager',
        DENY,
        { id: seeded('leo-pending'), reason: '  Release week.  ' },
        tx,
      );
      expect(denied.data).toMatchObject({
        denyTimeOffRequest: { status: 'DENIED', decisionNote: 'Release week.' },
      });

      const queue = await execute('demo-manager', QUEUE, {}, tx);
      expect((queue.data as { approvalQueue: Request[] }).approvalQueue.map((r) => r.id)).toEqual([
        seeded('nina-pending'),
      ]);
      const recent = await execute('demo-manager', RECENT, { first: 2 }, tx);
      expect(
        (recent.data as { recentDecisions: Request[] }).recentDecisions.map((r) => r.id).toSorted(),
      ).toEqual([seeded('sam-pending'), seeded('leo-pending')].toSorted());

      const mine = await execute('demo-employee', MINE, {}, tx);
      const own = (mine.data as { myLeaveRequests: Request[] }).myLeaveRequests.find(
        (r) => r.id === seeded('sam-pending'),
      );
      expect(own).toMatchObject({ status: 'APPROVED', decisionNote: 'Have fun!' });
    }));

  it('gives Sam NOT_FOUND for any approval, including his own request', async () => {
    for (const key of ['nina-pending', 'sam-pending']) {
      const result = await execute('demo-employee', APPROVE, { id: seeded(key) });
      expect(result.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');
    }
  });

  it('gives CONFLICT for deciding twice', () =>
    withRollback(async (tx) => {
      await execute('demo-manager', DENY, { id: seeded('nina-pending'), reason: 'No.' }, tx);
      const again = await execute('demo-manager', APPROVE, { id: seeded('nina-pending') }, tx);
      expect(again.errors?.[0]).toMatchObject({
        message: 'This request has already been decided.',
        extensions: { code: 'CONFLICT' },
      });
    }));

  it.each<[string, string]>([
    ['', 'Give a reason.'],
    ['a'.repeat(501), 'Keep the reason under 500 characters.'],
  ])('rejects the deny reason %j with a field error', async (reason, message) => {
    const result = await execute('demo-manager', DENY, { id: seeded('nina-pending'), reason });
    expect(result.errors?.[0]).toMatchObject({
      message,
      extensions: { code: 'BAD_USER_INPUT', fieldErrors: { reason: message } },
    });
    const [row] = await getDb()
      .select({ status: leaveRequests.status })
      .from(leaveRequests)
      .where(eq(leaveRequests.id, seeded('nina-pending')));
    expect(row?.status).toBe('PENDING');
  });

  it('rejects an approve note over 500 characters, and recentDecisions out of range', async () => {
    const note = await execute('demo-manager', APPROVE, {
      id: seeded('nina-pending'),
      note: 'a'.repeat(501),
    });
    expect(note.errors?.[0]?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      fieldErrors: { note: 'Keep the note under 500 characters.' },
    });
    const recent = await execute('demo-manager', RECENT, { first: 51 });
    expect(recent.errors?.[0]?.extensions).toMatchObject({
      code: 'BAD_USER_INPUT',
      fieldErrors: { first: 'Pick a number from 1 to 50.' },
    });
  });
});

describe.runIf(config.DATABASE_URL)('LeaveRequest type and note guards', () => {
  // No query reaches someone else's request yet, so the field resolvers are called directly,
  // with the viewer each case needs.
  async function as(key: string): Promise<GraphQLContext> {
    const [viewer] = await getDb()
      .select()
      .from(employees)
      .where(eq(employees.id, seedId('employee', key)));
    assert(viewer);
    return { viewer } as GraphQLContext;
  }
  async function samPending(): Promise<LeaveRequestRow> {
    const [row] = await getDb()
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, seeded('sam-pending')));
    assert(row);
    return row;
  }
  const { type, note } = timeOffResolvers.LeaveRequest;

  it.each(['sam', 'jordan', 'priya'])('shows the type and note to %s', async (key) => {
    const row = await samPending();
    const ctx = await as(key);
    expect(type(row, {}, ctx)).toBe('VACATION');
    expect(note(row, {}, ctx)).toBe('Friend’s wedding in Portland.');
  });

  it.each(['nina', 'marcus'])(
    'throws FORBIDDEN for the type and hides the note from %s',
    async (key) => {
      const row = await samPending();
      const ctx = await as(key);
      expect(() => type(row, {}, ctx)).toThrow(
        expect.objectContaining({
          message: "You can't see the type of this request.",
          extensions: { code: 'FORBIDDEN' },
        }) as Error,
      );
      expect(note(row, {}, ctx)).toBeNull();
    },
  );
});
