import { useQuery } from '@apollo/client/react';
import { useEffect, useRef } from 'react';
import type { ViewerQuery as ViewerQueryResult } from '../../gql/graphql';
import { ViewerQuery } from './queries';

export type Viewer = ViewerQueryResult['me'];

export type ViewerState = {
  /** The signed-in employee, or `undefined` while loading or after an error. */
  viewer: Viewer | undefined;
  loading: boolean;
  /** Set when the `me` query failed (a 401 also signs out, see `lib/apollo.ts`). */
  error: Error | undefined;
  /** How many requests wait on them, for the nav badge and the Approvals tab; 0 until loaded. */
  pendingApprovalCount: number;
  /** Posts by others they haven't opened, for the nav badge and the Unread filter; 0 until loaded. */
  unreadAnnouncementCount: number;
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
    unreadAnnouncementCount: data?.unreadAnnouncementCount ?? 0,
    loading,
    error,
    // A failed retry shows up in `error` on the next render, so its promise can be ignored.
    retry: () => void refetch().catch(() => undefined),
  };
}

/**
 * Keeps the nav badges' counts fresh (approvals waiting, unread posts): when the window comes
 * back into view, the `me` query (which carries them) is asked again. Called once, by the app
 * shell, for everyone once signed in. Apollo 4 has no refetch-on-focus of its own.
 */
export function useRefreshCountsWhenVisible({ viewer, retry }: ViewerState): void {
  const signedIn = viewer !== undefined;
  // `retry` is a new function each render. The listener calls the latest one through a ref, so
  // it's added once per sign-in rather than on every render.
  const retryRef = useRef(retry);
  useEffect(() => {
    retryRef.current = retry;
  });
  useEffect(() => {
    if (!signedIn) return;
    const onChange = () => {
      if (document.visibilityState === 'visible') retryRef.current();
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [signedIn]);
}
