import assert from 'node:assert';
import { describe, expect, it } from 'vitest';
import type { GraphQLContext } from '../context';
import { createApolloServer } from '../server';
import { getDisplayName, getInitials, getPreferredFirstName } from './employee';

describe('employee name helpers', () => {
  it('uses the first name when there is no preferred name', () => {
    const e = { firstName: 'Jordan', lastName: 'Reyes', preferredName: null };
    expect(getPreferredFirstName(e)).toBe('Jordan');
    expect(getDisplayName(e)).toBe('Jordan Reyes');
    expect(getInitials(e)).toBe('JR');
  });

  it('prefers the preferred name', () => {
    const e = { firstName: 'Samuel', lastName: 'Chen', preferredName: 'Sam' };
    expect(getPreferredFirstName(e)).toBe('Sam');
    expect(getDisplayName(e)).toBe('Sam Chen');
    expect(getInitials(e)).toBe('SC');
  });

  it('keeps accented first letters whole and upper-cases them', () => {
    expect(getInitials({ firstName: 'émile', lastName: 'ńowak', preferredName: null })).toBe('ÉŃ');
  });
});

describe('employees query', () => {
  it.each([0, 101])('rejects first: %i before touching the database', async (first) => {
    const server = createApolloServer();
    class NoDb {
      get db(): never {
        throw new Error('database should not be used');
      }
    }
    const noDb = new NoDb();

    const response = await server.executeOperation(
      {
        query: 'query ($first: Int) { employees(first: $first) { totalCount } }',
        variables: { first },
      },
      { contextValue: noDb as unknown as GraphQLContext },
    );

    assert(response.body.kind === 'single');
    expect(response.body.singleResult.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT');
  });
});
