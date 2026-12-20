// Creating and updating employees against Postgres, as Priya (the demo admin). The rule tests run
// in a transaction that is rolled back; the races need real commits on two connections, so they
// put back the reporting lines and approvers they change, and delete the requests they make.
import assert from 'node:assert';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { createDb, getDb, type Db } from '../db/client';
import {
  employeeSkills,
  employees,
  holidays,
  leaveAllowances,
  leaveRequests,
  type EmployeeRow,
} from '../db/schema';
import { seedId } from '../db/seed/build';
import { createLoaders } from '../graphql/loaders';
import { waitUntilBlockedBy } from '../test/locks';
import { addDays, isoDate, today, yearOf } from '../time-off/company-date';
import { formatRuleDate } from '../time-off/request-input';
import { submitRequest } from '../time-off/requests';
import { addWorkingDays } from '../time-off/working-days';
import { AVATAR_PALETTE } from './avatar-color';
import { createEmployee, isEmailTaken, ORG_CHANGED, updateEmployee } from './employee-writes';
import {
  CHOOSE_MANAGER,
  DEMO_LOCKED,
  EMAIL_TAKEN,
  HEAD_HAS_NO_MANAGER,
  MANAGER_OUTSIDE_TEAM,
  OWN_ROLE,
} from './org-rules';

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
const engineering = seedId('department', 'engineering');

/** The error a promise rejects with, failing the test if it resolves. */
async function errorOf(promise: Promise<unknown>): Promise<GraphQLError> {
  const error = await promise.then(
    () => assert.fail('expected an error'),
    (e: unknown) => e,
  );
  assert(error instanceof GraphQLError, String(error));
  return error;
}

/** The fieldErrors a promise rejects with, failing the test if it's anything but BAD_USER_INPUT. */
async function fieldErrorsOf(promise: Promise<unknown>): Promise<Record<string, string>> {
  const error = await errorOf(promise);
  expect(error.extensions['code'], error.message).toBe('BAD_USER_INPUT');
  return error.extensions['fieldErrors'] as Record<string, string>;
}

async function row(db: Db, key: string): Promise<EmployeeRow> {
  const [found] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, id(key)));
  assert(found, key);
  return found;
}

/** An `EmployeeInput` that keeps every field of `employee` but those in `change`. */
function inputOf(employee: EmployeeRow, change: Record<string, unknown> = {}) {
  return {
    firstName: employee.firstName,
    lastName: employee.lastName,
    preferredName: employee.preferredName,
    pronouns: employee.pronouns,
    email: employee.email,
    jobTitle: employee.jobTitle,
    role: employee.role,
    departmentId: employee.departmentId,
    managerId: employee.managerId,
    location: employee.location,
    hireDate: employee.hireDate,
    phone: employee.phone,
    ...change,
  };
}

/** Updates the seeded employee `key`, keeping every field but those in `change`. */
async function update(db: Db, key: string, change: Record<string, unknown>, viewer = priya) {
  return updateEmployee(db, viewer, id(key), inputOf(await row(db, key), change), today());
}

const newHire = {
  firstName: ' Ada ',
  lastName: 'Byron',
  email: ' Ada.Byron@Trellis.Example ',
  jobTitle: 'Software Engineer',
  role: 'EMPLOYEE',
  departmentId: engineering,
  managerId: id('jordan'),
  location: 'Denver',
  hireDate: today(),
};

async function allowanceYears(db: Db, employeeId: string) {
  const rows = await db
    .select({ year: leaveAllowances.year, type: leaveAllowances.leaveType })
    .from(leaveAllowances)
    .where(eq(leaveAllowances.employeeId, employeeId));
  return rows.map((r) => `${r.year} ${r.type}`).toSorted();
}

const threeTypes = (year: number) => [`${year} PERSONAL`, `${year} SICK`, `${year} VACATION`];

describe.runIf(config.DATABASE_URL)('employee writes (integration)', () => {
  describe('createEmployee', () => {
    it('adds an active employee with no login, a palette colour and two years of allowances', () =>
      inRollback(async (tx) => {
        const created = await createEmployee(tx, priya, newHire, today());
        expect(created).toMatchObject({
          firstName: 'Ada',
          email: 'ada.byron@trellis.example',
          managerId: id('jordan'),
          authUsername: null,
          isActive: true,
          deactivatedAt: null,
          preferredName: null,
          phone: null,
          bio: null,
        });
        expect(AVATAR_PALETTE).toContain(created.avatarColor);
        const year = yearOf(today());
        expect(await allowanceYears(tx, created.id)).toEqual([
          ...threeTypes(year),
          ...threeTypes(year + 1),
        ]);
      }));

    it('gives someone starting next year only that year’s allowances', () =>
      inRollback(async (tx) => {
        const hireDate = addDays(today(), 90);
        const created = await createEmployee(tx, priya, { ...newHire, hireDate }, today());
        const years = new Set((await allowanceYears(tx, created.id)).map((y) => y.slice(0, 4)));
        expect([...years].map(Number)).toEqual(
          yearOf(hireDate) > yearOf(today())
            ? [yearOf(hireDate)]
            : [yearOf(today()), yearOf(today()) + 1],
        );
      }));

    it('returns input problems on their own, before any org rule', () =>
      inRollback(async (tx) => {
        expect(
          await fieldErrorsOf(
            createEmployee(tx, priya, { ...newHire, firstName: '', managerId: null }, today()),
          ),
        ).toEqual({ firstName: 'Add a first name.' });
      }));

    it('needs a manager', () =>
      inRollback(async (tx) => {
        expect(
          await fieldErrorsOf(createEmployee(tx, priya, { ...newHire, managerId: null }, today())),
        ).toEqual({ managerId: CHOOSE_MANAGER });
      }));

    it.each([
      ['an active employee', 'sam'],
      ['a deactivated employee', 'ian'],
    ])('rejects an email %s uses, whatever its case', (_name, key) =>
      inRollback(async (tx) => {
        const { email } = await row(tx, key);
        expect(
          await fieldErrorsOf(
            createEmployee(tx, priya, { ...newHire, email: email.toUpperCase() }, today()),
          ),
        ).toEqual({ email: EMAIL_TAKEN });
      }),
    );

    it("recognises the email index's error, the guard behind the check", () =>
      inRollback(async (tx) => {
        const sam = await row(tx, 'sam');
        const error = await tx
          .update(employees)
          .set({ email: sam.email })
          .where(eq(employees.id, id('nina')))
          .then(
            () => assert.fail('expected a unique violation'),
            (e: unknown) => e,
          );
        expect(isEmailTaken(error)).toBe(true);
        expect(isEmailTaken(new Error('other'))).toBe(false);
      }));

    it('reports every org problem together', () =>
      inRollback(async (tx) => {
        const fieldErrors = await fieldErrorsOf(
          createEmployee(
            tx,
            priya,
            { ...newHire, email: (await row(tx, 'sam')).email, managerId: id('leo') },
            today(),
          ),
        );
        expect(fieldErrors).toEqual({ email: EMAIL_TAKEN, managerId: MANAGER_OUTSIDE_TEAM });
      }));
  });

  describe('updateEmployee', () => {
    it.each([
      ['malformed', 'not-an-id'],
      ['unknown', '00000000-0000-4000-8000-000000000000'],
    ])('is NOT_FOUND for a %s ID, before checking the input', async (_name, badId) => {
      const error = await errorOf(updateEmployee(getDb(), priya, badId, {}, today()));
      expect(error.extensions['code']).toBe('NOT_FOUND');
      expect(error.message).toBe("We couldn't find that employee.");
    });

    it('saves every field, and leaves bio and skills alone', () =>
      inRollback(async (tx) => {
        const before = await row(tx, 'nina');
        const skills = () =>
          tx
            .select()
            .from(employeeSkills)
            .where(eq(employeeSkills.employeeId, id('nina')));
        const skillsBefore = await skills();
        expect(skillsBefore.length).toBeGreaterThan(0);
        const updated = await update(tx, 'nina', {
          jobTitle: 'Staff Software Engineer',
          preferredName: 'Nin',
          location: 'Remote · Austin',
        });
        expect(updated).toMatchObject({
          jobTitle: 'Staff Software Engineer',
          preferredName: 'Nin',
          location: 'Remote · Austin',
          bio: before.bio,
          avatarColor: before.avatarColor,
        });
        expect(await skills()).toEqual(skillsBefore);
      }));

    it.each<[string, string, string]>([
      ['the employee themself', 'ravi', 'ravi'],
      ['someone in their team', 'marcus', 'jordan'],
      ['an inactive manager', 'nina', 'rachel'],
      ['someone who is not a manager', 'nina', 'leo'],
    ])('rejects %s as manager', (_name, key, manager) =>
      inRollback(async (tx) => {
        expect(await fieldErrorsOf(update(tx, key, { managerId: id(manager) }))).toEqual({
          managerId: MANAGER_OUTSIDE_TEAM,
        });
      }),
    );

    it('rejects removing a manager, and giving the head of the company one', () =>
      inRollback(async (tx) => {
        expect(await fieldErrorsOf(update(tx, 'nina', { managerId: null }))).toEqual({
          managerId: CHOOSE_MANAGER,
        });
        expect(await fieldErrorsOf(update(tx, 'helen', { managerId: id('marcus') }))).toEqual({
          managerId: HEAD_HAS_NO_MANAGER,
        });
        await update(tx, 'helen', { jobTitle: 'CEO' }); // Still fine without one.
      }));

    it("locks the demo accounts' role and email, but not a case-only email change", () =>
      inRollback(async (tx) => {
        const sam = await row(tx, 'sam');
        expect(await fieldErrorsOf(update(tx, 'sam', { email: 'sam@elsewhere.example' }))).toEqual({
          email: DEMO_LOCKED,
        });
        expect(await fieldErrorsOf(update(tx, 'jordan', { role: 'EMPLOYEE' }))).toEqual({
          role: DEMO_LOCKED,
        });
        const updated = await update(tx, 'sam', {
          email: sam.email.toUpperCase(),
          jobTitle: 'Software Engineer II',
        });
        expect(updated.email).toBe(sam.email);
      }));

    it("doesn't let Priya change her own role; her email gets the demo-account message", () =>
      inRollback(async (tx) => {
        expect(
          await fieldErrorsOf(update(tx, 'priya', { role: 'MANAGER', email: 'p@trellis.example' })),
        ).toEqual({ role: OWN_ROLE, email: DEMO_LOCKED });
      }));

    it('keeps a manager with active reports from becoming an employee', () =>
      inRollback(async (tx) => {
        expect(await fieldErrorsOf(update(tx, 'ravi', { role: 'EMPLOYEE' }))).toEqual({
          role: "Move this person's 3 direct reports to another manager first.",
        });
        expect((await update(tx, 'wei', { role: 'MANAGER' })).role).toBe('MANAGER');
      }));

    it('keeps the hire date on or before their earliest pending or approved time off', () =>
      inRollback(async (tx) => {
        const [earliest] = await tx
          .select({ start: leaveRequests.startDate })
          .from(leaveRequests)
          .where(
            and(
              eq(leaveRequests.employeeId, id('tom')),
              inArray(leaveRequests.status, ['PENDING', 'APPROVED']),
            ),
          )
          .orderBy(asc(leaveRequests.startDate))
          .limit(1);
        assert(earliest);
        expect(
          await fieldErrorsOf(update(tx, 'tom', { hireDate: addDays(earliest.start, 1) })),
        ).toEqual({
          hireDate: `They have time off from ${formatRuleDate(earliest.start, today())}. Pick a hire date on or before that.`,
        });
        await update(tx, 'tom', { hireDate: earliest.start });
      }));

    it("moves Tom's pending requests from Ravi to Hannah, and leaves his decided ones", () =>
      inRollback(async (tx) => {
        const requests = () =>
          tx
            .select({
              id: leaveRequests.id,
              status: leaveRequests.status,
              approverId: leaveRequests.approverId,
            })
            .from(leaveRequests)
            .where(eq(leaveRequests.employeeId, id('tom')))
            .orderBy(asc(leaveRequests.id));
        const before = await requests();
        expect(before.some((r) => r.status === 'PENDING')).toBe(true);
        const allowancesBefore = await allowanceYears(tx, id('tom'));

        await update(tx, 'tom', { managerId: id('hannah') });

        expect(await requests()).toEqual(
          before.map((r) => (r.status === 'PENDING' ? { ...r, approverId: id('hannah') } : r)),
        );
        const queue = async (key: string) =>
          (
            await tx
              .select({ id: leaveRequests.id })
              .from(leaveRequests)
              .where(
                and(eq(leaveRequests.approverId, id(key)), eq(leaveRequests.status, 'PENDING')),
              )
          ).map((r) => r.id);
        const tomPending = seedId('leave-request', 'tom-pending');
        expect(await queue('hannah')).toContain(tomPending);
        expect(await queue('ravi')).not.toContain(tomPending);
        expect(await allowanceYears(tx, id('tom'))).toEqual(allowancesBefore);
      }));

    it('adds the missing allowances for an earlier hire year, and never removes any', () =>
      inRollback(async (tx) => {
        const before = await allowanceYears(tx, id('tom'));
        await update(tx, 'tom', { hireDate: '2023-05-01' });
        const after = await allowanceYears(tx, id('tom'));
        expect(after).toEqual([...threeTypes(2023), ...threeTypes(2024), ...before].toSorted());
        await update(tx, 'tom', { hireDate: '2025-12-01' });
        expect(await allowanceYears(tx, id('tom'))).toEqual(after);
      }));

    it('edits a deactivated employee, keeping a manager who has since left', () =>
      inRollback(async (tx) => {
        // Hannah leaves too (Ian already has): his manager is now inactive.
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, id('hannah')));
        const updated = await update(tx, 'ian', { jobTitle: 'Senior Software Engineer' });
        expect(updated).toMatchObject({ jobTitle: 'Senior Software Engineer', isActive: false });
        expect(updated.managerId).toBe(id('hannah'));
        expect(await fieldErrorsOf(update(tx, 'ian', { managerId: id('rachel') }))).toEqual({
          managerId: MANAGER_OUTSIDE_TEAM,
        });
      }));
  });

  describe('races, on two connections', () => {
    let a: { db: Db; pool: pg.Pool };
    let b: { db: Db; pool: pg.Pool };
    let managers: { id: string; managerId: string | null }[] = [];
    let approvers: { id: string; approverId: string | null }[] = [];
    const made: string[] = [];

    beforeAll(async () => {
      a = createDb(config.DATABASE_URL!);
      b = createDb(config.DATABASE_URL!);
      managers = await getDb()
        .select({ id: employees.id, managerId: employees.managerId })
        .from(employees);
      approvers = await getDb()
        .select({ id: leaveRequests.id, approverId: leaveRequests.approverId })
        .from(leaveRequests);
    });
    // Put back every reporting line and approver, and delete the requests the tests made.
    afterEach(async () => {
      if (made.length > 0)
        await getDb().delete(leaveRequests).where(inArray(leaveRequests.id, made));
      made.length = 0;
      const now = await getDb()
        .select({ id: employees.id, managerId: employees.managerId })
        .from(employees);
      const changed = now.filter(
        (e) => managers.find((m) => m.id === e.id)?.managerId !== e.managerId,
      );
      for (const e of changed) {
        const managerId = managers.find((m) => m.id === e.id)!.managerId;
        await getDb().update(employees).set({ managerId }).where(eq(employees.id, e.id));
      }
      for (const r of approvers) {
        await getDb()
          .update(leaveRequests)
          .set({ approverId: r.approverId })
          .where(and(eq(leaveRequests.id, r.id), eq(leaveRequests.status, 'PENDING')));
      }
    });
    afterAll(async () => {
      await a.pool.end();
      await b.pool.end();
    });

    it('stops two changes that are fine alone but make a loop together, with CONFLICT', async () => {
      let second: Promise<EmployeeRow> | undefined;
      await a.db.transaction(async (tx) => {
        await update(tx, 'ravi', { managerId: id('hannah') });
        // Ravi now reports to Hannah, uncommitted, and this transaction holds the org lock.
        second = update(b.db, 'hannah', { managerId: id('ravi') });
        second.catch(() => {}); // Checked below; don't count it as unhandled meanwhile.
        await waitUntilBlockedBy(tx, 'The second change');
      });
      const error = await errorOf(second!);
      expect(error.extensions['code']).toBe('CONFLICT');
      expect(error.message).toBe(ORG_CHANGED);
      expect((await row(getDb(), 'ravi')).managerId).toBe(id('hannah'));
      expect((await row(getDb(), 'hannah')).managerId).toBe(id('marcus'));
      // Tried again, it fails both times: the normal field error.
      expect(await fieldErrorsOf(update(b.db, 'hannah', { managerId: id('ravi') }))).toEqual({
        managerId: MANAGER_OUTSIDE_TEAM,
      });
    });

    it('gives a request submitted during a manager change to the new manager', async () => {
      const holidayDates = new Set(
        (await getDb().select({ date: holidays.date }).from(holidays)).map((h) => h.date),
      );
      const day = addWorkingDays(isoDate(yearOf(today()) + 1, 3, 2), 0, holidayDates);
      const loadHolidays = (from: string, to: string) =>
        createLoaders(getDb(), id('tom')).holidaysForRequest(from, to);
      let submitted: ReturnType<typeof submitRequest> | undefined;
      await a.db.transaction(async (tx) => {
        await update(tx, 'tom', { managerId: id('hannah') });
        submitted = submitRequest(
          b.db,
          id('tom'),
          {
            type: 'VACATION',
            startDate: day,
            endDate: day,
            startsMidday: false,
            endsMidday: false,
            note: null,
          },
          today(),
          loadHolidays,
        );
        submitted.catch(() => {});
        await waitUntilBlockedBy(tx, 'The submit');
      });
      const request = await submitted!;
      made.push(request.id);
      expect(request.approverId).toBe(id('hannah'));
    });
  });
});
