import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import type { AdminEmployeeRecordFieldsFragment } from '../../gql/graphql';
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
  type EmployeeFormValues,
} from './employeeForm';

const TODAY = '2026-12-19';
const DEPT = '11111111-1111-4111-8111-111111111111';
const JORDAN = {
  id: '40da39aa-1d68-5ed9-87b0-2b50983c650a',
  displayName: 'Jordan Reyes',
  initials: 'JR',
  avatarColor: '#7c83ff',
  jobTitle: 'Engineering Manager',
  department: { id: DEPT, name: 'Engineering', color: '#7c83ff' },
};

/** A complete, valid new employee. */
function filled(overrides: Partial<EmployeeFormValues> = {}): EmployeeFormValues {
  return {
    ...newEmployeeValues(TODAY),
    firstName: 'Ada',
    lastName: 'Okafor',
    jobTitle: 'Platform Engineer',
    departmentId: DEPT,
    manager: JORDAN,
    location: 'Denver',
    email: 'ada.okafor@trellis.dev',
    ...overrides,
  };
}

const RECORD = {
  id: 'e-tom',
  email: 'tom.becker@trellis.dev',
  role: 'EMPLOYEE',
  status: 'ACTIVE',
  deactivatedAt: null,
  hasLogin: false,
  canChangeRole: true,
  canDeactivate: true,
  manager: JORDAN,
  employee: {
    id: 'e-tom',
    firstName: 'Tom',
    lastName: 'Becker',
    preferredName: null,
    pronouns: 'he/him',
    isViewer: false,
    displayName: 'Tom Becker',
    jobTitle: 'Site Reliability Engineer',
    location: 'Denver',
    hireDate: '2021-04-12',
    phone: null,
    department: { id: DEPT },
    manager: { id: JORDAN.id },
  },
} satisfies AdminEmployeeRecordFieldsFragment;

describe('starting values', () => {
  it('starts a new employee as an employee hired today, with everything else empty', () => {
    expect(newEmployeeValues(TODAY)).toEqual({
      firstName: '',
      lastName: '',
      preferredName: '',
      pronouns: '',
      jobTitle: '',
      departmentId: '',
      manager: null,
      role: 'EMPLOYEE',
      location: '',
      hireDate: TODAY,
      email: '',
      phone: '',
    });
  });

  it('starts an existing employee from their record, with blanks for unset fields', () => {
    expect(recordValues(RECORD)).toEqual({
      firstName: 'Tom',
      lastName: 'Becker',
      preferredName: '',
      pronouns: 'he/him',
      jobTitle: 'Site Reliability Engineer',
      departmentId: DEPT,
      manager: JORDAN,
      role: 'EMPLOYEE',
      location: 'Denver',
      hireDate: '2021-04-12',
      email: 'tom.becker@trellis.dev',
      phone: '',
    });
  });
});

describe('employeeFormReducer', () => {
  it('edits a field, clearing its problem and the banner but not other problems', () => {
    const start = {
      ...initEmployeeForm(filled()),
      errors: { firstName: 'Add a first name.', email: 'Enter a valid email address.' },
      formError: 'The reporting line changed while you were editing.',
    };
    const next = employeeFormReducer(start, { type: 'edit', field: 'firstName', value: 'Ada' });
    expect(next.values.firstName).toBe('Ada');
    expect(next.errors).toEqual({ email: 'Enter a valid email address.' });
    expect(next.formError).toBeNull();
  });

  it('sets the role and the manager, clearing their problems', () => {
    const start = {
      ...initEmployeeForm(filled({ manager: null })),
      errors: { managerId: 'Choose a manager.', role: "You can't change your own role." },
    };
    const withRole = employeeFormReducer(start, { type: 'setRole', role: 'MANAGER' });
    expect(withRole.values.role).toBe('MANAGER');
    expect(withRole.errors).toEqual({ managerId: 'Choose a manager.' });
    const withManager = employeeFormReducer(withRole, { type: 'setManager', manager: JORDAN });
    expect(withManager.values.manager).toBe(JORDAN);
    expect(withManager.errors).toEqual({});
  });

  it('takes a manager set outside the form as both its start and its value, keeping edits', () => {
    const edited = employeeFormReducer(
      employeeFormReducer(initEmployeeForm(filled()), {
        type: 'edit',
        field: 'jobTitle',
        value: 'Staff Engineer',
      }),
      { type: 'fail', errors: { managerId: 'Choose a manager.', jobTitle: 'Too long.' } },
    );
    const other = { ...JORDAN, id: 'someone-else', displayName: 'Hannah Lee' };
    const taken = employeeFormReducer(edited, { type: 'takeManager', manager: other });
    expect(taken.initial.manager).toBe(other);
    expect(taken.values.manager).toBe(other);
    expect(taken.values.jobTitle).toBe('Staff Engineer');
    expect(taken.errors).toEqual({ jobTitle: 'Too long.' });
    // Only the job title differs from what's saved.
    expect(isDirty(taken)).toBe(true);
    expect(
      isDirty(
        employeeFormReducer(taken, { type: 'edit', field: 'jobTitle', value: filled().jobTitle }),
      ),
    ).toBe(false);
  });

  it('shows problems from a failed save, and starts over from saved values on reset', () => {
    const failed = employeeFormReducer(initEmployeeForm(filled()), {
      type: 'fail',
      errors: { managerId: 'Choose a manager.' },
      formError: 'Banner',
    });
    expect(failed.errors).toEqual({ managerId: 'Choose a manager.' });
    expect(failed.formError).toBe('Banner');
    const saved = filled({ firstName: 'Adaeze' });
    expect(employeeFormReducer(failed, { type: 'reset', values: saved })).toEqual(
      initEmployeeForm(saved),
    );
  });
});

describe('isDirty', () => {
  it('is clean until something would be saved differently', () => {
    const state = initEmployeeForm(recordValues(RECORD));
    expect(isDirty(state)).toBe(false);
    const edit = (field: 'firstName' | 'email', value: string) =>
      employeeFormReducer(state, { type: 'edit', field, value });
    // Spaces at the ends are trimmed, and the email is stored lowercased.
    expect(isDirty(edit('firstName', ' Tom '))).toBe(false);
    expect(isDirty(edit('email', 'Tom.Becker@Trellis.dev'))).toBe(false);
    expect(isDirty(edit('firstName', 'Thomas'))).toBe(true);
    expect(isDirty(employeeFormReducer(state, { type: 'setRole', role: 'MANAGER' }))).toBe(true);
    expect(isDirty(employeeFormReducer(state, { type: 'setManager', manager: null }))).toBe(true);
  });
});

describe('validate', () => {
  const options = { today: TODAY, needsManager: true };

  it('passes a complete employee', () => {
    expect(validate(filled(), options)).toEqual({});
  });

  it('wants every required field, with the API’s messages', () => {
    expect(validate(newEmployeeValues(TODAY), options)).toEqual({
      firstName: 'Add a first name.',
      lastName: 'Add a last name.',
      jobTitle: 'Add a job title.',
      departmentId: 'Choose a department.',
      managerId: 'Choose a manager.',
      location: 'Add a location.',
      email: 'Add a work email.',
    });
  });

  it('needs no manager for the head of the company', () => {
    expect(validate(filled({ manager: null }), { ...options, needsManager: false })).toEqual({});
  });

  it('checks lengths by character, as the API does', () => {
    expect(validate(filled({ firstName: 'a'.repeat(41) }), options).firstName).toBe(
      'Keep the first name to 40 characters or fewer.',
    );
    expect(validate(filled({ firstName: 'é'.repeat(40) }), options).firstName).toBeUndefined();
    expect(validate(filled({ jobTitle: 'x'.repeat(81) }), options).jobTitle).toBe(
      'Keep the job title to 80 characters or fewer.',
    );
    expect(validate(filled({ location: 'x'.repeat(61) }), options).location).toBe(
      'Keep the location to 60 characters or fewer.',
    );
    expect(validate(filled({ preferredName: 'x'.repeat(41) }), options).preferredName).toBe(
      'Keep the preferred name to 40 characters or fewer.',
    );
    expect(validate(filled({ pronouns: 'x'.repeat(31) }), options).pronouns).toBe(
      'Keep the pronouns to 30 characters or fewer.',
    );
  });

  it('checks the email and phone', () => {
    expect(validate(filled({ email: 'ada@trellis' }), options).email).toBe(
      'Enter a valid email address.',
    );
    expect(validate(filled({ phone: '12' }), options).phone).toBe(
      'Phone must have at least 7 digits.',
    );
    expect(validate(filled({ phone: '1'.repeat(31) }), options).phone).toBe(
      'Keep the phone to 30 characters or fewer.',
    );
    expect(validate(filled({ phone: '+1 (303) 555-0142' }), options).phone).toBeUndefined();
  });

  it('keeps the hire date from 1990 to 90 days from today', () => {
    expect(validate(filled({ hireDate: '' }), options).hireDate).toBe('Pick a hire date.');
    expect(validate(filled({ hireDate: '1989-12-31' }), options).hireDate).toBe(
      'Pick a hire date on or after Jan 1, 1990.',
    );
    expect(validate(filled({ hireDate: '2027-03-19' }), options).hireDate).toBeUndefined();
    expect(validate(filled({ hireDate: '2027-03-20' }), options).hireDate).toBe(
      'Pick a hire date on or before Mar 19, 2027.',
    );
  });
});

describe('toInput', () => {
  it('sends every field, trimmed, with blank optional ones as null', () => {
    expect(
      toInput(filled({ firstName: ' Ada ', pronouns: '  ', phone: '' }), { needsManager: true }),
    ).toEqual({
      firstName: 'Ada',
      lastName: 'Okafor',
      preferredName: null,
      pronouns: null,
      email: 'ada.okafor@trellis.dev',
      jobTitle: 'Platform Engineer',
      role: 'EMPLOYEE',
      departmentId: DEPT,
      managerId: JORDAN.id,
      location: 'Denver',
      hireDate: TODAY,
      phone: null,
    });
  });

  it('sends no manager for the head of the company', () => {
    expect(toInput(filled(), { needsManager: false }).managerId).toBeNull();
  });
});

describe('saveFailureFrom', () => {
  const graphQLError = (message: string, extensions: Record<string, unknown>) =>
    new CombinedGraphQLErrors({ errors: [{ message, extensions }] });

  it('puts fieldErrors under their fields, by the last part of the path', () => {
    const failure = saveFailureFrom(
      graphQLError('Check the highlighted fields.', {
        code: 'BAD_USER_INPUT',
        fieldErrors: {
          'input.email': 'Another employee already uses this email.',
          managerId: "Choose an active manager outside this person's team.",
          unknown: 'ignored',
        },
      }),
    );
    expect(failure).toEqual({
      kind: 'fields',
      errors: {
        email: 'Another employee already uses this email.',
        managerId: "Choose an active manager outside this person's team.",
      },
    });
  });

  it('shows a conflict as a banner, with the API’s message', () => {
    const message = 'The reporting line changed while you were editing. Reload and try again.';
    expect(saveFailureFrom(graphQLError(message, { code: 'CONFLICT' }))).toEqual({
      kind: 'banner',
      message,
    });
  });

  it('tells a missing record apart', () => {
    expect(
      saveFailureFrom(graphQLError("We couldn't find that employee.", { code: 'NOT_FOUND' })),
    ).toEqual({ kind: 'notFound' });
  });

  it('shows anything else as a banner', () => {
    expect(saveFailureFrom(new Error('Network down'))).toEqual({
      kind: 'banner',
      message: "Couldn't save. Check your connection and try again.",
    });
    expect(
      saveFailureFrom(graphQLError('Nope.', { code: 'BAD_USER_INPUT', fieldErrors: {} })),
    ).toEqual({ kind: 'banner', message: 'Nope.' });
  });
});

describe('firstErrorField', () => {
  it('finds the first problem in the order the form shows fields', () => {
    expect(firstErrorField({ phone: 'x', managerId: 'y', hireDate: 'z' })).toBe('managerId');
    expect(firstErrorField({})).toBeUndefined();
  });
});
