// Runs once before all API test files. If a database is configured, migrate it here, so test files
// running in parallel never race each other to create the tables on a fresh database (as in CI).
import '../load-env';
import { runMigrations } from '../db/migrate';

export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (url) {
    await runMigrations(url);
  }
}
