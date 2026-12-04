// drizzle-kit: compares src/db/schema with the existing migrations and writes a new SQL migration.
// `npm run db:generate` works offline. Applying migrations is done by our own runMigrations().
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  strict: true,
  verbose: true,
});
