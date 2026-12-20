// The rules for deactivating and reactivating an employee (2.5.4), as pure functions over what
// employee-status.ts reads from the database. The record's `canDeactivate` flag (org-rules.ts)
// agrees with deactivationRefusal: the flag is true exactly when it returns null.
import type { EmployeeRow } from '../db/schema';
import {
  CHOOSE_MANAGER,
  hasLogin,
  isHeadOfCompany,
  MANAGER_OUTSIDE_TEAM,
  MANAGER_ROLES,
} from './org-rules';

export const CANT_DEACTIVATE_SELF = "You can't deactivate yourself.";
export const CANT_DEACTIVATE_DEMO = "Demo accounts can't be deactivated.";
export const CANT_DEACTIVATE_HEAD = "The head of the company can't be deactivated.";
export const ALREADY_DEACTIVATED = 'This employee is already deactivated.';
export const ALREADY_ACTIVE = 'This employee is already active.';
export const CHOOSE_REASSIGN_TARGET = 'Choose who their direct reports will report to.';
export const OLD_MANAGER_INACTIVE = 'Their old manager is no longer active. Choose a new manager.';
export const OLD_MANAGER_CANT = "Their old manager can't take them back. Choose a new manager.";

type Person = Pick<EmployeeRow, 'id' | 'authUsername' | 'managerId' | 'isActive'>;

/** Why an admin can't deactivate someone: refused outright, or they've already left. */
export type Refusal = { code: 'FORBIDDEN' | 'CONFLICT'; message: string };

/**
 * Why `viewer` can't deactivate `employee`, or `null` if they can. Checked in the design's order:
 * yourself, a demo account, the head of the company (`FORBIDDEN`), then already deactivated
 * (`CONFLICT`).
 */
export function deactivationRefusal(
  employee: Person,
  viewer: Pick<EmployeeRow, 'id'>,
): Refusal | null {
  if (employee.id === viewer.id) return { code: 'FORBIDDEN', message: CANT_DEACTIVATE_SELF };
  if (hasLogin(employee)) return { code: 'FORBIDDEN', message: CANT_DEACTIVATE_DEMO };
  if (isHeadOfCompany(employee)) return { code: 'FORBIDDEN', message: CANT_DEACTIVATE_HEAD };
  if (!employee.isActive) return { code: 'CONFLICT', message: ALREADY_DEACTIVATED };
  return null;
}

/** Why someone can't be reactivated, or `null` if they can: only an active employee can't. */
export function reactivationRefusal(employee: Pick<EmployeeRow, 'isActive'>): Refusal | null {
  return employee.isActive ? { code: 'CONFLICT', message: ALREADY_ACTIVE } : null;
}

/**
 * Whether `manager` can take people from `employee`'s position: active, a manager or admin, and
 * not `employee` or anyone in their team (`inTeam`). The same test as the 2.5.3 manager rule.
 */
export function canManage(
  manager: Pick<EmployeeRow, 'isActive' | 'role'> | null,
  inTeam: boolean,
): boolean {
  return manager !== null && manager.isActive && MANAGER_ROLES.has(manager.role) && !inTeam;
}

/** What employee-status.ts read about the manager a reactivation would use. */
export type ManagerFacts = {
  manager: Pick<EmployeeRow, 'isActive' | 'role'> | null;
  inTeam: boolean;
};

/**
 * The problem with the manager a reactivation would use, or `null` if they pass the 2.5.3
 * manager rule ({@link canManage}).
 *
 * @param chosen - The admin chose `managerId`; otherwise it's the old manager.
 * @param facts - About that manager, or `null` if there's none at all.
 */
export function reactivationManagerProblem(
  chosen: boolean,
  facts: ManagerFacts | null,
): string | null {
  if (facts === null) return CHOOSE_MANAGER;
  if (canManage(facts.manager, facts.inTeam)) return null;
  if (chosen) return MANAGER_OUTSIDE_TEAM;
  return facts.manager?.isActive === false ? OLD_MANAGER_INACTIVE : OLD_MANAGER_CANT;
}
