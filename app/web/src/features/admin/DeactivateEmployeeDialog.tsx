import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { CircleExclamationPoint } from 'lucide-react';
import { useId, useState } from 'react';
import { EmployeePicker } from '../../components/employee/EmployeePicker';
import type { EmployeeOptionData } from '../../components/employee/EmployeeOption';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Icon } from '../../components/ui/Icon';
import { Skeleton } from '../../components/ui/Skeleton';
import type { AdminEmployeeRecordFieldsFragment } from '../../gql/graphql';
import { forgetAdminRecords, forgetOrgData } from './adminCache';
import {
  DeactivateEmployeeMutation,
  DeactivationImpactQuery,
  ManagerCandidatesQuery,
} from './queries';
import {
  CHOOSE_REASSIGN_TARGET,
  impactLines,
  REMOVED_LINE,
  reportsLine,
  statusFailureFrom,
} from './statusChange';
import styles from './StatusDialog.module.css';

type DeactivateEmployeeDialogProps = {
  open: boolean;
  record: AdminEmployeeRecordFieldsFragment;
  onClose: () => void;
  /** After a success, with the record as it is now. */
  onDone: (record: AdminEmployeeRecordFieldsFragment) => void;
  /** The record changed under the dialog (already deactivated, say): load it again. */
  onStale: () => void;
  onNotFound: () => void;
};

/**
 * "Deactivate Ravi Kumar?": what deactivating would change, from `deactivationImpact` (loaded
 * fresh each time it opens, from the same queries the mutation runs), and, when they have direct
 * reports, a required picker for their new manager. A conflict (someone changed the reporting
 * lines meanwhile) shows as a banner and the impact loads again.
 */
export function DeactivateEmployeeDialog({
  open,
  record,
  onClose,
  onDone,
  onStale,
  onNotFound,
}: DeactivateEmployeeDialogProps) {
  const pickerId = useId();
  const name = record.employee.displayName;
  const [newManager, setNewManager] = useState<EmployeeOptionData | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNewManager(null);
      setFieldError(undefined);
      setBanner(null);
    }
  }

  const impactQuery = useQuery(
    DeactivationImpactQuery,
    open ? { variables: { id: record.id }, fetchPolicy: 'network-only' } : skipToken,
  );
  const impact = impactQuery.data?.deactivationImpact;
  const [deactivate, { loading: saving }] = useMutation(DeactivateEmployeeMutation);
  const hasReports = (impact?.activeDirectReports.length ?? 0) > 0;

  const fail = (message: string) => {
    setFieldError(message);
    document.getElementById(pickerId)?.focus();
  };

  const confirm = async () => {
    if (saving || !impact) return;
    if (hasReports && !newManager) {
      fail(CHOOSE_REASSIGN_TARGET);
      return;
    }
    try {
      const { data } = await deactivate({
        variables: { id: record.id, reassignReportsTo: hasReports ? newManager!.id : null },
        update: (cache) => {
          forgetOrgData(cache);
          // Their reports now have a new manager, which their cached records don't show.
          forgetAdminRecords(
            cache,
            impact.activeDirectReports.map((report) => report.id),
          );
        },
      });
      if (data) onDone(data.deactivateEmployee);
    } catch (error) {
      const failure = statusFailureFrom(error, 'reassignReportsTo');
      if (failure.kind === 'notFound') onNotFound();
      else if (failure.kind === 'field') fail(failure.message);
      else {
        setBanner(failure.message);
        if (failure.kind === 'stale') {
          // The reporting lines or the record changed: show what's true now.
          void impactQuery.refetch().catch(() => undefined);
          onStale();
        }
      }
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title={`Deactivate ${name}?`}
      confirmLabel="Deactivate"
      tone="danger"
      busy={saving}
      onConfirm={() => void confirm()}
      onCancel={onClose}
    >
      <div className={styles['status-dialog']}>
        {banner && (
          <p role="alert" className={styles['status-dialog__banner']}>
            <Icon icon={CircleExclamationPoint} size={16} />
            {banner}
          </p>
        )}
        <p className={styles['status-dialog__text']}>{REMOVED_LINE}</p>
        {impactQuery.error && !impact ? (
          <div className={styles['status-dialog__problem']}>
            <p className={styles['status-dialog__text']}>
              Couldn&rsquo;t load what this would change.
            </p>
            <Button size="sm" onClick={() => void impactQuery.refetch().catch(() => undefined)}>
              Try again
            </Button>
          </div>
        ) : !impact ? (
          <div className={styles['status-dialog__loading']} aria-busy="true">
            <span className="visually-hidden">Loading what this would change</span>
            <Skeleton width="70%" height={14} />
            <Skeleton width="50%" height={14} />
          </div>
        ) : (
          <>
            {hasReports && (
              <div className={styles['status-dialog__reports']}>
                <p className={styles['status-dialog__strong']}>{reportsLine(impact)}</p>
                <ul className={styles['status-dialog__people']}>
                  {impact.activeDirectReports.map((report) => (
                    <li key={report.id} className={styles['status-dialog__person']}>
                      <Avatar size="sm" initials={report.initials} color={report.avatarColor} />
                      {report.displayName}
                    </li>
                  ))}
                </ul>
                <EmployeePicker
                  id={pickerId}
                  label="New manager for their reports"
                  placeholder="Search managers and admins"
                  query={ManagerCandidatesQuery}
                  variables={{ forEmployeeId: record.id }}
                  selectOptions={(data) => data.managerCandidates}
                  value={newManager}
                  error={fieldError}
                  onChange={(manager) => {
                    setNewManager(manager);
                    setFieldError(undefined);
                  }}
                />
              </div>
            )}
            {impactLines(impact).map((line) => (
              <p key={line} className={styles['status-dialog__text']}>
                {line}
              </p>
            ))}
          </>
        )}
      </div>
    </ConfirmDialog>
  );
}
