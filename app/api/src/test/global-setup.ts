// Runs once before all API test files. If a database is configured, migrate and seed it here, so
// every test file can rely on the demo data (signing in as a demo user, looking up Jordan) on a
// fresh database too, as in CI. Note: this replaces the data in your local database, as
// `npm run db:seed` does.
import '../load-env';
import { createDb } from '../db/client';
import { runMigrations } from '../db/migrate';
import { seed } from '../db/seed';

export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url) {
    await runMigrations(url);
    const { db, pool } = createDb(url);
    try {
      // Never touch a real Cognito user pool from tests, even if .env sets AUTH_MODE=cognito.
      await seed(db, { prepare: () => Promise.resolve(null) });
    } finally {
      await pool.end();
    }
  }
}
