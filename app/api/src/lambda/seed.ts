// Lambda that reloads the demo data: nightly from EventBridge Scheduler, or by hand (the reseed
// workflow).
import { resolveDatabaseUrl } from '../config';
import { createDb } from '../db/client';
import { withDemoDataLock } from '../db/run-lock';
import { formatSeedSummary, seed, type SeedSummary } from '../db/seed';

/**
 * Wipes the demo data in the Neon database and loads it again, exactly like `npm run db:seed`,
 * then resets the Cognito demo users.
 *
 * Opens its own pool on the pooled URL and closes it afterwards, so a warm instance never keeps
 * an idle connection open. The whole run holds the demo data lock, taken on the direct URL (a
 * session lock needs a real session, which the pooled URL doesn't give), so it never overlaps a
 * deploy's migration or another reset.
 *
 * @returns How many departments, employees and skills were loaded, and whether the demo users
 *   synced.
 */
export async function handler(): Promise<SeedSummary> {
  const [pooledUrl, directUrl] = await Promise.all([
    resolveDatabaseUrl('pooled'),
    resolveDatabaseUrl('direct'),
  ]);
  return withDemoDataLock(
    directUrl,
    async () => {
      const { db, pool } = createDb(pooledUrl);
      try {
        const summary = await seed(db);
        console.log(formatSeedSummary(summary));
        return summary;
      } finally {
        await pool.end();
      }
    },
    { what: 'The seed' },
  );
}
