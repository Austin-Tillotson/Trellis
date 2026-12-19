// The rules for who may be changed how in Admin, as pure functions of the rows involved, so the
// record's flags (`canDeactivate`, `canChangeRole`) and the mutations (2.5.3, 2.5.4) apply the
// same rules. The rules that need the database (loops, direct reports) build on these.
import type { EmployeeRow } from '../db/schema';

type Person = Pick<EmployeeRow, 'id' | 'authUsername' | 'managerId' | 'isActive'>;

/**
 * A demo account: an employee with a login (Sam, Jordan, Priya). Every visitor shares them, so
 * their role, email and status are locked; demoting the admin would lock everyone out of Admin.
 */
export function hasLogin(employee: Pick<EmployeeRow, 'authUsername'>): boolean {
  return employee.authUsername !== null;
}

/** The head of the company: the one active employee with no manager. */
export function isHeadOfCompany(employee: Pick<EmployeeRow, 'managerId' | 'isActive'>): boolean {
  return employee.isActive && employee.managerId === null;
}

/**
 * Whether `viewer` may deactivate `employee`: they're active, not the viewer, not a demo account
 * and not the head of the company.
 */
export function canDeactivate(employee: Person, viewer: Pick<EmployeeRow, 'id'>): boolean {
  return (
    employee.isActive &&
    employee.id !== viewer.id &&
    !hasLogin(employee) &&
    !isHeadOfCompany(employee)
  );
}

/** Whether `viewer` may change `employee`'s role: not their own, and not a demo account's. */
export function canChangeRole(
  employee: Pick<EmployeeRow, 'id' | 'authUsername'>,
  viewer: Pick<EmployeeRow, 'id'>,
): boolean {
  return employee.id !== viewer.id && !hasLogin(employee);
}

// ── Create and update (2.5.3) ────────────────────────────────────────────────────────────────

export const CHOOSE_MANAGER = 'Choose a manager.';
export const MANAGER_OUTSIDE_TEAM = "Choose an active manager outside this person's team.";
export const HEAD_HAS_NO_MANAGER = "The head of the company can't have a manager.";
export const DEMO_LOCKED = 'Demo accounts keep their role and email.';
export const OWN_ROLE = "You can't change your own role.";
export const EMAIL_TAKEN = 'Another employee already uses this email.';
export const CHOOSE_DEPARTMENT = 'Choose a department.';

/** Roles that may have people reporting to them (2.3 shows approvals to these only). */
export const MANAGER_ROLES: ReadonlySet<EmployeeRow['role']> = new Set(['MANAGER', 'ADMIN']);

/** The fields of a write the org rules look at. */
export type OrgChange = Pick<
  EmployeeRow,
  'email' | 'role' | 'managerId' | 'hireDate' | 'departmentId'
>;

/** What the database says about a write, gathered by employee-writes.ts before the rules run. */
export type OrgFacts = {
  /** The employee as stored, or `null` when creating. */
  existing: Pick<
    EmployeeRow,
    | 'id'
    | 'authUsername'
    | 'email'
    | 'role'
    | 'managerId'
    | 'isActive'
    | 'departmentId'
    | 'hireDate'
  > | null;
  /** The chosen manager as stored, or `null` if there's none or the ID matches nobody. */
  manager: Pick<EmployeeRow, 'isActive' | 'role'> | null;
  /** The chosen manager is the employee or anyone below them, directly or not. */
  managerInTeam: boolean;
  /** Active people reporting directly to the employee (0 when creating). */
  activeReportCount: number;
  /** The first day of the employee's earliest PENDING or APPROVED request, if any. */
  earliestLeaveStart: string | null;
  departmentExists: boolean;
  /** Another employee (any status) already has the email. */
  emailTaken: boolean;
};

/** "3 direct reports", "1 direct report". */
function directReports(count: number): string {
  return `${count} direct report${count === 1 ? '' : 's'}`;
}

/**
 * The manager rule alone: `null` if `change.managerId` is allowed, otherwise the message for
 * `fieldErrors.managerId`. Only a new manager is checked: keeping the one someone already has
 * never fails because of changes elsewhere.
 */
export function managerProblem(
  change: Pick<OrgChange, 'managerId'>,
  facts: OrgFacts,
): string | null {
  const { existing } = facts;
  if (existing && isHeadOfCompany(existing)) {
    return change.managerId === null ? null : HEAD_HAS_NO_MANAGER;
  }
  if (existing && change.managerId === existing.managerId) return null;
  if (change.managerId === null) return CHOOSE_MANAGER;
  const { manager } = facts;
  const usable = manager?.isActive && MANAGER_ROLES.has(manager.role) && !facts.managerInTeam;
  return usable ? null : MANAGER_OUTSIDE_TEAM;
}

/**
 * Every org rule a create (`facts.existing` is `null`) or update breaks, one message per field,
 * checking on an update only the fields it changes:
 * the department, the email (demo accounts first, then uniqueness), the role (your own, demo
 * accounts, then direct reports), the manager ({@link managerProblem}) and the hire date (no
 * later than their earliest pending or approved time off).
 *
 * @param change - The validated input.
 * @param facts - What the database says, from inside the write's transaction.
 * @param viewer - The admin making the change.
 * @param formatDate - Formats an ISO date for a message ("Feb 2, 2027").
 */
export function orgProblems(
  change: OrgChange,
  facts: OrgFacts,
  viewer: Pick<EmployeeRow, 'id'>,
  formatDate: (iso: string) => string,
): Record<string, string> {
  const problems: Record<string, string> = {};
  const { existing } = facts;

  const changed = (field: 'departmentId' | 'hireDate') =>
    existing === null || change[field] !== existing[field];

  if (changed('departmentId') && !facts.departmentExists) {
    problems['departmentId'] = CHOOSE_DEPARTMENT;
  }

  if (existing && hasLogin(existing) && change.email !== existing.email) {
    problems['email'] = DEMO_LOCKED;
  } else if (facts.emailTaken) {
    problems['email'] = EMAIL_TAKEN;
  }

  if (existing && change.role !== existing.role) {
    if (existing.id === viewer.id) problems['role'] = OWN_ROLE;
    else if (hasLogin(existing)) problems['role'] = DEMO_LOCKED;
    else if (change.role === 'EMPLOYEE' && facts.activeReportCount > 0) {
      problems['role'] =
        `Move this person's ${directReports(facts.activeReportCount)} to another manager first.`;
    }
  }

  const manager = managerProblem(change, facts);
  if (manager) problems['managerId'] = manager;

  if (
    changed('hireDate') &&
    facts.earliestLeaveStart &&
    change.hireDate > facts.earliestLeaveStart
  ) {
    problems['hireDate'] =
      `They have time off from ${formatDate(facts.earliestLeaveStart)}. Pick a hire date on or before that.`;
  }
  return problems;
}
