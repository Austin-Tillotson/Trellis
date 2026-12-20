import { describe, expect, it } from 'vitest';
import {
  CHOOSE_DEPARTMENT,
  CHOOSE_MANAGER,
  canChangeRole,
  canDeactivate,
  DEMO_LOCKED,
  EMAIL_TAKEN,
  hasLogin,
  HEAD_HAS_NO_MANAGER,
  isHeadOfCompany,
  MANAGER_OUTSIDE_TEAM,
  managerProblem,
  orgProblems,
  OWN_ROLE,
  type OrgChange,
  type OrgFacts,
} from './org-rules';

const viewer = { id: 'priya' };
const person = (change: Partial<Parameters<typeof canDeactivate>[0]> = {}) => ({
  id: 'nina',
  authUsername: null,
  managerId: 'jordan',
  isActive: true,
  ...change,
});

describe('org rules', () => {
  it('treats anyone with a login as a demo account', () => {
    expect(hasLogin(person({ authUsername: 'demo-employee' }))).toBe(true);
    expect(hasLogin(person())).toBe(false);
  });

  it('finds the head of the company: active, with no manager', () => {
    expect(isHeadOfCompany(person({ managerId: null }))).toBe(true);
    expect(isHeadOfCompany(person({ managerId: null, isActive: false }))).toBe(false);
    expect(isHeadOfCompany(person())).toBe(false);
  });

  it.each([
    ['an active employee', person(), true],
    ['yourself', person({ id: 'priya' }), false],
    ['a demo account', person({ authUsername: 'demo-employee' }), false],
    ['the head of the company', person({ managerId: null }), false],
    ['someone already deactivated', person({ isActive: false }), false],
  ])('canDeactivate: %s → %s', (_name, employee, expected) => {
    expect(canDeactivate(employee, viewer)).toBe(expected);
  });

  it.each([
    ['someone else', person(), true],
    ['yourself', person({ id: 'priya' }), false],
    ['a demo account', person({ authUsername: 'demo-manager' }), false],
    ['a former employee', person({ isActive: false }), true],
  ])('canChangeRole: %s → %s', (_name, employee, expected) => {
    expect(canChangeRole(employee, viewer)).toBe(expected);
  });
});

describe('org rules for create and update', () => {
  const nina = {
    id: 'nina',
    authUsername: null,
    email: 'nina@trellis.example',
    role: 'EMPLOYEE' as const,
    managerId: 'jordan',
    isActive: true,
    departmentId: 'engineering',
    hireDate: '2021-03-08',
  };
  /** Nina's record as stored, unchanged. */
  const unchanged: OrgChange = {
    email: nina.email,
    role: nina.role,
    managerId: nina.managerId,
    hireDate: nina.hireDate,
    departmentId: nina.departmentId,
  };
  const facts = (change: Partial<OrgFacts> = {}): OrgFacts => ({
    existing: nina,
    manager: { isActive: true, role: 'MANAGER' },
    managerInTeam: false,
    activeReportCount: 0,
    earliestLeaveStart: null,
    departmentExists: true,
    emailTaken: false,
    ...change,
  });
  const formatDate = (iso: string) => `<${iso}>`;
  const problems = (change: Partial<OrgChange>, given: Partial<OrgFacts> = {}) =>
    orgProblems({ ...unchanged, ...change }, facts(given), viewer, formatDate);

  it('finds nothing wrong with an unchanged record, whatever has changed around it', () => {
    // Her manager has since left, she has too many reports for her role, and leave before her
    // hire date: none of it is this update's doing.
    expect(
      problems(
        {},
        {
          manager: { isActive: false, role: 'EMPLOYEE' },
          activeReportCount: 2,
          earliestLeaveStart: '2020-01-01',
          departmentExists: false,
        },
      ),
    ).toEqual({});
  });

  describe('managerProblem', () => {
    it.each<[string, Partial<OrgChange>, Partial<OrgFacts>, string | null]>([
      ['a new active manager outside the team', { managerId: 'hannah' }, {}, null],
      [
        'an admin as manager',
        { managerId: 'priya' },
        { manager: { isActive: true, role: 'ADMIN' } },
        null,
      ],
      ['no manager', { managerId: null }, {}, CHOOSE_MANAGER],
      [
        'someone in the team (or the employee)',
        { managerId: 'sam' },
        { managerInTeam: true },
        MANAGER_OUTSIDE_TEAM,
      ],
      [
        'an inactive manager',
        { managerId: 'rachel' },
        { manager: { isActive: false, role: 'MANAGER' } },
        MANAGER_OUTSIDE_TEAM,
      ],
      [
        'someone who is not a manager',
        { managerId: 'leo' },
        { manager: { isActive: true, role: 'EMPLOYEE' } },
        MANAGER_OUTSIDE_TEAM,
      ],
      [
        'an ID that matches nobody',
        { managerId: 'ghost' },
        { manager: null },
        MANAGER_OUTSIDE_TEAM,
      ],
      [
        'the same manager, even one who has left',
        {},
        { manager: { isActive: false, role: 'MANAGER' } },
        null,
      ],
    ])('%s', (_name, change, given, expected) => {
      expect(managerProblem({ ...unchanged, ...change }, facts(given))).toBe(expected);
    });

    it('keeps the head of the company without a manager', () => {
      const helen = { ...nina, id: 'helen', managerId: null };
      expect(managerProblem({ managerId: null }, facts({ existing: helen }))).toBeNull();
      expect(managerProblem({ managerId: 'marcus' }, facts({ existing: helen }))).toBe(
        HEAD_HAS_NO_MANAGER,
      );
    });

    it('needs a manager for a new employee', () => {
      expect(managerProblem({ managerId: null }, facts({ existing: null }))).toBe(CHOOSE_MANAGER);
      expect(managerProblem({ managerId: 'jordan' }, facts({ existing: null }))).toBeNull();
    });
  });

  it('checks a changed department exists', () => {
    expect(problems({ departmentId: 'gone' }, { departmentExists: false })).toEqual({
      departmentId: CHOOSE_DEPARTMENT,
    });
  });

  it("rejects an email someone else uses, and any change to a demo account's", () => {
    expect(problems({ email: 'sam@trellis.example' }, { emailTaken: true })).toEqual({
      email: EMAIL_TAKEN,
    });
    const sam = { ...nina, id: 'sam', authUsername: 'demo-employee' };
    expect(problems({ email: 'sam2@trellis.example' }, { existing: sam })).toEqual({
      email: DEMO_LOCKED,
    });
  });

  it("locks your own role first, then a demo account's", () => {
    const priya = { ...nina, id: 'priya', authUsername: 'demo-admin', role: 'ADMIN' as const };
    expect(problems({ role: 'MANAGER' }, { existing: priya })).toEqual({ role: OWN_ROLE });
    const jordan = {
      ...nina,
      id: 'jordan',
      authUsername: 'demo-manager',
      role: 'MANAGER' as const,
    };
    expect(
      problems(
        { role: 'EMPLOYEE', email: jordan.email },
        { existing: jordan, activeReportCount: 3 },
      ),
    ).toEqual({ role: DEMO_LOCKED });
  });

  it('keeps a manager with active reports from becoming an employee', () => {
    const ravi = { ...nina, id: 'ravi', role: 'MANAGER' as const };
    const change = { role: 'EMPLOYEE' as const, email: ravi.email };
    expect(problems(change, { existing: ravi, activeReportCount: 3 })).toEqual({
      role: "Move this person's 3 direct reports to another manager first.",
    });
    expect(problems(change, { existing: ravi, activeReportCount: 1 })).toEqual({
      role: "Move this person's 1 direct report to another manager first.",
    });
    expect(problems(change, { existing: ravi, activeReportCount: 0 })).toEqual({});
    expect(problems({ role: 'ADMIN' }, { existing: ravi, activeReportCount: 3 })).toEqual({});
  });

  it('keeps the hire date on or before their earliest time off', () => {
    const given = { earliestLeaveStart: '2027-02-02' };
    expect(problems({ hireDate: '2027-02-03' }, given)).toEqual({
      hireDate: 'They have time off from <2027-02-02>. Pick a hire date on or before that.',
    });
    expect(problems({ hireDate: '2027-02-02' }, given)).toEqual({});
  });

  it('reports every org problem together', () => {
    expect(
      Object.keys(
        problems(
          { managerId: null, email: 'x@trellis.example', departmentId: 'gone' },
          { emailTaken: true, departmentExists: false },
        ),
      ).toSorted(),
    ).toEqual(['departmentId', 'email', 'managerId']);
  });
});
