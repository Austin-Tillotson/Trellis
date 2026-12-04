import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';

/**
 * Creates the Apollo Client the app uses to talk to the API.
 *
 * The URL is relative, so the same build works everywhere: locally the Vite dev server proxies
 * `/api` to the API on port 4000, and in AWS CloudFront routes `/api/*` to API Gateway.
 * 1.9 adds an auth link (Authorization header) and an error link (sign out on 401) in front.
 */
export function createApolloClient(): ApolloClient {
  return new ApolloClient({
    link: new HttpLink({ uri: '/api/graphql' }),
    cache: new InMemoryCache(),
  });
}

export const apolloClient = createApolloClient();
