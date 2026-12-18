import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { CircleCheck } from 'lucide-react';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import type { ApprovalFieldsFragment } from '../../gql/graphql';
import { companyToday } from '../../lib/dates';
import { ApprovalCard } from './ApprovalCard';
import {
  APPROVE_FAILED,
  decisionAnnouncement,
  decisionErrorFrom,
  whoseLeave,
} from './approvalFormat';
import styles from './ApprovalsView.module.css';
import { DenyRequestDialog } from './DenyRequestDialog';
import { AFTER_DECISION, ApprovalQueueQuery, ApproveTimeOffRequestMutation } from './queries';
import { RecentDecisions } from './RecentDecisions';

const SKELETON_CARDS = 2;
/** Where focus goes when the last card leaves. */
const EMPTY = 'empty';

/**
 * The Approvals tab: "Waiting on you", the requests waiting on the viewer (oldest first) as
 * cards, then Recently decided.
 *
 * Approve is immediate; Deny asks for a reason in a dialog. After either, the queue, Recently
 * decided and the pending count (tab and nav badge) are refetched, the decision is announced, and
 * focus moves to the next card (the previous one when it was the last, the empty state when none
 * are left). A request that can't be decided any more shows the API's message on its card, and
 * the queue is refetched; if that removes the card, focus moves on in the same way (after the
 * deny dialog closes), and an approval's message is announced instead.
 */
export function ApprovalsView() {
  const today = companyToday();
  const client = useApolloClient();
  const { data, error, loading, refetch } = useQuery(ApprovalQueueQuery, {
    notifyOnNetworkStatusChange: true,
  });
  const queue = data?.approvalQueue;
  const [approve] = useMutation(ApproveTimeOffRequestMutation);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [denying, setDenying] = useState<ApprovalFieldsFragment | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [announcement, setAnnouncement] = useState('');

  // Focus after a card leaves. Set in the handlers and used after the commit that shows the new
  // queue: this effect runs after the deny dialog's, which would otherwise put focus back on the
  // vanished Deny button.
  const focusAfter = useRef<string | null>(null);
  // Setting the target alone doesn't render; this does, for when nothing else changes then
  // (a refetch that ends after the deny dialog has already closed).
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);
  const moveFocusTo = (target: string) => {
    focusAfter.current = target;
    renderAgain();
  };
  const cards = useRef(new Map<string, HTMLElement>());
  const emptyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = focusAfter.current;
    // While the deny dialog is open, focus stays in it; it moves once the dialog has closed.
    if (!target || denying) return;
    const element = target === EMPTY ? emptyRef.current : cards.current.get(target);
    if (!element) return;
    element.focus();
    focusAfter.current = null;
  });

  /** The card to focus once `request` leaves: the next, else the previous, else the empty state. */
  const nextFocus = (request: ApprovalFieldsFragment) => {
    const list = queue ?? [];
    const index = list.findIndex((item) => item.id === request.id);
    return list[index + 1]?.id ?? list[index - 1]?.id ?? EMPTY;
  };

  const setCardError = (id: string, message: string | null) =>
    setCardErrors(({ [id]: _old, ...rest }) => (message ? { ...rest, [id]: message } : rest));

  const decided = (decision: 'APPROVED' | 'DENIED', request: ApprovalFieldsFragment) => {
    moveFocusTo(nextFocus(request));
    setAnnouncement(decisionAnnouncement(decision, request));
  };

  /**
   * After a decision the API refused (already decided, or gone): refetch the queue and the
   * counts, and if that removed the card, move focus on as if it had been decided here. With
   * `announce`, the message is also read out, since the card that showed it has gone; the deny
   * dialog shows it itself.
   */
  const refetchAfterConflict = async (
    request: ApprovalFieldsFragment,
    message: string,
    announce: boolean,
  ) => {
    const focus = nextFocus(request);
    await client.refetchQueries({ include: AFTER_DECISION }).catch(() => undefined);
    const stillWaiting = client
      .readQuery({ query: ApprovalQueueQuery })
      ?.approvalQueue.some((item) => item.id === request.id);
    if (stillWaiting) return;
    moveFocusTo(focus);
    if (announce) setAnnouncement(`${whoseLeave(request)}: ${message}`);
  };

  const onApprove = async (request: ApprovalFieldsFragment) => {
    setApprovingId(request.id);
    setCardError(request.id, null);
    try {
      await approve({
        variables: { id: request.id },
        refetchQueries: AFTER_DECISION,
        awaitRefetchQueries: true,
      });
      decided('APPROVED', request);
    } catch (problem) {
      const { message, conflict } = decisionErrorFrom(problem, APPROVE_FAILED);
      setCardError(request.id, message);
      if (conflict) await refetchAfterConflict(request, message, true);
    } finally {
      setApprovingId(null);
    }
  };

  let body;
  if (error && !queue) {
    body = (
      <ErrorState
        title="Couldn't load your approvals"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (queue && queue.length === 0) {
    body = (
      <div ref={emptyRef} tabIndex={-1} className={styles['approvals__empty']}>
        <EmptyState icon={CircleCheck} title="You're all caught up">
          Requests from your team will show up here.
        </EmptyState>
      </div>
    );
  } else if (queue) {
    body = queue.map((request) => (
      <ApprovalCard
        key={request.id}
        request={request}
        today={today}
        approving={approvingId === request.id}
        busy={approvingId !== null}
        error={cardErrors[request.id]}
        onApprove={() => void onApprove(request)}
        onDeny={() => {
          setCardError(request.id, null);
          setDenying(request);
        }}
        cardRef={(element) => {
          if (element) cards.current.set(request.id, element);
          else cards.current.delete(request.id);
        }}
      />
    ));
  } else {
    body = (
      <div aria-busy="true">
        <span className="visually-hidden">Loading your approvals</span>
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <div key={index} className={styles['approvals__skeleton']}>
            <Skeleton shape="circle" width={32} />
            <span className={styles['approvals__skeleton-lines']}>
              <Skeleton width="40%" />
              <Skeleton width="70%" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={styles['approvals']}>
      <Card
        title={queue ? `Waiting on you · ${queue.length}` : 'Waiting on you'}
        actions={<span className={styles['approvals__order']}>Oldest first</span>}
        flush
      >
        {body}
      </Card>
      <RecentDecisions />
      <DenyRequestDialog
        request={denying}
        onClose={() => setDenying(null)}
        onConflict={(request, message) => void refetchAfterConflict(request, message, false)}
        onDenied={(request) => {
          decided('DENIED', request);
          setDenying(null);
        }}
      />
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}
