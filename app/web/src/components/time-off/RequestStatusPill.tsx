import { Pill, type PillTone } from '../ui/Pill';
import type { LeaveStatusName } from './leaveTypes';

const STATUS: Readonly<Record<LeaveStatusName, { label: string; tone: PillTone }>> = {
  PENDING: { label: 'Pending', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  DENIED: { label: 'Denied', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};

type RequestStatusPillProps = {
  status: LeaveStatusName;
  /** The approver's first name, shown on a pending request: "Pending · Jordan". */
  approverName?: string | null;
  className?: string;
};

/**
 * A request's status as a coloured pill. A pending request names who it's waiting on. An
 * automatic approval still reads "Approved"; the request's own line says it was automatic.
 */
export function RequestStatusPill({ status, approverName, className }: RequestStatusPillProps) {
  const { label, tone } = STATUS[status];
  return (
    <Pill tone={tone} className={className}>
      {status === 'PENDING' && approverName ? `${label} · ${approverName}` : label}
    </Pill>
  );
}
