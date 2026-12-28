// CLI entry for `npm run db:migrate`: applies migrations to the local database from .env, under
// the demo data lock, like the migrate Lambda.
import '../load-env';
import { config } from '../config';
import { runMigrations } from './migrate';
import { withDemoDataLock } from './run-lock';

if (!config.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env at the repo root.');
}

const url = config.DATABASE_URL;
await withDemoDataLock(url, () => runMigrations(url), { what: 'The migration' });
console.log('Migrations applied.');
