// The demo data lock: migrations and seeds take it for their whole run, so a deploy's migration
// and a reset (nightly, the reseed workflow, or `npm run db:seed`) never overlap.
import pg from 'pg';

/** An arbitrary but fixed key, unique to this lock in the database (see ORG_LOCK_KEY). */
export const DEMO_DATA_LOCK_KEY = 3_301_001;

/** How long a run waits for another to finish before giving up: 5 minutes. */
export const DEMO_DATA_LOCK_WAIT_MS = 5 * 60_000;

/** Postgres's SQLSTATE for "lock_not_available", raised when `lock_timeout` runs out. */
const LOCK_NOT_AVAILABLE = '55P03';

export type DemoDataLockOptions = {
  /** How long to wait for the lock. Defaults to {@link DEMO_DATA_LOCK_WAIT_MS}. */
  readonly waitMs?: number;
  /** What is running, for the error message ("The migration", "The seed"). */
  readonly what?: string;
};

/**
 * Runs `fn` while holding the demo data lock, and always releases it afterwards.
 *
 * The lock is a session advisory lock (`pg_advisory_lock`) on a connection of its own, held for
 * the whole run: unlike the org lock (2.5), it spans many transactions. In AWS that connection
 * must use Neon's **direct** URL, because a session lock isn't reliable through the pooled URL's
 * PgBouncer, which hands each transaction to any server connection. `fn` does its work on its own
 * connections (the seed keeps using the pooled URL).
 *
 * If the lock connection drops, Postgres releases the lock with it, and another run could then
 * start alongside this one. `fn` can't be stopped part-way, so it finishes, but the run then fails
 * with an error saying the lock was lost, so it's retried (the seed's async retry) or rerun
 * rather than reported as a clean success.
 *
 * @param lockUrl - The database to lock: Neon's direct URL in AWS, `DATABASE_URL` locally.
 * @param fn - The migration or seed to run.
 * @throws If another run holds the lock for longer than `waitMs`, with a message saying so; if the
 *   lock was lost while `fn` ran; or whatever `fn` throws.
 */
export async function withDemoDataLock<T>(
  lockUrl: string,
  fn: () => Promise<T>,
  { waitMs = DEMO_DATA_LOCK_WAIT_MS, what = 'This run' }: DemoDataLockOptions = {},
): Promise<T> {
  const client = new pg.Client({ connectionString: lockUrl, connectionTimeoutMillis: 10_000 });
  // An error on an idle client would otherwise crash the process; the query that follows fails.
  client.on('error', (err) => console.warn(`Demo data lock connection closed: ${err.message}`));
  await client.connect();
  try {
    await client.query(`set lock_timeout = ${Math.max(1, Math.round(waitMs))}`);
    try {
      await client.query('select pg_advisory_lock($1)', [DEMO_DATA_LOCK_KEY]);
    } catch (error) {
      if ((error as { code?: string }).code === LOCK_NOT_AVAILABLE) {
        throw new Error(
          `${what} waited ${formatWait(waitMs)} for another migration or seed to finish, then gave ` +
            'up. Try again once it has finished.',
          { cause: error },
        );
      }
      throw error;
    }
    let result: T;
    try {
      result = await fn();
    } catch (error) {
      await release(client).catch(() => undefined);
      throw error;
    }
    // Releasing also checks the lock was still held: it fails if the connection has gone, and
    // returns false if the session no longer held the lock.
    const stillHeld = await release(client).catch(() => false);
    if (!stillHeld) {
      throw new Error(
        `${what} finished, but its demo data lock was lost while it ran (the lock's database ` +
          'connection closed), so another migration or seed may have run at the same time. ' +
          'Run it again.',
      );
    }
    return result;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Releases the lock, resolving to whether this session still held it. */
async function release(client: pg.Client): Promise<boolean> {
  const { rows } = await client.query<{ released: boolean }>(
    'select pg_advisory_unlock($1) as released',
    [DEMO_DATA_LOCK_KEY],
  );
  return rows[0]?.released === true;
}

function formatWait(ms: number): string {
  return ms >= 60_000 && ms % 60_000 === 0
    ? `${ms / 60_000} minute${ms === 60_000 ? '' : 's'}`
    : `${ms / 1000} seconds`;
}
