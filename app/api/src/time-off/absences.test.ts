// Teammates' absences against Postgres, in rolled-back transactions. Dates are working days far
// past every seeded story, so only the rows written here are in range.
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { employees, holidays, leaveRequests } from '../db/schema';
import { seedId } from '../db/seed/build';
import { teammateAbsences } from './absences';
import { today } from './company-date';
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

const id = (key: string) => seedId('employee', key);
const sam = { id: id('sam'), managerId: id('jordan') };

describe.runIf(config.DATABASE_URL)('teammateAbsences (integration)', () => {
  let workday: (n: number) => string;

  beforeAll(async () => {
    const rows = await getDb().select({ date: holidays.date }).from(holidays);
    const dates = new Set(rows.map((row) => row.date));
    workday = (n) => addWorkingDays(today(), n, dates);
  });

  /** Inserts a request for `key` from working day `start` for `length` working days. */
  async function leave(
    tx: Db,
    key: string,
    start: number,
    length: number,
    status: 'APPROVED' | 'PENDING' = 'APPROVED',
  ) {
    const decided =
      status === 'APPROVED' ? { decidedById: id('jordan'), decidedAt: new Date() } : {};
    const [row] = await tx
      .insert(leaveRequests)
      .values({
        employeeId: id(key),
        leaveType: 'SICK',
        startDate: workday(start),
        endDate: workday(start + length - 1),
        halfDays: length * 2,
        status,
        ...decided,
      })
      .returning();
    return row!.id;
  }

  it("lists teammates' approved leave overlapping the range, by start date then name", () =>
    withRollback(async (tx) => {
      const leo = await leave(tx, 'leo', 102, 3);
      const nina = await leave(tx, 'nina', 100, 1);
      const ninaLater = await leave(tx, 'nina', 102, 1);
      await leave(tx, 'nina', 101, 1, 'PENDING'); // pending: never shown
      await leave(tx, 'sam', 106, 1); // the requester
      await leave(tx, 'wei', 103, 1); // Marcus's report: not a teammate
      await leave(tx, 'leo', 110, 1); // outside the range

      const absences = await teammateAbsences(tx, sam, workday(100), workday(108));
      expect(absences.map((a) => a.id)).toEqual([nina, ninaLater, leo]);
      expect(absences[0]).toEqual({
        id: nina,
        employeeId: id('nina'),
        startDate: workday(100),
        endDate: workday(100),
        startsMidday: false,
        endsMidday: false,
      });
    }));

  it('counts a request that only touches the ends of the range', () =>
    withRollback(async (tx) => {
      const before = await leave(tx, 'leo', 98, 3); // ends on day 100
      const after = await leave(tx, 'nina', 104, 3); // starts on day 104
      const absences = await teammateAbsences(tx, sam, workday(100), workday(104));
      expect(absences.map((a) => a.id)).toEqual([before, after]);
    }));

  it('leaves out deactivated teammates', () =>
    withRollback(async (tx) => {
      await leave(tx, 'leo', 100, 1);
      await tx
        .update(employees)
        .set({ isActive: false, deactivatedAt: new Date() })
        .where(eq(employees.id, id('leo')));
      expect(await teammateAbsences(tx, sam, workday(100), workday(100))).toEqual([]);
    }));

  it('gives the CEO no teammates', async () => {
    const helen = { id: id('helen'), managerId: null };
    expect(await teammateAbsences(getDb(), helen, today(), workday(60))).toEqual([]);
  });

  it('never returns the leave type or the note', () =>
    withRollback(async (tx) => {
      await leave(tx, 'leo', 100, 1);
      const [absence] = await teammateAbsences(tx, sam, workday(100), workday(100));
      expect(Object.keys(absence!).toSorted()).toEqual([
        'employeeId',
        'endDate',
        'endsMidday',
        'id',
        'startDate',
        'startsMidday',
      ]);
    }));
});
