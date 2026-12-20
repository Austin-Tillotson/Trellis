// The employee editor's state: its values, what they started as, and the problems to show. One
// reducer for create and edit, so every change goes through the same place; the helpers below
// read it, check it the way the API does, and turn it into the mutation's input.
import { CombinedGraphQLErrors } from '@apollo/client';
import type { EmployeeOptionData } from '../../components/employee/EmployeeOption';
import type { AdminEmployeeRecordFieldsFragment, EmployeeInput, Role } from '../../gql/graphql';
import {
  CHOOSE_DEPARTMENT,
  CHOOSE_MANAGER,
  emailProblem,
  employeePhoneProblem,
  hireDateProblem,
  MAX_JOB_TITLE_LENGTH,
  MAX_LOCATION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
  optionalTextProblem,
  requiredTextProblem,
} from './employeeRules';

/** The fields typed as text. Blank means "not set" for the optional ones. */
export type TextFieldName =
  | 'firstName'
  | 'lastName'
  | 'preferredName'
  | 'pronouns'
  | 'jobTitle'
  | 'location'
  | 'email'
  | 'phone';

/** Every field, by the name the API's `fieldErrors` use. In the order the form shows them. */
export const FIELD_NAMES = [
  'firstName',
  'lastName',
  'preferredName',
  'pronouns',
  'jobTitle',
  'departmentId',
  'managerId',
  'role',
  'location',
  'hireDate',
  'email',
  'phone',
] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

export type EmployeeFormValues = Record<TextFieldName, string> & {
  /** The department's ID, or `''` before one is chosen. */
  departmentId: string;
  /** The chosen manager, or null. */
  manager: EmployeeOptionData | null;
  role: Role;
  /** An ISO date, or `''` before one is chosen. */
  hireDate: string;
};

export type FieldErrors = Partial<Record<FieldName, string>>;

export type EmployeeFormState = {
  /** The values as loaded (or last saved), to tell what changed. */
  initial: EmployeeFormValues;
  values: EmployeeFormValues;
  /** One problem per field, shown under it. */
  errors: FieldErrors;
  /** A problem that isn't about one field (a conflict, the network), shown as a banner. */
  formError: string | null;
};

export type EmployeeFormAction =
  | { type: 'reset'; values: EmployeeFormValues }
  | { type: 'edit'; field: TextFieldName | 'departmentId' | 'hireDate'; value: string }
  | { type: 'setRole'; role: Role }
  | { type: 'setManager'; manager: EmployeeOptionData | null }
  /**
   * Their saved manager changed outside the form (reactivated under someone new): the form starts
   * from it and shows it, so a later save doesn't put the old one back.
   */
  | { type: 'takeManager'; manager: EmployeeOptionData | null }
  | { type: 'fail'; errors: FieldErrors; formError?: string | null };

/** What a new employee's form starts with: an employee, hired today; everything else empty. */
export function newEmployeeValues(today: string): EmployeeFormValues {
  return {
    firstName: '',
    lastName: '',
    preferredName: '',
    pronouns: '',
    jobTitle: '',
    departmentId: '',
    manager: null,
    role: 'EMPLOYEE',
    location: '',
    hireDate: today,
    email: '',
    phone: '',
  };
}

/** What an existing employee's form starts with: their record as it is. */
export function recordValues(record: AdminEmployeeRecordFieldsFragment): EmployeeFormValues {
  const { employee, manager } = record;
  return {
    firstName: employee.firstName,
    lastName: employee.lastName,
    preferredName: employee.preferredName ?? '',
    pronouns: employee.pronouns ?? '',
    jobTitle: employee.jobTitle,
    departmentId: employee.department.id,
    manager,
    role: record.role,
    location: employee.location,
    hireDate: employee.hireDate,
    email: record.email,
    phone: employee.phone ?? '',
  };
}

/** The starting state for some values: nothing changed, no problems. */
export function initEmployeeForm(values: EmployeeFormValues): EmployeeFormState {
  return { initial: values, values, errors: {}, formError: null };
}

export function employeeFormReducer(
  state: EmployeeFormState,
  action: EmployeeFormAction,
): EmployeeFormState {
  switch (action.type) {
    case 'reset':
      return initEmployeeForm(action.values);
    case 'edit':
      return change(state, action.field, { [action.field]: action.value });
    case 'setRole':
      return change(state, 'role', { role: action.role });
    case 'setManager':
      return change(state, 'managerId', { manager: action.manager });
    case 'takeManager': {
      const { managerId: _gone, ...errors } = state.errors;
      return {
        ...state,
        initial: { ...state.initial, manager: action.manager },
        values: { ...state.values, manager: action.manager },
        errors,
      };
    }
    case 'fail':
      return { ...state, errors: action.errors, formError: action.formError ?? null };
  }
}

/** New values for one field, which clears that field's problem (and the banner, now stale). */
function change(
  state: EmployeeFormState,
  field: FieldName,
  values: Partial<EmployeeFormValues>,
): EmployeeFormState {
  const { [field]: _cleared, ...errors } = state.errors;
  return { ...state, values: { ...state.values, ...values }, errors, formError: null };
}

/** The values as they'd be saved: text trimmed, the email lowercased (the API stores it so). */
function comparable(values: EmployeeFormValues) {
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    preferredName: values.preferredName.trim(),
    pronouns: values.pronouns.trim(),
    jobTitle: values.jobTitle.trim(),
    departmentId: values.departmentId,
    managerId: values.manager?.id ?? null,
    role: values.role,
    location: values.location.trim(),
    hireDate: values.hireDate,
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
  };
}

/** Whether saving would change anything. Leaving the page asks first while it does. */
export function isDirty(state: EmployeeFormState): boolean {
  const before = comparable(state.initial);
  const now = comparable(state.values);
  return (Object.keys(now) as (keyof typeof now)[]).some((key) => now[key] !== before[key]);
}

type ValidateOptions = {
  /** Today's company date, which sets the latest hire date. */
  today: string;
  /** False for the head of the company, who has no manager. */
  needsManager: boolean;
};

/** The same checks the API makes on the input, so problems show before a round trip. */
export function validate(
  values: EmployeeFormValues,
  { today, needsManager }: ValidateOptions,
): FieldErrors {
  const problems: Record<FieldName, string | null> = {
    firstName: requiredTextProblem('a first name', values.firstName, MAX_NAME_LENGTH),
    lastName: requiredTextProblem('a last name', values.lastName, MAX_NAME_LENGTH),
    preferredName: optionalTextProblem(
      'preferred name',
      values.preferredName,
      MAX_PREFERRED_NAME_LENGTH,
    ),
    pronouns: optionalTextProblem('pronouns', values.pronouns, MAX_PRONOUNS_LENGTH),
    jobTitle: requiredTextProblem('a job title', values.jobTitle, MAX_JOB_TITLE_LENGTH),
    departmentId: values.departmentId === '' ? CHOOSE_DEPARTMENT : null,
    managerId: needsManager && values.manager === null ? CHOOSE_MANAGER : null,
    role: null,
    location: requiredTextProblem('a location', values.location, MAX_LOCATION_LENGTH),
    hireDate: hireDateProblem(values.hireDate, today),
    email: emailProblem(values.email),
    phone: employeePhoneProblem(values.phone),
  };
  const errors: FieldErrors = {};
  for (const field of FIELD_NAMES) {
    const problem = problems[field];
    if (problem) errors[field] = problem;
  }
  return errors;
}

/**
 * The mutation's input: every field, since a save replaces the whole record. Text is trimmed and
 * blank optional text is sent as null; the head of the company is sent without a manager.
 */
export function toInput(values: EmployeeFormValues, { needsManager }: { needsManager: boolean }) {
  const input: EmployeeInput = {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    preferredName: values.preferredName.trim() || null,
    pronouns: values.pronouns.trim() || null,
    email: values.email.trim(),
    jobTitle: values.jobTitle.trim(),
    role: values.role,
    departmentId: values.departmentId,
    managerId: needsManager ? (values.manager?.id ?? null) : null,
    location: values.location.trim(),
    hireDate: values.hireDate,
    phone: values.phone.trim() || null,
  };
  return input;
}

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";

/** What a failed save should show. */
export type SaveFailure =
  | { kind: 'fields'; errors: FieldErrors }
  | { kind: 'banner'; message: string }
  | { kind: 'notFound' };

/**
 * What a failed save should show. `BAD_USER_INPUT` errors carry `fieldErrors` (`{ managerId:
 * "..." }`), which go under their fields; a `CONFLICT` (another admin changed the reporting lines
 * first) is a banner; `NOT_FOUND` means the record is gone; anything else is a banner too.
 */
export function saveFailureFrom(error: unknown): SaveFailure {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const { code, fieldErrors } = graphQLError.extensions ?? {};
      if (code === 'NOT_FOUND') return { kind: 'notFound' };
      if (code === 'CONFLICT') return { kind: 'banner', message: graphQLError.message };
      if (code !== 'BAD_USER_INPUT') continue;
      const errors = fieldErrorsFrom(fieldErrors);
      if (Object.keys(errors).length > 0) return { kind: 'fields', errors };
      return { kind: 'banner', message: graphQLError.message };
    }
  }
  return { kind: 'banner', message: SAVE_FAILED };
}

function fieldErrorsFrom(fieldErrors: unknown): FieldErrors {
  const errors: FieldErrors = {};
  if (typeof fieldErrors !== 'object' || fieldErrors === null) return errors;
  for (const [path, message] of Object.entries(fieldErrors)) {
    const field = FIELD_NAMES.find((name) => path.split('.').includes(name));
    if (field && typeof message === 'string') errors[field] ??= message;
  }
  return errors;
}

/** The first field with a problem, in form order, to move focus to. */
export function firstErrorField(errors: FieldErrors): FieldName | undefined {
  return FIELD_NAMES.find((field) => errors[field]);
}
