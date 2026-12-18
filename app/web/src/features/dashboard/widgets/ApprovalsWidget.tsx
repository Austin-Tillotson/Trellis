import { useQuery } from '@apollo/client/react';
import { CircleCheck } from 'lucide-react';
import { Link } from 'react-router';
import { LeaveTypeLabel } from '../../../components/time-off/LeaveTypeLabel';
import { Avatar } from '../../../components/ui/Avatar';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { Skeleton } from '../../../components/ui/Skeleton';
import { companyToday, formatDateRange } from '../../../lib/dates';
import { ApprovalQueueQuery } from '../../time-off/queries';
import { workingDaysText } from '../../time-off/requestSummary';
import styles from './ApprovalsWidget.module.css';

/** The Approvals tab on the Time off page. */
const QUEUE_PATH = '/time-off/approvals';
/** How many waiting requests the card lists; the count covers the rest. */
const SHOWN = 3;

/** "1 waiting on you", "3 waiting on you". */
function waitingText(count: number): string {
  return `${count} waiting on you`;
}

/**
 * The dashboard's Approvals card, for managers and admins: how many requests wait on them, the
 * oldest three (who, when, how long and the leave type), and Review, which opens the Approvals
 * tab. With nothing waiting it says "You're all caught up" and stays, so the side column doesn't
 * jump when the last request is decided.
 *
 * Reads the Approvals tab's own query, so a decision there shows here without a reload;
 * `cache-and-network` checks for new requests each time the dashboard opens.
 */
export function ApprovalsWidget() {
  const { data, error, loading, refetch } = useQuery(ApprovalQueueQuery, {
    fetchPolicy: 'cache-and-network',
  });
  const queue = data?.approvalQueue;
  const today = companyToday();

  let content;
  if (error && !queue) {
    content = (
      <ErrorState
        title="Couldn't load your approvals"
        onRetry={() => void refetch().catch(() => undefined)}
        retrying={loading}
      />
    );
  } else if (!queue) {
    content = <ApprovalsSkeleton />;
  } else if (queue.length === 0) {
    content = (
      <EmptyState icon={CircleCheck} title="You're all caught up">
        No requests are waiting on you.
      </EmptyState>
    );
  } else {
    content = (
      <>
        <p className={styles['approvals-widget__count']}>{waitingText(queue.length)}</p>
        <ul className={styles['approvals-widget__list']}>
          {queue.slice(0, SHOWN).map((request) => (
            <li key={request.id} className={styles['approvals-widget__row']}>
              <Avatar
                initials={request.employee.initials}
                color={request.employee.avatarColor}
                size="sm"
              />
              <span className={styles['approvals-widget__who']}>
                <strong className={styles['approvals-widget__name']}>
                  {request.employee.displayName}
                </strong>
                <span className={styles['approvals-widget__when']}>
                  {formatDateRange(request.startDate, request.endDate, today)} ·{' '}
                  {workingDaysText(request.days)}
                </span>
              </span>
              <LeaveTypeLabel type={request.type} variant="pill" />
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <Card
      title="Approvals"
      actions={
        <Link to={QUEUE_PATH} className={styles['approvals-widget__review']}>
          Review
        </Link>
      }
    >
      <div aria-busy={!queue && !error ? true : undefined}>{content}</div>
    </Card>
  );
}

/** Placeholder rows in the card's shape while the queue loads. */
function ApprovalsSkeleton() {
  return (
    <div className={styles['approvals-widget__list']} aria-hidden="true">
      <Skeleton width={120} height={12} />
      {[0, 1, 2].map((row) => (
        <span key={row} className={styles['approvals-widget__row']}>
          <Skeleton shape="circle" width={28} />
          <span className={styles['approvals-widget__who']}>
            <Skeleton width={110} height={12} />
            <Skeleton width={150} height={10} />
          </span>
        </span>
      ))}
    </div>
  );
}
