// Shared health check, used by both the REST route (GET /api/health) and the GraphQL `health` query.
import { sql } from 'drizzle-orm';
import { config } from './config';
import { getDb, type Db } from './db/client';

export type DbStatus = 'ok' | 'error';

export type HealthStatus = {
  status: 'ok';
  version: string;
  db: DbStatus;
};

/**
 * Checks that the database answers a trivial query.
 *
 * Never throws: a missing `DATABASE_URL`, an unreachable server or a failed query all report
 * `'error'`, so the health check itself always responds.
 *
 * @param getDatabase - Where to get the database from. Defaults to the shared one; tests can
 *   pass a stand-in.
 * @returns `'ok'` if `select 1` succeeded, otherwise `'error'`.
 */
export async function checkDatabase(getDatabase: () => Db = getDb): Promise<DbStatus> {
  try {
    await getDatabase().execute(sql`select 1`);
    return 'ok';
  } catch {
    return 'error';
  }
}

/**
 * Reports whether the API is up, which version is running, and whether the database is reachable.
 * `status` stays `'ok'` even when the database is down: the API itself is still answering.
 */
export async function getHealth(): Promise<HealthStatus> {
  return { status: 'ok', version: config.APP_VERSION, db: await checkDatabase() };
}
