// CLI entry for `npm run db:migrate`: applies migrations to the local database from .env.
import '../load-env';
import { config } from '../config';
import { runMigrations } from './migrate';

if (!config.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env at the repo root.');
}

await runMigrations(config.DATABASE_URL);
console.log('Migrations applied.');
