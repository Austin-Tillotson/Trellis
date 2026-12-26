// CLI entry for `npm run db:seed`: reloads the demo data into the local database from .env, under
// the demo data lock, like the seed Lambda.
import '../../load-env';
import { config } from '../../config';
import { closeDb, getDb } from '../client';
import { withDemoDataLock } from '../run-lock';
import { formatSeedSummary, seed } from './index';

if (!config.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env at the repo root.');
}

try {
  await withDemoDataLock(
    config.DATABASE_URL,
    async () => {
      const summary = await seed(getDb());
      console.log(formatSeedSummary(summary));
    },
    { what: 'The seed' },
  );
} finally {
  await closeDb();
}
