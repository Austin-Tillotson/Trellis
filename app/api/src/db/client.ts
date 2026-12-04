// Database access: one pg connection pool per process, wrapped by Drizzle.
// The pool is created on first use, so code paths that never touch the database never connect.
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { config } from '../config';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;

const isLambda = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

/**
 * Creates a pool and a Drizzle instance for one connection string.
 *
 * In Lambda each instance handles one request at a time, so the pool keeps a single connection
 * and drops it quickly when idle; Neon's pooled endpoint absorbs many Lambda instances at once.
 * Locally a few connections are allowed.
 *
 * @param connectionString - A `postgres://` URL.
 * @returns The Drizzle instance and the underlying pool (call `pool.end()` to close it).
 */
export function createDb(connectionString: string): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({
    connectionString,
    max: isLambda ? 1 : 5,
    idleTimeoutMillis: isLambda ? 10_000 : 30_000,
    connectionTimeoutMillis: 5_000,
  });
  // The server can close an idle connection at any time (a restart, or Neon scaling to zero).
  // pg reports that as an 'error' event on the pool; with no listener Node would crash the
  // process. The pool has already discarded the dead connection and opens a new one when needed.
  pool.on('error', (err) => {
    console.warn(`Idle database connection closed: ${err.message}`);
  });
  return { db: drizzle(pool, { schema }), pool };
}

let shared: { db: Db; pool: pg.Pool } | undefined;

/**
 * Returns the process-wide database, creating it on first call from `DATABASE_URL`.
 *
 * @throws Error if `DATABASE_URL` is not set, with a hint on how to fix it locally.
 */
export function getDb(): Db {
  if (!shared) {
    if (!config.DATABASE_URL) {
      throw new Error(
        'DATABASE_URL is not set. Locally, copy .env.example to .env at the repo root.',
      );
    }
    shared = createDb(config.DATABASE_URL);
  }
  return shared.db;
}

/** Closes the shared pool, if one was opened. Used by scripts and tests so Node can exit. */
export async function closeDb(): Promise<void> {
  await shared?.pool.end();
  shared = undefined;
}
