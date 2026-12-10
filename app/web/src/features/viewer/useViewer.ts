import { useQuery } from '@apollo/client/react';
import type { ViewerQuery as ViewerQueryResult } from '../../gql/graphql';
import { ViewerQuery } from './queries';

export type Viewer = ViewerQueryResult['me'];

export type ViewerState = {
  /** The signed-in employee, or `undefined` while loading or after an error. */
  viewer: Viewer | undefined;
  loading: boolean;
  /** Set when the `me` query failed (a 401 also signs out, see `lib/apollo.ts`). */
  error: Error | undefined;
};

/**
 * The signed-in employee, from the `me` query. Every component that calls this shares one
 * cached result, so the request is made once per sign-in.
 */
export function useViewer(): ViewerState {
  const { data, loading, error } = useQuery(ViewerQuery);
  return { viewer: data?.me, loading, error };
}
