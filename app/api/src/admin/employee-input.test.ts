import { describe, expect, it } from 'vitest';
import { employeeInputSchema } from './employee-input';

const TODAY = '2026-12-19';
const DEPARTMENT = '00000000-0000-4000-8000-000000000001';
const MANAGER = '00000000-0000-4000-8000-000000000002';

const valid = {
  firstName: 'Ada',
  lastName: 'Byron',
  email: 'ada@trellis.example',
  jobTitle: 'Engineer',
  role: 'EMPLOYEE',
  departmentId: DEPARTMENT,
  managerId: MANAGER,
  location: 'Denver',
  hireDate: '2026-12-01',
};

/** The message on each field that fails, for `input` (valid fields filled in). */
function problems(input: Record<string, unknown>): Record<string, string> {
  const result = employeeInputSchema(TODAY).safeParse({ ...valid, ...input });
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('employeeInputSchema', () => {
  it('trims text, lowercases the email and turns blank optional fields into null', () => {
    const parsed = employeeInputSchema(TODAY).parse({
      ...valid,
      firstName: '  Ada ',
      email: ' Ada@Trellis.Example ',
      preferredName: '   ',
      pronouns: undefined,
      phone: '',
      managerId: undefined,
    });
    expect(parsed).toMatchObject({
      firstName: 'Ada',
      email: 'ada@trellis.example',
      preferredName: null,
      pronouns: null,
      phone: null,
      managerId: null,
    });
  });

  it.each([
    [{ firstName: ' ' }, 'firstName', 'Add a first name.'],
    [{ lastName: 'x'.repeat(41) }, 'lastName', 'Keep the last name to 40 characters or fewer.'],
    [{ jobTitle: 'x'.repeat(81) }, 'jobTitle', 'Keep the job title to 80 characters or fewer.'],
    [{ location: '' }, 'location', 'Add a location.'],
    [
      { preferredName: 'x'.repeat(41) },
      'preferredName',
      'Keep the preferred name to 40 characters or fewer.',
    ],
    [{ pronouns: 'x'.repeat(31) }, 'pronouns', 'Keep the pronouns to 30 characters or fewer.'],
    [{ email: '' }, 'email', 'Add a work email.'],
    [{ email: 'not-an-email' }, 'email', 'Enter a valid email address.'],
    [{ departmentId: 'x' }, 'departmentId', 'Choose a department.'],
    [{ managerId: 'x' }, 'managerId', "Choose an active manager outside this person's team."],
    [{ hireDate: '1989-12-31' }, 'hireDate', 'Pick a hire date on or after Jan 1, 1990.'],
    [{ hireDate: '2027-03-20' }, 'hireDate', 'Pick a hire date on or before Mar 19, 2027.'],
    [{ phone: '12' }, 'phone', 'Phone must have at least 7 digits.'],
  ])('rejects %o on %s', (input, field, message) => {
    expect(problems(input)).toEqual({ [field]: message });
  });

  it('counts characters, not UTF-16 units, and accepts the limits exactly', () => {
    expect(problems({ firstName: '🌱'.repeat(40), hireDate: '2027-03-19' })).toEqual({});
    expect(problems({ hireDate: '1990-01-01' })).toEqual({});
  });

  it('reports every bad field at once', () => {
    expect(Object.keys(problems({ firstName: '', email: 'x', location: '' })).toSorted()).toEqual([
      'email',
      'firstName',
      'location',
    ]);
  });
});
