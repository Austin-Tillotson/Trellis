// Lambda that reloads the demo data. Only ever invoked by hand (or the reseed workflow in 1.8).
import { resolveDatabaseUrl } from '../config';
import { createDb } from '../db/client';
import { seed } from '../db/seed';

/**
 * Wipes the demo data in the Neon database and loads it again, exactly like `npm run db:seed`.
 *
 * Opens its own pool on the pooled URL and closes it afterwards, so a warm instance never keeps
 * an idle connection open.
 *
 * @returns How many departments and employees were loaded.
 */
export async function handler(): Promise<{ departments: number; employees: number }> {
  const { db, pool } = createDb(await resolveDatabaseUrl('pooled'));
  try {
    const summary = await seed(db);
    console.log(`Seeded ${summary.departments} departments and ${summary.employees} employees.`);
    return summary;
  } finally {
    await pool.end();
  }
}
