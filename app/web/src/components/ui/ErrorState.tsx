import { CircleExclamationPoint, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { EmptyState } from './EmptyState';

type ErrorStateProps = {
  /** What failed, e.g. "Couldn't load employees". */
  title: string;
  /** A sentence on what to do. Defaults to a generic "try again" message. */
  children?: ReactNode;
  /** Shows a Retry button that calls this, e.g. a query's `refetch`. */
  onRetry?: () => void;
  /** Shows the Retry button as busy while a retry is running. */
  retrying?: boolean;
};

/**
 * What a list or panel shows when loading it failed: an {@link EmptyState} with an error icon and
 * a Retry button. Announced to screen readers when it appears (`role="alert"`).
 */
export function ErrorState({ title, children, onRetry, retrying = false }: ErrorStateProps) {
  return (
    <div role="alert">
      <EmptyState
        icon={CircleExclamationPoint}
        title={title}
        action={
          onRetry && (
            <Button icon={RefreshCw} loading={retrying} onClick={onRetry}>
              Retry
            </Button>
          )
        }
      >
        {children ?? 'Check your connection and try again.'}
      </EmptyState>
    </div>
  );
}
