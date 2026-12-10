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
  /**
   * Runs the query again, e.g. from a "Try again" button after an error. `loading` is true while
   * it's in flight (Apollo's default).
   */
  retry: () => void;
};

/**
 * The signed-in employee, from the `me` query. Every component that calls this shares one
 * cached result, so the request is made once per sign-in.
 */
export function useViewer(): ViewerState {
  const { data, loading, error, refetch } = useQuery(ViewerQuery);
  return {
    viewer: data?.me,
    loading,
    error,
    // A failed retry shows up in `error` on the next render, so its promise can be ignored.
    retry: () => void refetch().catch(() => undefined),
  };
}
