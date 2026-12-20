import { CircleExclamationPoint } from 'lucide-react';
import { useId, useReducer, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { EmployeePicker } from '../../components/employee/EmployeePicker';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DateField } from '../../components/ui/DateField';
import { Icon } from '../../components/ui/Icon';
import { RadioCards, type RadioCardOption } from '../../components/ui/RadioCards';
import { Select } from '../../components/ui/Select';
import { TextField } from '../../components/ui/TextField';
import type { AdminEmployeeRecordFieldsFragment, Role } from '../../gql/graphql';
import { companyToday } from '../../lib/dates';
import { DiscardChangesPrompt } from './DiscardChangesPrompt';
import {
  employeeFormReducer,
  firstErrorField,
  initEmployeeForm,
  isDirty,
  newEmployeeValues,
  recordValues,
  saveFailureFrom,
  toInput,
  validate,
  type FieldErrors,
  type FieldName,
  type TextFieldName,
} from './employeeForm';
import styles from './EmployeeEditorForm.module.css';
import {
  DEMO_LOCKED,
  EARLIEST_HIRE_DATE,
  latestHireDate,
  MAX_JOB_TITLE_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
  OWN_ROLE,
} from './employeeRules';
import { ManagerCandidatesQuery } from './queries';
import { useSaveEmployee } from './useSaveEmployee';

const ROLE_OPTIONS: readonly RadioCardOption<Role>[] = [
  { value: 'EMPLOYEE', label: 'Employee', description: 'Directory, time off and announcements.' },
  {
    value: 'MANAGER',
    label: 'Manager',
    description: 'Everything an employee sees, plus approvals.',
  },
  { value: 'ADMIN', label: 'Admin', description: 'Manage people, teams and company posts.' },
];

type Department = { id: string; name: string };

type EmployeeEditorFormProps = {
  /** The person being edited, or null to add someone. */
  record: AdminEmployeeRecordFieldsFragment | null;
  departments: readonly Department[];
  /** The locations in use, offered as the location is typed. */
  locations: readonly string[];
  /** The list to go back to, with its filters. Cancel goes there. */
  backTo: string;
  /**
   * Read out and shown in the footer: "Employee added" or "Changes saved", until the next edit;
   * "Ravi Kumar deactivated", which isn't about the form, stays even with edits pending.
   */
  status: string;
  /** Whether `status` stays while the form has unsaved edits. */
  statusKept?: boolean;
  /** After someone is added: open their page and say so. */
  onCreated: (id: string) => void;
  /** After changes are saved, to say so. */
  onSaved: () => void;
  /** When a save finds the record gone. */
  onNotFound: () => void;
};

/**
 * The employee editor's form, for adding someone or changing their record: Personal, Job and
 * Contact cards, then a footer with Cancel and save that stays in view.
 *
 * The state is one reducer (`employeeForm.ts`). Save is never disabled: pressing it with
 * problems sends nothing, shows each under its field and moves focus to the first; the API's
 * `fieldErrors` show the same way, and anything else (a conflict, the network) as a banner at the
 * top. Leaving with unsaved changes asks first.
 */
export function EmployeeEditorForm({
  record,
  departments,
  locations,
  backTo,
  status,
  statusKept = false,
  onCreated,
  onSaved,
  onNotFound,
}: EmployeeEditorFormProps) {
  const formId = useId();
  const navigate = useNavigate();
  const [today] = useState(companyToday);
  const [state, dispatch] = useReducer(
    employeeFormReducer,
    record ? recordValues(record) : newEmployeeValues(today),
    initEmployeeForm,
  );
  const { save, saving } = useSaveEmployee(record?.id);
  const bannerRef = useRef<HTMLParagraphElement>(null);
  // Lets the page for a person just added open without the discard prompt.
  const allowNextRef = useRef(false);

  // The saved manager can change outside the form (reactivated under someone new): take it.
  const savedManagerId = record?.manager?.id ?? null;
  const [seenManagerId, setSeenManagerId] = useState(savedManagerId);
  if (savedManagerId !== seenManagerId) {
    setSeenManagerId(savedManagerId);
    if (record) dispatch({ type: 'takeManager', manager: recordValues(record).manager });
  }

  const { values, errors } = state;
  const dirty = isDirty(state);
  // Only the head of the company has no manager; everyone added gets one.
  const needsManager = record === null || record.manager !== null;
  const roleLocked = record !== null && !record.canChangeRole;
  const emailLocked = record?.hasLogin ?? false;
  const fieldId = (field: FieldName) => `${formId}-${field}`;

  /** Shows the problems and moves focus to the first, so it's read out and can be fixed. */
  const fail = (fieldErrors: FieldErrors, formError: string | null = null) => {
    dispatch({ type: 'fail', errors: fieldErrors, formError });
    const field = firstErrorField(fieldErrors);
    if (field) document.getElementById(fieldId(field))?.focus();
    // The banner sits at the top, out of view from the footer: focus brings it into view.
    else if (formError) requestAnimationFrame(() => bannerRef.current?.focus());
  };

  const submit = async () => {
    // Save stays focusable while saving, so this doesn't rely on it being disabled.
    if (saving) return;
    const problems = validate(values, { today, needsManager });
    if (firstErrorField(problems)) {
      fail(problems);
      return;
    }
    try {
      const saved = await save(toInput(values, { needsManager }));
      // What's on screen is now what's saved, so the form is clean again.
      dispatch({ type: 'reset', values: recordValues(saved) });
      if (record === null) {
        allowNextRef.current = true;
        onCreated(saved.id);
      } else {
        onSaved();
      }
    } catch (error) {
      const failure = saveFailureFrom(error);
      if (failure.kind === 'notFound') onNotFound();
      else if (failure.kind === 'fields') fail(failure.errors);
      else fail({}, failure.message);
    }
  };

  /** The props every text field shares: its ID, value, problem and change handler. */
  const textField = (field: TextFieldName) => ({
    id: fieldId(field),
    value: values[field],
    error: errors[field],
    onChange: (event: { target: { value: string } }) =>
      dispatch({ type: 'edit', field, value: event.target.value }),
  });

  return (
    <>
      {state.formError && (
        <p
          ref={bannerRef}
          role="alert"
          tabIndex={-1}
          className={styles['employee-editor-form__banner']}
        >
          <Icon icon={CircleExclamationPoint} size={16} />
          {state.formError}
        </p>
      )}
      <form
        id={formId}
        className={styles['employee-editor-form']}
        noValidate
        aria-label={record ? 'Employee record' : 'New employee'}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Card title="Personal">
          <div className={styles['employee-editor-form__grid']}>
            <TextField
              label="First name"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="off"
              {...textField('firstName')}
            />
            <TextField
              label="Last name"
              maxLength={MAX_NAME_LENGTH}
              autoComplete="off"
              {...textField('lastName')}
            />
            <TextField
              label="Preferred name"
              hint="Optional. Shown instead of the first name."
              maxLength={MAX_PREFERRED_NAME_LENGTH}
              autoComplete="off"
              {...textField('preferredName')}
            />
            <TextField
              label="Pronouns"
              hint="Optional."
              maxLength={MAX_PRONOUNS_LENGTH}
              autoComplete="off"
              {...textField('pronouns')}
            />
          </div>
        </Card>

        <Card title="Job">
          <div className={styles['employee-editor-form__grid']}>
            <TextField
              label="Job title"
              maxLength={MAX_JOB_TITLE_LENGTH}
              autoComplete="off"
              className={styles['employee-editor-form__wide']}
              {...textField('jobTitle')}
            />
            <Select
              id={fieldId('departmentId')}
              label="Department"
              placeholder="Choose a department"
              size="lg"
              options={departments.map(({ id, name }) => ({ value: id, label: name }))}
              value={values.departmentId}
              error={errors.departmentId}
              onChange={(value) => dispatch({ type: 'edit', field: 'departmentId', value })}
            />
            <DateField
              id={fieldId('hireDate')}
              label="Hire date"
              min={EARLIEST_HIRE_DATE}
              max={latestHireDate(today)}
              value={values.hireDate}
              error={errors.hireDate}
              onChange={(value) => dispatch({ type: 'edit', field: 'hireDate', value })}
            />
            {needsManager ? (
              <EmployeePicker
                id={fieldId('managerId')}
                label="Manager"
                placeholder="Search managers and admins"
                query={ManagerCandidatesQuery}
                variables={record ? { forEmployeeId: record.id } : {}}
                selectOptions={(data) => data.managerCandidates}
                value={values.manager}
                error={errors.managerId}
                onChange={(manager) => dispatch({ type: 'setManager', manager })}
                className={styles['employee-editor-form__wide']}
              />
            ) : (
              <div className={styles['employee-editor-form__wide']}>
                <p className={styles['employee-editor-form__label']}>Manager</p>
                <p className={styles['employee-editor-form__readonly']}>
                  Head of the company, no manager
                </p>
                {errors.managerId && (
                  <p className={styles['employee-editor-form__error']}>{errors.managerId}</p>
                )}
              </div>
            )}
            <RadioCards
              id={fieldId('role')}
              legend="Role"
              options={ROLE_OPTIONS}
              value={values.role}
              error={errors.role}
              disabled={roleLocked}
              hint={roleLocked ? (record?.employee.isViewer ? OWN_ROLE : DEMO_LOCKED) : undefined}
              onChange={(role) => dispatch({ type: 'setRole', role })}
              className={styles['employee-editor-form__wide']}
            />
            <TextField
              label="Location"
              hint="A city, or Remote."
              maxLength={MAX_LOCATION_LENGTH}
              autoComplete="off"
              className={styles['employee-editor-form__wide']}
              suggestions={locations}
              onPick={(value) => dispatch({ type: 'edit', field: 'location', value })}
              {...textField('location')}
            />
          </div>
        </Card>

        <Card title="Contact">
          <div className={styles['employee-editor-form__grid']}>
            <TextField
              label="Work email"
              type="email"
              autoComplete="off"
              disabled={emailLocked}
              hint={emailLocked ? DEMO_LOCKED : undefined}
              {...textField('email')}
            />
            <TextField
              label="Phone"
              type="tel"
              hint="Optional."
              maxLength={MAX_PHONE_LENGTH}
              autoComplete="off"
              {...textField('phone')}
            />
          </div>
        </Card>
      </form>

      <div className={styles['employee-editor-form__footer']}>
        <p role="status" className={styles['employee-editor-form__status']}>
          {dirty && !statusKept ? '' : status}
        </p>
        <Button onClick={() => void navigate(backTo)}>Cancel</Button>
        <Button type="submit" form={formId} variant="primary" loading={saving}>
          {record ? 'Save changes' : 'Add employee'}
        </Button>
      </div>

      <DiscardChangesPrompt dirty={dirty && !saving} allowNextRef={allowNextRef} />
    </>
  );
}
