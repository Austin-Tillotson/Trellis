import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import type { ViewerState } from './useViewer';
import styles from './ViewerPending.module.css';

/**
 * What a role-guarded page shows before it knows the signed-in person's role: a page-shaped
 * placeholder while `me` loads, or an error with Retry if it failed. The page itself (and its
 * queries) still waits for the role.
 */
export function ViewerPending({ viewerState }: { viewerState: ViewerState }) {
  const { error, loading, retry } = viewerState;
  if (error && !loading) {
    return (
      <ErrorState title="Couldn't load your account" onRetry={retry}>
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
