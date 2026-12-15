import { describe, expect, it } from 'vitest';
import { config } from '../config';
import { seedLeaveStories } from '../db/seed/data/time-off';
import { handler as migrate } from './migrate';
import { handler as seed } from './seed';

// Locally these resolve DATABASE_URL from .env; in AWS the same code reads the SSM parameters.
describe.runIf(config.DATABASE_URL)('data Lambdas (against the local database)', () => {
  it('migrate applies migrations and is safe to repeat', async () => {
    expect(await migrate()).toEqual({ migrated: true });
    expect(await migrate()).toEqual({ migrated: true });
  });

  // With AUTH_MODE=cognito the seed would reset the real Cognito demo users, so only run locally.
  it.runIf(config.AUTH_MODE === 'local')('seed reloads the demo data', async () => {
    expect(await seed()).toEqual({
      departments: 7,
      employees: 50,
      skills: 40,
      allowances: 450,
      holidays: 36,
      leaveRequests: seedLeaveStories.length,
      demoUsers: 'skipped',
    });
  });
});
