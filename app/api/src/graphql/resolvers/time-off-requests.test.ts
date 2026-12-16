// leaveRequestPreview, requestTimeOff, cancelTimeOffRequest and myLeaveRequests through GraphQL,
// signed in as the demo users. Dates are working days counted from today (seeded leave is
// relative to the day the tests run); writes happen in rolled-back transactions.
import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../config';
import { getDb, type Db } from '../../db/client';
import { holidays, leaveRequests } from '../../db/schema';
import { seedId } from '../../db/seed/build';
import { addDays, isWeekend, today, yearOf } from '../../time-off/company-date';
import { addWorkingDays, countHalfDays } from '../../time-off/working-days';
import { buildContext } from '../context';
import { createApolloServer } from '../server';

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

const REQUEST_FIELDS = `id type startDate endDate startsMidday endsMidday days note status
  employee { id } approver { id displayName } decidedBy { id } decidedAt decisionNote cancelledAt submittedAt canCancel`;

const PREVIEW = `query ($input: LeaveRequestInput!) {
  leaveRequestPreview(input: $input) {
    days remainingAfter holidays { date name } approver { id displayName } problems { field message }
  }
}`;
const REQUEST = `mutation ($input: LeaveRequestInput!) { requestTimeOff(input: $input) { ${REQUEST_FIELDS} } }`;
const CANCEL = `mutation ($id: ID!) { cancelTimeOffRequest(id: $id) { ${REQUEST_FIELDS} } }`;
const MINE = `query ($when: LeaveRequestsWhen) { myLeaveRequests(when: $when) { ${REQUEST_FIELDS} } }`;
const BALANCES = `query ($year: Int) { myLeaveBalances(year: $year) { type pending remaining } }`;

type Preview = {
  days: number;
  remainingAfter: number;
  holidays: { date: string; name: string }[];
  approver: { id: string; displayName: string } | null;
  problems: { field: string; message: string }[];
};
type Request = Record<string, unknown> & { id: string; status: string; canCancel: boolean };

const sam = seedId('employee', 'sam');
const jordan = seedId('employee', 'jordan');
const marcus = seedId('employee', 'marcus');

describe.runIf(config.DATABASE_URL)('time off requests through GraphQL (integration)', () => {
  let holidayDates: Set<string>;
  let workday: (n: number) => string;

  beforeAll(async () => {
    const rows = await getDb().select({ date: holidays.date }).from(holidays);
    holidayDates = new Set(rows.map((row) => row.date));
    workday = (n) => addWorkingDays(today(), n, holidayDates);
  });

  describe('the preview and the mutation report the same problems', () => {
    /** A Saturday far past the seeded leave: with the Sunday after it, no working days. */
    const weekend = () => {
      let day = workday(100);
      while (!isWeekend(day)) day = addDays(day, 1);
      return { startDate: day, endDate: addDays(day, 1) };
    };
    const samPending = async () => {
      const [row] = await getDb()
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.id, seedId('leave-request', 'sam-pending')));
      assert(row);
      return { startDate: row.startDate, endDate: row.startDate };
    };

    it.each<[string, () => Promise<Record<string, unknown>> | Record<string, unknown>, string[]]>([
      [
        'the end is before the start',
        () => ({ startDate: workday(101), endDate: workday(100) }),
        ['endDate'],
      ],
      [
        'it starts yesterday',
        () => ({ startDate: addDays(today(), -1), endDate: workday(1) }),
        ['startDate'],
      ],
      [
        'a sick day starts 31 days ago',
        () => ({ type: 'SICK', startDate: addDays(today(), -31), endDate: today() }),
        ['startDate'],
      ],
      [
        'it starts after next year',
        () => {
          const day = `${yearOf(today()) + 2}-01-04`;
          return { startDate: day, endDate: day };
        },
        ['startDate'],
      ],
      [
        'it is 61 days long',
        () => ({ startDate: workday(100), endDate: addDays(workday(100), 60) }),
        ['endDate'],
      ],
      ['it is all weekend', weekend, ['endDate']],
      [
        'a single day starts and ends at midday',
        () => ({
          startDate: workday(100),
          endDate: workday(100),
          startsMidday: true,
          endsMidday: true,
        }),
        ['endsMidday'],
      ],
      ['it overlaps your own pending request', samPending, ['startDate']],
      [
        'it needs more than the balance',
        () => ({ type: 'PERSONAL', startDate: workday(100), endDate: workday(109) }),
        ['type'],
      ],
      [
        'the note is too long',
        () => ({ startDate: workday(100), endDate: workday(100), note: 'a'.repeat(501) }),
        ['note'],
      ],
      [
        'several rules fail',
        () => ({
          type: 'PERSONAL',
          startDate: workday(100),
          endDate: workday(109),
          note: 'a'.repeat(501),
        }),
        ['note', 'type'],
      ],
    ])('when %s', async (_name, fields, expectedFields) => {
      const input = { type: 'VACATION', ...(await fields()) };
      const preview = await execute('demo-employee', PREVIEW, { input });
      expect(preview.errors).toBeUndefined();
      const { problems } = (preview.data as { leaveRequestPreview: Preview }).leaveRequestPreview;
      const asErrors = Object.fromEntries(problems.map((p) => [p.field, p.message]));
      expect(Object.keys(asErrors).toSorted()).toEqual(expectedFields);

      const mutation = await execute('demo-employee', REQUEST, { input });
      expect(mutation.data).toBeNull();
      expect(mutation.errors?.[0]).toMatchObject({
        message: problems[0]?.message,
        extensions: { code: 'BAD_USER_INPUT', fieldErrors: asErrors },
      });
    });
  });

  describe('leaveRequestPreview', () => {
    it('gives the cost, the holidays in the range, the balance after and the approver', async () => {
      // The first weekday holiday past the seeded leave, and the two working days after it.
      let holiday = workday(100);
      while (!holidayDates.has(holiday) || isWeekend(holiday)) holiday = addDays(holiday, 1);
      const range = {
        startDate: holiday,
        endDate: addWorkingDays(holiday, 1, holidayDates),
        startsMidday: false,
        endsMidday: false,
      };
      const { halfDays, holidays: inRange } = countHalfDays(range, holidayDates);
      const year = yearOf(holiday);
      const balances = await execute('demo-employee', BALANCES, { year });
      const vacation = (balances.data as { myLeaveBalances: { remaining: number }[] })
        .myLeaveBalances[0]!;

      const result = await execute('demo-employee', PREVIEW, {
        input: { type: 'VACATION', startDate: range.startDate, endDate: range.endDate },
      });
      expect(result.errors).toBeUndefined();
      const preview = (result.data as { leaveRequestPreview: Preview }).leaveRequestPreview;
      expect(preview).toEqual({
        days: halfDays / 2,
        remainingAfter: vacation.remaining - halfDays / 2,
        holidays: inRange.map((date) => ({ date, name: expect.any(String) as unknown })),
        approver: { id: jordan, displayName: 'Jordan Reyes' },
        problems: [],
      });
      expect(preview.holidays.length).toBeGreaterThan(0);
    });

    it('lists teammates who are out, with no way to ask for their leave type', () =>
      withRollback(async (tx) => {
        const day = workday(100);
        const [row] = await tx
          .insert(leaveRequests)
          .values({
            employeeId: seedId('employee', 'nina'),
            leaveType: 'SICK',
            startDate: day,
            endDate: day,
            halfDays: 2,
            status: 'APPROVED',
            decidedById: jordan,
            decidedAt: new Date(),
          })
          .returning();
        const query = `query ($input: LeaveRequestInput!) {
          leaveRequestPreview(input: $input) {
            teammatesOut { id employee { displayName } startDate endDate startsMidday endsMidday }
          }
        }`;
        const result = await execute(
          'demo-employee',
          query,
          { input: { type: 'VACATION', startDate: day, endDate: day } },
          tx,
        );
        expect(result.errors).toBeUndefined();
        expect(result.data).toEqual({
          leaveRequestPreview: {
            teammatesOut: [
              {
                id: row!.id,
                employee: { displayName: 'Nina Alvarez' },
                startDate: day,
                endDate: day,
                startsMidday: false,
                endsMidday: false,
              },
            ],
          },
        });

        // Invalid dates: nothing to look up.
        const invalid = await execute(
          'demo-employee',
          query,
          { input: { type: 'VACATION', startDate: day, endDate: addDays(day, -1) } },
          tx,
        );
        expect(invalid.data).toEqual({ leaveRequestPreview: { teammatesOut: [] } });

        // The Absence type has no field for the type or the note.
        const leak = await execute(
          'demo-employee',
          'query ($input: LeaveRequestInput!) { leaveRequestPreview(input: $input) { teammatesOut { type } } }',
          { input: { type: 'VACATION', startDate: day, endDate: day } },
          tx,
        );
        expect(leak.errors?.[0]?.extensions?.['code']).toBe('GRAPHQL_VALIDATION_FAILED');
      }));

    it("names each viewer's own manager as the approver", async () => {
      const input = { type: 'SICK', startDate: workday(100), endDate: workday(100) };
      const result = await execute('demo-manager', PREVIEW, { input });
      expect(
        (result.data as { leaveRequestPreview: Preview }).leaveRequestPreview.approver?.id,
      ).toBe(marcus);
    });

    it('saves nothing', async () => {
      const count = () => getDb().$count(leaveRequests);
      const before = await count();
      await execute('demo-employee', PREVIEW, {
        input: { type: 'VACATION', startDate: workday(100), endDate: workday(100) },
      });
      expect(await count()).toBe(before);
    });
  });

  it("requests, lists and cancels Sam's time off, moving the balance", () =>
    withRollback(async (tx) => {
      const input = {
        type: 'VACATION',
        startDate: workday(100),
        endDate: workday(101),
        startsMidday: true,
        note: '  Long weekend  ',
      };
      const year = yearOf(input.startDate);
      const pendingDays = async () => {
        const result = await execute('demo-employee', BALANCES, { year }, tx);
        return (result.data as { myLeaveBalances: { pending: number }[] }).myLeaveBalances[0]!
          .pending;
      };
      const before = await pendingDays();

      const created = await execute('demo-employee', REQUEST, { input }, tx);
      expect(created.errors).toBeUndefined();
      const request = (created.data as { requestTimeOff: Request }).requestTimeOff;
      expect(request).toMatchObject({
        type: 'VACATION',
        startDate: workday(100),
        endDate: workday(101),
        startsMidday: true,
        endsMidday: false,
        days: 1.5,
        note: 'Long weekend',
        status: 'PENDING',
        employee: { id: sam },
        approver: { id: jordan, displayName: 'Jordan Reyes' },
        decidedBy: null,
        decidedAt: null,
        decisionNote: null,
        cancelledAt: null,
        canCancel: true,
      });
      expect(new Date(request['submittedAt'] as string).toISOString()).toBe(request['submittedAt']);
      expect(await pendingDays()).toBe(before + 1.5);

      const upcoming = await execute('demo-employee', MINE, {}, tx);
      const listed = (upcoming.data as { myLeaveRequests: Request[] }).myLeaveRequests;
      expect(listed.find((r) => r.id === request.id)).toEqual(request);

      // Jordan can't cancel it, and doesn't learn that it exists.
      const byJordan = await execute('demo-manager', CANCEL, { id: request.id }, tx);
      expect(byJordan.errors?.[0]?.extensions?.['code']).toBe('NOT_FOUND');

      const cancelled = await execute('demo-employee', CANCEL, { id: request.id }, tx);
      expect(cancelled.errors).toBeUndefined();
      const cancelledRequest = (cancelled.data as { cancelTimeOffRequest: Request })
        .cancelTimeOffRequest;
      expect(cancelledRequest).toMatchObject({
        id: request.id,
        status: 'CANCELLED',
        canCancel: false,
      });
      // An ISO 8601 timestamp from now (the transaction's start), and never before submitting.
      const cancelledAt = cancelledRequest['cancelledAt'] as string;
      expect(new Date(cancelledAt).toISOString()).toBe(cancelledAt);
      expect(Math.abs(Date.parse(cancelledAt) - Date.now())).toBeLessThan(60_000);
      expect(Date.parse(cancelledAt)).toBeGreaterThanOrEqual(
        Date.parse(request['submittedAt'] as string),
      );
      expect(await pendingDays()).toBe(before);

      const again = await execute('demo-employee', CANCEL, { id: request.id }, tx);
      expect(again.errors?.[0]).toMatchObject({
        message: 'This request has already been cancelled.',
        extensions: { code: 'CONFLICT' },
      });
    }));

  it('refuses to cancel a decided request with CONFLICT', async () => {
    const result = await execute('demo-employee', CANCEL, {
      id: seedId('leave-request', 'sam-upcoming-vacation'),
    });
    expect(result.errors?.[0]).toMatchObject({
      message: 'This request has already been decided.',
      extensions: { code: 'CONFLICT' },
    });
  });

  describe('myLeaveRequests', () => {
    it.each<[string | undefined]>([[undefined], ['UPCOMING'], ['PAST'], ['ALL']])(
      'lists only the viewer’s own requests (when: %s), cancellable only while pending',
      async (when) => {
        const result = await execute('demo-employee', MINE, when ? { when } : {});
        expect(result.errors).toBeUndefined();
        const requests = (result.data as { myLeaveRequests: Request[] }).myLeaveRequests;
        expect(requests.length).toBeGreaterThan(0);
        for (const request of requests) {
          expect(request['employee']).toEqual({ id: sam });
          expect(request.canCancel).toBe(request.status === 'PENDING');
          expect(request['cancelledAt'] !== null, request.id).toBe(request.status === 'CANCELLED');
        }
      },
    );

    it('gives when a cancelled request was cancelled', async () => {
      const result = await execute('demo-employee', MINE, { when: 'ALL' });
      const requests = (result.data as { myLeaveRequests: Request[] }).myLeaveRequests;
      const cancelled = requests.find(
        (request) => request.id === seedId('leave-request', 'sam-long-weekend'),
      );
      expect(cancelled).toMatchObject({ status: 'CANCELLED', decidedAt: null });
      const cancelledAt = cancelled?.['cancelledAt'] as string;
      expect(new Date(cancelledAt).toISOString()).toBe(cancelledAt);
      expect(Date.parse(cancelledAt)).toBeGreaterThanOrEqual(
        Date.parse(cancelled?.['submittedAt'] as string),
      );
    });

    it('treats an explicit null as UPCOMING', async () => {
      const byDefault = await execute('demo-employee', MINE, {});
      const byNull = await execute('demo-employee', MINE, { when: null });
      expect(byNull.data).toEqual(byDefault.data);
    });
  });
});
