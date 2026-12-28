import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { getDb } from './client';
import { runMigrations } from './migrate';
import { DEMO_DATA_LOCK_KEY, withDemoDataLock } from './run-lock';

/** A promise and the function that settles it, to hold a run open until the test lets it go. */
function gate(): { wait: Promise<void>; open: () => void } {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { wait, open };
}

/** Waits until some session is blocked waiting for the demo data lock. */
async function untilSomeoneWaits(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const { rows } = await getDb().execute<{ n: string }>(
      sql`select count(*) as n from pg_locks
          where locktype = 'advisory' and objid = ${DEMO_DATA_LOCK_KEY} and not granted`,
    );
    if (Number(rows[0]?.n) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Nothing waited for the demo data lock');
}

/** Whether any session holds the demo data lock. */
async function lockHeld(): Promise<boolean> {
  const { rows } = await getDb().execute<{ n: string }>(
    sql`select count(*) as n from pg_locks
        where locktype = 'advisory' and objid = ${DEMO_DATA_LOCK_KEY} and granted`,
  );
  return Number(rows[0]?.n) > 0;
}

// Each run opens its own lock connection, as two Lambdas (or a Lambda and a laptop) would.
describe.runIf(config.DATABASE_URL)('withDemoDataLock (against the local database)', () => {
  const url = config.DATABASE_URL!;

  it('makes a seed wait for a running migration, then run after it', async () => {
    const order: string[] = [];
    const held = gate();
    const migration = withDemoDataLock(url, async () => {
      order.push('migrate starts');
      await runMigrations(url);
      await held.wait;
      order.push('migrate ends');
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const seed = withDemoDataLock(url, () => {
      order.push('seed runs');
      return Promise.resolve();
    });

    await untilSomeoneWaits();
    expect(order).toEqual(['migrate starts']);
    held.open();
    await Promise.all([migration, seed]);
    expect(order).toEqual(['migrate starts', 'migrate ends', 'seed runs']);
    expect(await lockHeld()).toBe(false);
  });

  it('makes a migration wait for a running seed', async () => {
    const order: string[] = [];
    const held = gate();
    const seed = withDemoDataLock(url, async () => {
      order.push('seed starts');
      await held.wait;
      order.push('seed ends');
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const migration = withDemoDataLock(url, async () => {
      order.push('migrate runs');
      await runMigrations(url);
    });

    await untilSomeoneWaits();
    held.open();
    await Promise.all([seed, migration]);
    expect(order).toEqual(['seed starts', 'seed ends', 'migrate runs']);
  });

  it('gives up with a clear error once the wait runs out', async () => {
    const held = gate();
    const first = withDemoDataLock(url, () => held.wait);
    await new Promise((resolve) => setTimeout(resolve, 100));

    await expect(
      withDemoDataLock(url, () => Promise.resolve(), { waitMs: 300, what: 'The seed' }),
    ).rejects.toThrow(
      'The seed waited 0.3 seconds for another migration or seed to finish, then gave up.',
    );
    held.open();
    await first;
  });

  it('fails the run, saying so, when the lock is lost part-way through', async () => {
    const held = gate();
    const run = withDemoDataLock(
      url,
      async () => {
        await held.wait;
        return 'seeded';
      },
      { what: 'The seed' },
    );
    // Wait until the lock is taken, then cut its connection, as a dropped connection would.
    for (let i = 0; i < 100 && !(await lockHeld()); i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const { rows } = await getDb().execute<{ ok: boolean }>(
      sql`select pg_terminate_backend(pid) as ok from pg_locks
          where locktype = 'advisory' and objid = ${DEMO_DATA_LOCK_KEY} and granted`,
    );
    expect(rows).toEqual([{ ok: true }]);
    held.open();

    await expect(run).rejects.toThrow(
      'The seed finished, but its demo data lock was lost while it ran',
    );
    expect(await lockHeld()).toBe(false);
  });

  it('releases the lock when the run throws', async () => {
    await expect(
      withDemoDataLock(url, () => Promise.reject(new Error('seed failed'))),
    ).rejects.toThrow('seed failed');
    expect(await lockHeld()).toBe(false);
    expect(await withDemoDataLock(url, () => Promise.resolve('next run'))).toBe('next run');
  });
});
