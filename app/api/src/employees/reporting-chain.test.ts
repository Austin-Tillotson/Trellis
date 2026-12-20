// Integration tests for the recursive reporting-line queries (2.2.3), against the seeded local
// database. Skipped without DATABASE_URL. Locally, start the database first: npm run db:up (the
// test setup migrates and seeds it).
import assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb, type Db } from '../db/client';
import { employees } from '../db/schema';
import { seedId } from '../db/seed/build';
import { activeSeedEmployees } from '../db/seed/data/employees';
import { countTeamSizes, findReportingChains, MAX_CHAIN_DEPTH } from './reporting-chain';

/** Thrown inside a transaction to undo everything the test wrote. */
class Rollback extends Error {}

/** Runs `body` in a transaction that is always rolled back. */
async function inRollback(body: (tx: Db) => Promise<void>): Promise<void> {
  await expect(
    getDb().transaction(async (tx) => {
      await body(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

const id = (key: string) => seedId('employee', key);
const helen = id('helen');
const marcus = id('marcus');
const jordan = id('jordan');
const nina = id('nina');
const unknown = '00000000-0000-0000-0000-000000000000';

/** Everyone below `key` in the seed data, counted independently of the SQL. */
function seedTeamSize(key: string): number {
  const reports = activeSeedEmployees.filter((employee) => employee.manager === key);
  return reports.reduce((total, report) => total + 1 + seedTeamSize(report.key), 0);
}

describe.runIf(config.DATABASE_URL)('reporting chain and team size (local database)', () => {
  describe('findReportingChains', () => {
    it('lists everyone above, nearest first, for a whole batch in the order asked', async () => {
      const chains = await findReportingChains(getDb(), [nina, helen, jordan, unknown]);
      expect(chains).toEqual([[jordan, marcus, helen], [], [marcus, helen], []]);
    });

    it('stops at an inactive manager', async () => {
      await inRollback(async (tx) => {
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, marcus));
        expect(await findReportingChains(tx, [nina])).toEqual([[jordan]]);
      });
    });

    it('returns a finite chain when two people manage each other', async () => {
      // Helen <-> Marcus: allowed by the constraint, which only blocks self-management.
      await inRollback(async (tx) => {
        await tx.update(employees).set({ managerId: marcus }).where(eq(employees.id, helen));
        expect(await findReportingChains(tx, [nina, marcus, helen])).toEqual([
          [jordan, marcus, helen],
          [helen],
          [marcus],
        ]);
      });
    }, 5_000);
  });

  describe('countTeamSizes', () => {
    it('counts direct and indirect reports, for a whole batch in the order asked', async () => {
      const sizes = await countTeamSizes(getDb(), [helen, marcus, jordan, nina, unknown]);
      expect(sizes).toEqual([49, seedTeamSize('marcus'), 3, 0, 0]);
      expect(activeSeedEmployees).toHaveLength(50); // So 49 is everyone but Helen.
    });

    it('skips inactive people and everyone below them', async () => {
      await inRollback(async (tx) => {
        await tx
          .update(employees)
          .set({ isActive: false, deactivatedAt: new Date() })
          .where(eq(employees.id, jordan));
        // Jordan and their three reports are no longer below Helen or Marcus.
        expect(await countTeamSizes(tx, [helen, marcus, jordan])).toEqual([
          45,
          seedTeamSize('marcus') - 4,
          3,
        ]);
      });
    });

    it('counts everyone once, and never the person themself, when two people manage each other', async () => {
      await inRollback(async (tx) => {
        await tx.update(employees).set({ managerId: marcus }).where(eq(employees.id, helen));
        // Helen is now below Marcus, so each of them has the other 49 below.
        expect(await countTeamSizes(tx, [marcus, helen, jordan])).toEqual([49, 49, 3]);
      });
    }, 5_000);
  });

  it(`walks at most ${MAX_CHAIN_DEPTH} levels in either direction`, async () => {
    await inRollback(async (tx) => {
      // A line of 25 people below Nina, each managing the next.
      const [ninaRow] = await tx.select().from(employees).where(eq(employees.id, nina));
      assert(ninaRow);
      let managerId = nina;
      const line: string[] = [];
      for (let i = 0; i < 25; i++) {
        const [row] = await tx
          .insert(employees)
          .values({
            email: `depth-${i}@trellis.test`,
            firstName: 'Depth',
            lastName: `Test ${i}`,
            jobTitle: 'Tester',
            departmentId: ninaRow.departmentId,
            managerId,
            location: 'Remote',
            avatarColor: '#6366f1',
            hireDate: '2026-01-01',
          })
          .returning();
        assert(row);
        line.push(row.id);
        managerId = row.id;
      }

      const [bottomChain] = await findReportingChains(tx, [line.at(-1)!]);
      expect(bottomChain).toHaveLength(MAX_CHAIN_DEPTH);
      expect(bottomChain?.[0]).toBe(line.at(-2));
      expect(await countTeamSizes(tx, [nina])).toEqual([MAX_CHAIN_DEPTH]);
    });
  });
});
