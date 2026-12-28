import { skipToken, useQuery } from '@apollo/client/react';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AdminEmployeeRecordFieldsFragment } from '../../gql/graphql';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { Card } from '../../components/ui/Card';
import { DemoNotice } from '../../components/ui/DemoNotice';
import { Icon } from '../../components/ui/Icon';
import { PageHeader } from '../../components/ui/PageHeader';
import { Pill } from '../../components/ui/Pill';
import { Skeleton } from '../../components/ui/Skeleton';
import { statusLabel } from './adminEmployeeList';
import styles from './EmployeeEditorPage.module.css';
import { DeactivateEmployeeDialog } from './DeactivateEmployeeDialog';
import { EmployeeEditorForm } from './EmployeeEditorForm';
import { ReactivateEmployeeDialog } from './ReactivateEmployeeDialog';
import { AdminEmployeeFormOptionsQuery, AdminEmployeeQuery } from './queries';

/**
 * A message for one page: "Changes saved" belongs to the person it was said about. `kept` marks
 * one about their status, which stays while the form has unsaved edits.
 */
type Said = { key: string; text: string; kept?: boolean };

/** Which status dialog is open. */
type StatusDialog = 'deactivate' | 'reactivate' | null;

/** What the page passes itself in navigation state: the form a person just added keeps. */
type EditorState = { formKey: string };

function formKeyFrom(state: unknown): string | undefined {
  if (typeof state !== 'object' || state === null || !('formKey' in state)) return undefined;
  return typeof state.formKey === 'string' ? state.formKey : undefined;
}

/**
 * The employee editor at `/admin/employees/new` (add someone) and `/admin/employees/:employeeId`
 * (change their record): "← Employees" back to the list with its filters, the header, then
 * {@link EmployeeEditorForm}.
 *
 * Both routes render this one page, so it stays mounted from "Add employee" to the new person's
 * page: the form carries on there (already saved, so clean) and "Employee added" is read out from
 * the same place. Any other change of person starts a fresh form.
 */
export function EmployeeEditorPage() {
  const { employeeId } = useParams();
  const location = useLocation();
  const { search } = location;
  const navigate = useNavigate();
  const backTo = `/admin/employees${search}`;
  const [said, setSaid] = useState<Said | null>(null);
  const [lostId, setLostId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<StatusDialog>(null);

  // Each visit to "Add employee" gets a fresh form, keyed by its history entry. The person it
  // adds keeps that form: the key travels to their page in the navigation's state, so the form
  // (and its focus and status region) stays mounted across the change of URL. That navigation
  // replaces the "Add employee" entry, so no history entry is left to bring the saved form back.
  const formKey =
    employeeId === undefined ? `new-${location.key}` : (formKeyFrom(location.state) ?? employeeId);

  const options = useQuery(AdminEmployeeFormOptionsQuery);
  const person = useQuery(
    AdminEmployeeQuery,
    employeeId === undefined ? skipToken : { variables: { id: employeeId } },
  );

  const back = (
    <Link to={backTo} className={styles['employee-editor__back']}>
      <Icon icon={ArrowLeft} size={14} />
      Employees
    </Link>
  );

  let header: ReactNode;
  let notice: ReactNode = null;
  let body: ReactNode = null;
  const record = employeeId === undefined ? null : (person.data?.adminEmployee ?? null);

  if (employeeId !== undefined && (lostId === employeeId || person.data?.adminEmployee === null)) {
    header = <PageHeader title="We couldn't find that employee" />;
    body = (
      <Card>
        <p className={styles['employee-editor__text']}>
          They may have been removed, or the link may be wrong.{' '}
          <Link to={backTo}>Back to employees</Link>
        </p>
      </Card>
    );
  } else if (options.error || person.error) {
    header = (
      <PageHeader title={employeeId ? "Couldn't load this employee" : "Couldn't load the form"} />
    );
    body = (
      <Card>
        <div className={styles['employee-editor__problem']}>
          <p className={styles['employee-editor__text']}>Check your connection and try again.</p>
          <Button
            onClick={() => {
              // A failed retry shows up in `error` again, so its promise can be ignored.
              if (options.error) void options.refetch().catch(() => undefined);
              if (person.error) void person.refetch().catch(() => undefined);
            }}
          >
            Try again
          </Button>
        </div>
      </Card>
    );
  } else if (!options.data || (employeeId !== undefined && !record)) {
    header = (
      <div className={styles['employee-editor__loading']} aria-busy="true">
        <span className="visually-hidden">Loading</span>
        <Skeleton width={220} height={24} />
        <Skeleton width={96} height={18} />
      </div>
    );
  } else {
    // Only with the form: there's nothing to change on the loading, not-found and error states.
    notice = (
      <DemoNotice className={styles['employee-editor__notice']}>
        Changes here are visible to every visitor and reset every night.
      </DemoNotice>
    );
    header = record ? (
      <PageHeader
        title={record.employee.displayName}
        description={
          <Pill tone={record.status === 'ACTIVE' ? 'success' : 'neutral'}>
            {statusLabel(record.status, record.deactivatedAt)}
          </Pill>
        }
        actions={
          <>
            {record.status === 'ACTIVE' && (
              <ButtonLink to={`/employees/${encodeURIComponent(record.id)}`}>
                View profile
              </ButtonLink>
            )}
            {/* One button whatever it says, so focus comes back to it when a dialog closes. */}
            {(record.status === 'DEACTIVATED' || record.canDeactivate) && (
              <Button
                onClick={() => setDialog(record.status === 'ACTIVE' ? 'deactivate' : 'reactivate')}
              >
                {record.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
              </Button>
            )}
          </>
        }
      />
    ) : (
      <PageHeader title="Add employee" />
    );
    body = (
      <EmployeeEditorForm
        key={formKey}
        record={record}
        departments={options.data.adminEmployeeFormOptions.departments}
        locations={options.data.adminEmployeeFormOptions.locations}
        backTo={backTo}
        status={said?.key === formKey ? said.text : ''}
        statusKept={said?.key === formKey && said.kept === true}
        onCreated={(id) => {
          setSaid({ key: formKey, text: 'Employee added' });
          // Replaces "Add employee" in the history: Back then goes to the list, rather than
          // to a form still holding the person just added (one press away from a duplicate).
          void navigate(`/admin/employees/${encodeURIComponent(id)}${search}`, {
            replace: true,
            state: { formKey } satisfies EditorState,
          });
        }}
        onSaved={() => setSaid({ key: formKey, text: 'Changes saved' })}
        onNotFound={() => setLostId(employeeId ?? null)}
      />
    );
  }

  /** After a deactivate or reactivate: close, and say so (the cache already has the record). */
  const statusChanged = (changed: AdminEmployeeRecordFieldsFragment) => {
    setDialog(null);
    const done = changed.status === 'ACTIVE' ? 'reactivated' : 'deactivated';
    setSaid({ key: formKey, text: `${changed.employee.displayName} ${done}`, kept: true });
  };
  const statusDialogProps = record && {
    record,
    onClose: () => setDialog(null),
    onDone: statusChanged,
    // The record changed meanwhile (already deactivated, say): show what's true now.
    onStale: () => void person.refetch().catch(() => undefined),
    onNotFound: () => {
      setDialog(null);
      setLostId(record.id);
    },
  };

  return (
    <div className={styles['employee-editor']}>
      {back}
      {header}
      {notice}
      {body}
      {statusDialogProps && (
        <>
          <DeactivateEmployeeDialog open={dialog === 'deactivate'} {...statusDialogProps} />
          <ReactivateEmployeeDialog open={dialog === 'reactivate'} {...statusDialogProps} />
        </>
      )}
    </div>
  );
}
