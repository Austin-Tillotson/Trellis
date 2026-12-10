import { gql } from '@apollo/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { signInForTest } from '../test/auth';
import { createApolloClient } from './apollo';
import { clearSession, readSession } from './auth/session';

const HEALTH = gql`
  query Health {
    health {
      status
    }
  }
`;

const fetchMock = vi.fn<typeof fetch>();

/** The headers of the request Apollo sent. */
function sentHeaders(): Headers {
  return new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
}

/** A client whose cache already holds a health result. */
function clientWithCachedResult() {
  const client = createApolloClient();
  client.writeQuery({ query: HEALTH, data: { health: { __typename: 'Health', status: 'ok' } } });
  expect(client.readQuery({ query: HEALTH })).not.toBeNull();
  return client;
}

/** Lets the cache clearing (a promise) finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('Apollo Client', () => {
  it('sends the access token while signed in', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(Response.json({ data: { health: { status: 'ok' } } }));
    signInForTest('token-123');

    await createApolloClient().query({ query: HEALTH });

    expect(sentHeaders().get('authorization')).toBe('Bearer token-123');
  });

  it('sends no Authorization header when signed out', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(Response.json({ data: { health: { status: 'ok' } } }));

    await createApolloClient().query({ query: HEALTH });

    expect(sentHeaders().has('authorization')).toBe(false);
  });

  it('signs out when the API answers 401', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(Response.json({ message: 'Unauthorized' }, { status: 401 }));
    signInForTest();

    await expect(createApolloClient().query({ query: HEALTH })).rejects.toThrow();

    expect(readSession()).toBeNull();
  });

  it('signs out when the API says the signed-in user is unknown (UNAUTHENTICATED)', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      Response.json(
        {
          errors: [{ message: 'You must be signed in.', extensions: { code: 'UNAUTHENTICATED' } }],
        },
        { status: 401, headers: { 'content-type': 'application/graphql-response+json' } },
      ),
    );
    signInForTest();

    await expect(createApolloClient().query({ query: HEALTH })).rejects.toThrow();

    expect(readSession()).toBeNull();
  });

  it('stays signed in after other GraphQL errors', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(
      Response.json({ errors: [{ message: 'No.', extensions: { code: 'FORBIDDEN' } }] }),
    );
    signInForTest();

    await expect(createApolloClient().query({ query: HEALTH })).rejects.toThrow();

    expect(readSession()).not.toBeNull();
  });

  it('clears the cache on sign-out', async () => {
    signInForTest();
    const client = clientWithCachedResult();

    clearSession();
    await settle();

    expect(client.readQuery({ query: HEALTH })).toBeNull();
  });

  it('clears the cache when a different user signs in', async () => {
    signInForTest('admin-token');
    const client = clientWithCachedResult();

    signInForTest('employee-token');
    await settle();

    expect(client.readQuery({ query: HEALTH })).toBeNull();
  });
});
