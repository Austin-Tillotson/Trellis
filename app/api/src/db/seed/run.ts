// CLI entry for `npm run db:seed`: reloads the demo data into the local database from .env.
import '../../load-env';
import { closeDb, getDb } from '../client';
import { formatSeedSummary, seed } from './index';

try {
  const summary = await seed(getDb());
  console.log(formatSeedSummary(summary));
} finally {
  await closeDb();
}
