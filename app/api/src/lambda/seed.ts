// Lambda that reloads the demo data. Only ever invoked by hand (or the reseed workflow in 1.8).
import { resolveDatabaseUrl } from '../config';
import { createDb } from '../db/client';
import { formatSeedSummary, seed, type SeedSummary } from '../db/seed';

/**
 * Wipes the demo data in the Neon database and loads it again, exactly like `npm run db:seed`,
 * then resets the Cognito demo users.
 *
 * Opens its own pool on the pooled URL and closes it afterwards, so a warm instance never keeps
 * an idle connection open.
 *
 * @returns How many departments, employees and skills were loaded, and whether the demo users
 *   synced.
 */
export async function handler(): Promise<SeedSummary> {
  const { db, pool } = createDb(await resolveDatabaseUrl('pooled'));
  try {
    const summary = await seed(db);
    console.log(formatSeedSummary(summary));
    return summary;
  } finally {
    await pool.end();
  }
}
