import { useEffect, useRef } from 'react';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import type { ViewerState } from './useViewer';
import styles from './ViewerPending.module.css';

/**
 * What a role-guarded page shows before it knows the signed-in person's role: a page-shaped
 * placeholder while `me` loads, or an error with Retry if it failed. The page itself (and its
 * queries) still waits for the role. Where the error stands in for the page, its title is the
 * page's `h1` and takes focus, as on RouteErrorPage; the brief skeleton has none. A guard that
 * sits under a page's own `h1` (ReviewersOnly, inside the Time off header) passes
 * `headingLevel={2}`, so the page keeps one `h1`; the title takes focus either way.
 */
export function ViewerPending({
  viewerState,
  headingLevel = 1,
}: {
  viewerState: ViewerState;
  /** The error title's heading level: 1 when the error stands in for the whole page. */
  headingLevel?: 1 | 2;
}) {
  const { error, loading, retry } = viewerState;
  const failed = Boolean(error) && !loading;
  const titleRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (failed) titleRef.current?.focus();
  }, [failed]);

  if (failed) {
    return (
      <ErrorState
        title="Couldn't load your account"
        headingLevel={headingLevel}
        titleRef={titleRef}
        onRetry={retry}
      >
        This page depends on your role. Check your connection and try again.
      </ErrorState>
    );
  }
  return (
    <div className={styles['viewer-pending']} aria-busy="true">
      <Skeleton width="40%" height={24} />
      <Skeleton width="25%" height={14} />
      <span className={styles['viewer-pending__rows']}>
        <Skeleton height={14} />
        <Skeleton height={14} />
        <Skeleton width="80%" height={14} />
      </span>
      <span className="visually-hidden" role="status">
        Loading
      </span>
    </div>
  );
}
