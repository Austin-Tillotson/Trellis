import {
  ApolloClient,
  ApolloLink,
  CombinedGraphQLErrors,
  HttpLink,
  InMemoryCache,
  ServerError,
} from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { relayStylePagination } from '@apollo/client/utilities';
import { clearSession, readSession, subscribeToSession } from './auth/session';

/** Adds `Authorization: Bearer <token>` to every request while signed in. */
const authLink = new SetContextLink((context) => {
  const session = readSession();
  if (!session) return {};
  const headers = context.headers as Record<string, string> | undefined;
  return { headers: { ...headers, authorization: `Bearer ${session.accessToken}` } };
});

/**
 * Signs out when the API rejects the sign-in; the route guard then redirects. That shows up two
 * ways: a plain 401 (API Gateway, or the local server, rejecting the token) arrives as a
 * `ServerError`, while a valid token for someone who isn't an active employee gets a GraphQL error
 * with the code `UNAUTHENTICATED` (the API's `buildContext`).
 */
const signOutOnUnauthorized = new ErrorLink(({ error }) => {
  const rejected =
    (ServerError.is(error) && error.statusCode === 401) ||
    (CombinedGraphQLErrors.is(error) &&
      error.errors.some((e) => e.extensions?.code === 'UNAUTHENTICATED'));
  if (rejected) clearSession();
});

/**
 * Empties the client's cache whenever the session changes: signing out (including the 401
 * sign-out above), or signing in with a different token. Otherwise the next person could be
 * shown results cached for the previous one, such as an admin's data after switching to the
 * employee. This is the only place the cache is cleared.
 */
function clearCacheOnSessionChange(client: ApolloClient): void {
  let lastToken = readSession()?.accessToken;
  subscribeToSession(() => {
    const token = readSession()?.accessToken;
    if (token === lastToken) return;
    lastToken = token;
    void client.clearStore();
  });
}

/**
 * The app's cache. Exported so tests can use the same rules with a mocked link.
 *
 * `Query.employees`, `Query.announcements` and `Query.adminEmployees` are Relay-style connections: pages loaded with
 * "Load more" (`fetchMore` with `after`) are appended to the list already cached for the same
 * `filter`. A different filter is cached as a separate list, so it starts again from the first
 * page.
 */
export function createCache(): InMemoryCache {
  return new InMemoryCache({
    typePolicies: {
      Query: {
        fields: {
          employees: relayStylePagination(['filter']),
          announcements: relayStylePagination(['filter']),
          adminEmployees: relayStylePagination(['filter']),
        },
      },
    },
  });
}

/**
 * Creates the Apollo Client the app uses to talk to the API.
 *
 * The URL is relative, so the same build works everywhere: locally the Vite dev server proxies
 * `/api` to the API on port 4000, and in AWS CloudFront routes `/api/*` to API Gateway.
 */
export function createApolloClient(): ApolloClient {
  const client = new ApolloClient({
    link: ApolloLink.from([signOutOnUnauthorized, authLink, new HttpLink({ uri: '/api/graphql' })]),
    cache: createCache(),
  });
  clearCacheOnSessionChange(client);
  return client;
}

export const apolloClient = createApolloClient();
