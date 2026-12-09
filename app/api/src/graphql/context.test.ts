import assert from 'node:assert';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../config';
import * as dbClient from '../db/client';
import { getDb } from '../db/client';
import { buildContext } from './context';
import { createApolloServer } from './server';

// Spy on the module's export, which context.ts reads at call time.
vi.mock('../db/client', { spy: true });

describe('buildContext without sign-in', () => {
  it('refuses a request with no claims, with HTTP 401, without opening the database', async () => {
    vi.mocked(dbClient.getDb).mockClear();

    await expect(buildContext(null)).rejects.toMatchObject({
      extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
    });
    expect(dbClient.getDb).not.toHaveBeenCalled();
  });
});

// Reads the seeded demo data in the local database.
describe.runIf(config.DATABASE_URL)('signed-in context (against the local database)', () => {
  it.each([
    ['demo-employee', 'Sam Chen', 'EMPLOYEE'],
    ['demo-manager', 'Jordan Reyes', 'MANAGER'],
    ['demo-admin', 'Priya Shah', 'ADMIN'],
  ])('me returns the right person for %s', async (username, displayName, role) => {
    const response = await createApolloServer().executeOperation(
      { query: '{ me { displayName role department { name } } }' },
      { contextValue: await buildContext({ username }, getDb()) },
    );

    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors).toBeUndefined();
    expect(response.body.singleResult.data?.me).toMatchObject({ displayName, role });
  });

  it('refuses a username that no active employee has', async () => {
    await expect(buildContext({ username: 'nobody' }, getDb())).rejects.toMatchObject({
      extensions: { code: 'UNAUTHENTICATED' },
    });
  });
});
