// Lambda that applies database migrations. CDK runs it as a Trigger during every deploy that
// changes it, which includes every deploy that adds a migration file.
import { resolveDatabaseUrl } from '../config';
import { runMigrations } from '../db/migrate';
import { withDemoDataLock } from '../db/run-lock';

/**
 * Applies any pending migrations to the Neon database.
 *
 * Uses Neon's **direct** (non-pooled) URL: migrations need a normal session, which the pooled
 * endpoint doesn't guarantee. Throwing fails the deploy, so a broken migration stops the new API
 * code from going out.
 *
 * Runs under the demo data lock, so it waits for a reset in progress (up to 5 minutes) and a reset
 * waits for it.
 *
 * @returns A short summary for the deploy log.
 */
export async function handler(): Promise<{ migrated: true }> {
  const url = await resolveDatabaseUrl('direct');
  await withDemoDataLock(url, () => runMigrations(url), { what: 'The migration' });
  console.log('Migrations applied.');
  return { migrated: true };
}
