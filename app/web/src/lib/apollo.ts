import { ApolloClient, ApolloLink, HttpLink, InMemoryCache, ServerError } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { clearSession, readSession, subscribeToSession } from './auth/session';

/** Adds `Authorization: Bearer <token>` to every request while signed in. */
const authLink = new SetContextLink((context) => {
  const session = readSession();
  if (!session) return {};
  const headers = context.headers as Record<string, string> | undefined;
  return { headers: { ...headers, authorization: `Bearer ${session.accessToken}` } };
});

/** Signs out when the API rejects the token (expired or invalid); the route guard then redirects. */
const signOutOnUnauthorized = new ErrorLink(({ error }) => {
  if (ServerError.is(error) && error.statusCode === 401) clearSession();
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
 * Creates the Apollo Client the app uses to talk to the API.
 *
 * The URL is relative, so the same build works everywhere: locally the Vite dev server proxies
 * `/api` to the API on port 4000, and in AWS CloudFront routes `/api/*` to API Gateway.
 */
export function createApolloClient(): ApolloClient {
  const client = new ApolloClient({
    link: ApolloLink.from([signOutOnUnauthorized, authLink, new HttpLink({ uri: '/api/graphql' })]),
    cache: new InMemoryCache(),
  });
  clearCacheOnSessionChange(client);
  return client;
}

export const apolloClient = createApolloClient();
