// Helpers for the race tests that make one connection wait on another's lock on purpose.
import { sql } from 'drizzle-orm';
import { getDb, type Db } from '../db/client';

/**
 * Waits until some other session is blocked by `holder`'s connection: the connection of an open
 * transaction that holds a lock another call needs. It asks Postgres who blocks whom
 * (`pg_blocking_pids`), so a lock wait elsewhere in the database can't satisfy it.
 *
 * @param holder - The transaction holding the lock.
 * @param what - What should be waiting, for the error message ("The second pin").
 * @throws If nothing is blocked by `holder` within 5 seconds.
 */
export async function waitUntilBlockedBy(holder: Db, what: string): Promise<void> {
  const { rows } = await holder.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  const pid = rows[0]!.pid;
  for (let i = 0; i < 100; i++) {
    const { rows: waiting } = await getDb().execute<{ n: string }>(
      sql`select count(*) as n from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`,
    );
    if (Number(waiting[0]?.n) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`${what} never waited on the lock held by backend ${pid}`);
}
