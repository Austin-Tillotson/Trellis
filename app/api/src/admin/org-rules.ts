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
