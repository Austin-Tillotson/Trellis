import { useMutation } from '@apollo/client/react';
import { CircleExclamationPoint } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { EmployeePicker } from '../../components/employee/EmployeePicker';
import type { EmployeeOptionData } from '../../components/employee/EmployeeOption';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Icon } from '../../components/ui/Icon';
import type { AdminEmployeeRecordFieldsFragment } from '../../gql/graphql';
import { forgetOrgData } from './adminCache';
import { ManagerCandidatesQuery, ReactivateEmployeeMutation } from './queries';
import { OLD_MANAGER_INACTIVE, oldManagerInactive, statusFailureFrom } from './statusChange';
import styles from './StatusDialog.module.css';

type ReactivateEmployeeDialogProps = {
  open: boolean;
  record: AdminEmployeeRecordFieldsFragment;
  onClose: () => void;
  /** After a success, with the record as it is now. */
  onDone: (record: AdminEmployeeRecordFieldsFragment) => void;
  /** The record changed under the dialog (already active, say): load it again. */
  onStale: () => void;
  onNotFound: () => void;
};

/**
 * "Reactivate Ravi Kumar?": they come back under their old manager, or, when that manager has
 * left (or the API says they can't take them back), under one chosen with a required picker.
 */
export function ReactivateEmployeeDialog({
  open,
  record,
  onClose,
  onDone,
  onStale,
  onNotFound,
}: ReactivateEmployeeDialogProps) {
  const pickerId = useId();
  const name = record.employee.displayName;
  const inactive = oldManagerInactive(record);
  const [newManager, setNewManager] = useState<EmployeeOptionData | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  // Set when the API refuses the old manager for another reason (no longer a manager, say).
  const [needsPicker, setNeedsPicker] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setNewManager(null);
      setFieldError(undefined);
      setNeedsPicker(false);
      setBanner(null);
    }
  }
  const [reactivate, { loading: saving }] = useMutation(ReactivateEmployeeMutation);
  const showPicker = inactive || needsPicker;

  // Each problem moves focus to the picker, once it's rendered (it may only now be shown).
  const [focusRequests, setFocusRequests] = useState(0);
  useEffect(() => {
    if (focusRequests > 0) document.getElementById(pickerId)?.focus();
  }, [focusRequests, pickerId]);

  const fail = (message: string) => {
    setFieldError(message);
    setNeedsPicker(true);
    setFocusRequests((n) => n + 1);
  };

  const confirm = async () => {
    if (saving) return;
    if (showPicker && !newManager) {
      fail(fieldError ?? OLD_MANAGER_INACTIVE);
      return;
    }
    try {
      const { data } = await reactivate({
        variables: { id: record.id, managerId: showPicker ? newManager!.id : null },
        update: (cache) => forgetOrgData(cache),
      });
      if (data) onDone(data.reactivateEmployee);
    } catch (error) {
      const failure = statusFailureFrom(error, 'managerId');
      if (failure.kind === 'notFound') onNotFound();
      else if (failure.kind === 'field') fail(failure.message);
      else {
        setBanner(failure.message);
        if (failure.kind === 'stale') onStale();
      }
    }
  };

  return (
    <ConfirmDialog
      open={open}
      title={`Reactivate ${name}?`}
      confirmLabel="Reactivate"
      tone="primary"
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
        <p className={styles['status-dialog__text']}>
          They&rsquo;ll appear in the directory and org chart again
          {showPicker || !record.manager ? '.' : `, reporting to ${record.manager.displayName}.`}
        </p>
        {inactive && (
          <p className={styles['status-dialog__strong']}>Their old manager is no longer active.</p>
        )}
        {showPicker && (
          <EmployeePicker
            id={pickerId}
            label="New manager"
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
        )}
      </div>
    </ConfirmDialog>
  );
}
