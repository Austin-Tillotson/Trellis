import { CircleExclamationPoint, RefreshCw } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Button } from './Button';
import { EmptyState, type EmptyStateProps } from './EmptyState';
import { useFocusAfterRetry } from './useFocusAfterRetry';

type ErrorStateProps = {
  /** What failed, e.g. "Couldn't load employees". */
  title: string;
  /** Makes the title a heading, when the error stands in for a whole page (see EmptyState). */
  headingLevel?: EmptyStateProps['headingLevel'];
  /** The title, for moving focus to it. */
  titleRef?: Ref<HTMLElement>;
  /** A sentence on what to do. Defaults to a generic "try again" message. */
  children?: ReactNode;
  /** Shows a Retry button that calls this, e.g. a query's `refetch`. */
  onRetry?: () => void;
  /** Shows the Retry button as busy while a retry is running. */
  retrying?: boolean;
};

/**
 * What a list or panel shows when loading it failed: an {@link EmptyState} with an error icon and
 * a Retry button. Announced to screen readers when it appears (`role="alert"`). When a retry
 * works and this goes, focus moves from Retry to the region's heading (`useFocusAfterRetry`).
 */
export function ErrorState({
  title,
  headingLevel,
  titleRef,
  children,
  onRetry,
  retrying = false,
}: ErrorStateProps) {
  const retry = useFocusAfterRetry(onRetry);
  return (
    <div role="alert">
      <EmptyState
        icon={CircleExclamationPoint}
        title={title}
        headingLevel={headingLevel}
        titleRef={titleRef}
        action={
          onRetry && (
            <Button icon={RefreshCw} loading={retrying} onClick={retry}>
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
