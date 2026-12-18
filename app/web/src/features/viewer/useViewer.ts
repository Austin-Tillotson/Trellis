import { useQuery } from '@apollo/client/react';
import { useEffect, useRef } from 'react';
import type { ViewerQuery as ViewerQueryResult } from '../../gql/graphql';
import { ViewerQuery } from './queries';
import { isVisibleTo, REVIEWER_ROLES } from './roles';

export type Viewer = ViewerQueryResult['me'];

export type ViewerState = {
  /** The signed-in employee, or `undefined` while loading or after an error. */
  viewer: Viewer | undefined;
  loading: boolean;
  /** Set when the `me` query failed (a 401 also signs out, see `lib/apollo.ts`). */
  error: Error | undefined;
  /** How many requests wait on them, for the nav badge and the Approvals tab; 0 until loaded. */
  pendingApprovalCount: number;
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
    pendingApprovalCount: data?.pendingApprovalCount ?? 0,
    loading,
    error,
    // A failed retry shows up in `error` on the next render, so its promise can be ignored.
    retry: () => void refetch().catch(() => undefined),
  };
}

/**
 * Keeps the pending-approvals count fresh for managers and admins: when the window comes back
 * into view, the `me` query (which carries the count) is asked again. Called once, by the app
 * shell. Apollo 4 has no refetch-on-focus of its own.
 */
export function useRefreshApprovalsWhenVisible({ viewer, retry }: ViewerState): void {
  const reviewer = isVisibleTo(REVIEWER_ROLES, viewer?.role);
  // `retry` is a new function each render. The listener calls the latest one through a ref, so
  // it's added once per sign-in rather than on every render.
  const retryRef = useRef(retry);
  useEffect(() => {
    retryRef.current = retry;
  });
  useEffect(() => {
    if (!reviewer) return;
    const onChange = () => {
      if (document.visibilityState === 'visible') retryRef.current();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [reviewer]);
}
