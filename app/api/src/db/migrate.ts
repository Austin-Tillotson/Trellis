import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './client';

// The committed SQL files, read relative to this module. In the Lambda bundle (1.7) the folder
// is copied next to the bundle, like schema.graphql.
const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Applies every migration in `src/db/migrations` that the database hasn't run yet.
 *
 * Drizzle records applied migrations in the `drizzle.__drizzle_migrations` table, so running this
 * again is safe: already-applied files are skipped. Used by the local `db:migrate` script and,
 * from 1.7, by the migrate Lambda (with Neon's direct, non-pooled URL).
 *
 * @param connectionString - The database to migrate. Uses its own short-lived pool, closed after.
 */
export async function runMigrations(connectionString: string): Promise<void> {
  const { db, pool } = createDb(connectionString);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}
