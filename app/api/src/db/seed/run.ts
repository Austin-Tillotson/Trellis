// CLI entry for `npm run db:seed`: reloads the demo data into the local database from .env.
import '../../load-env';
import { closeDb, getDb } from '../client';
import { seed } from './index';

try {
  const summary = await seed(getDb());
  console.log(`Seeded ${summary.departments} departments and ${summary.employees} employees.`);
} finally {
  await closeDb();
}
