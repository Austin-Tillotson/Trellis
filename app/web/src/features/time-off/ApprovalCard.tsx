import { Check, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { LeaveTypeLabel } from '../../components/time-off/LeaveTypeLabel';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { Pill } from '../../components/ui/Pill';
import type { ApprovalFieldsFragment } from '../../gql/graphql';
import { useId, type Ref } from 'react';
import styles from './ApprovalCard.module.css';
import {
  approvalMeta,
  balanceAfterText,
  hasStarted,
  OVERLAP_TEXT,
  teamImpact,
  whoseLeave,
} from './approvalFormat';

type ApprovalCardProps = {
  request: ApprovalFieldsFragment;
  today: string;
  /** True while this card's approval is being sent. */
  approving: boolean;
  /** True while any decision is being sent, so a second one waits. */
  busy: boolean;
  /** Why the last decision on this card failed, e.g. "Already decided". */
  error?: string | null;
  onApprove: () => void;
  onDeny: () => void;
  /** The card itself, focused when the card before it leaves the queue. */
  cardRef?: Ref<HTMLElement>;
};

/**
 * One request waiting on the viewer: who (a link to their profile) and what, the dates and when
 * it was submitted, their note, what approving would mean (balance after, the team's busiest
 * day), a warning when it overlaps the viewer's own leave, and Deny and Approve. Requests that
 * have already started are marked "Started".
 */
export function ApprovalCard({
  request,
  today,
  approving,
  busy,
  error,
  onApprove,
  onDeny,
  cardRef,
}: ApprovalCardProps) {
  const nameId = useId();
  const { employee, impact } = request;
  const team = impact && teamImpact(impact, today);
  const whose = whoseLeave(request);
  return (
    <article
      ref={cardRef}
      tabIndex={-1}
      aria-labelledby={nameId}
      className={styles['approval-card']}
    >
      <Avatar initials={employee.initials} color={employee.avatarColor} />
      <div className={styles['approval-card__body']}>
        <h3 className={styles['approval-card__title']}>
          <Link
            id={nameId}
            to={`/employees/${employee.id}`}
            className={styles['approval-card__name']}
          >
            {employee.displayName}
          </Link>
          <LeaveTypeLabel type={request.type} variant="pill" />
          {hasStarted(request, today) && <Pill tone="warning">Started</Pill>}
        </h3>
        <p className={styles['approval-card__meta']}>{approvalMeta(request, today)}</p>
        {request.note && (
          <blockquote className={styles['approval-card__note']}>“{request.note}”</blockquote>
        )}
        {impact && (
          <p className={styles['approval-card__impact']}>
            <span>
              Balance after: <b>{balanceAfterText(impact)}</b>
            </span>
            {team && (
              <span>
                {team.label}: <b>{team.value}</b>
              </span>
            )}
          </p>
        )}
        {impact?.overlapsYourLeave && (
          <p className={styles['approval-card__warning']}>
            <Icon icon={TriangleAlert} size={14} />
            {OVERLAP_TEXT}
          </p>
        )}
        {error && (
          <p role="alert" className={styles['approval-card__error']}>
            {error}
          </p>
        )}
      </div>
      <div className={styles['approval-card__actions']}>
        <Button size="sm" onClick={onDeny} disabled={busy} aria-label={`Deny ${whose}`}>
          Deny
        </Button>
        <Button
          size="sm"
          variant="primary"
          icon={Check}
          loading={approving}
          disabled={busy && !approving}
          onClick={onApprove}
          aria-label={`Approve ${whose}`}
        >
          Approve
        </Button>
      </div>
    </article>
  );
}
