import { ApolloProvider } from '@apollo/client/react';
import type { ReactNode } from 'react';
import { apolloClient } from '../lib/apollo';
import { AuthProvider } from '../lib/auth/AuthProvider';

/** App-wide providers: the session (AuthProvider) and the GraphQL client. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ApolloProvider client={apolloClient}>{children}</ApolloProvider>
    </AuthProvider>
  );
}
