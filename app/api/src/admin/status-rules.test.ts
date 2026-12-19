import { describe, expect, it } from 'vitest';
import { CHOOSE_MANAGER, canDeactivate, MANAGER_OUTSIDE_TEAM } from './org-rules';
import {
  ALREADY_ACTIVE,
  ALREADY_DEACTIVATED,
  CANT_DEACTIVATE_DEMO,
  CANT_DEACTIVATE_HEAD,
  CANT_DEACTIVATE_SELF,
  canManage,
  deactivationRefusal,
  OLD_MANAGER_CANT,
  OLD_MANAGER_INACTIVE,
  reactivationManagerProblem,
  reactivationRefusal,
} from './status-rules';

const viewer = { id: 'priya' };
const person = (change: Partial<Parameters<typeof deactivationRefusal>[0]> = {}) => ({
  id: 'ravi',
  authUsername: null,
  managerId: 'marcus',
  isActive: true,
  ...change,
});

describe('deactivationRefusal', () => {
  it.each([
    ['an active employee', person(), null],
    [
      'yourself',
      person({ id: 'priya', authUsername: 'demo-admin' }),
      { code: 'FORBIDDEN', message: CANT_DEACTIVATE_SELF },
    ],
    [
      'a demo account',
      person({ authUsername: 'demo-employee' }),
      { code: 'FORBIDDEN', message: CANT_DEACTIVATE_DEMO },
    ],
    [
      'the head of the company',
      person({ managerId: null }),
      { code: 'FORBIDDEN', message: CANT_DEACTIVATE_HEAD },
    ],
    [
      'someone already deactivated',
      person({ isActive: false }),
      { code: 'CONFLICT', message: ALREADY_DEACTIVATED },
    ],
  ])('%s', (_name, employee, expected) => {
    expect(deactivationRefusal(employee, viewer)).toEqual(expected);
  });

  it("agrees with the record's canDeactivate flag", () => {
    const cases = [
      person(),
      person({ id: 'priya' }),
      person({ authUsername: 'demo-manager' }),
      person({ managerId: null }),
      person({ isActive: false }),
    ];
    for (const employee of cases) {
      expect(canDeactivate(employee, viewer), employee.id).toBe(
        deactivationRefusal(employee, viewer) === null,
      );
    }
  });
});

describe('reactivationRefusal', () => {
  it('refuses only someone already active', () => {
    expect(reactivationRefusal({ isActive: true })).toEqual({
      code: 'CONFLICT',
      message: ALREADY_ACTIVE,
    });
    expect(reactivationRefusal({ isActive: false })).toBeNull();
  });
});

describe('canManage', () => {
  it.each([
    [
      'an active manager outside the team',
      { isActive: true, role: 'MANAGER' as const },
      false,
      true,
    ],
    ['an active admin', { isActive: true, role: 'ADMIN' as const }, false, true],
    ['someone in the team', { isActive: true, role: 'MANAGER' as const }, true, false],
    ['an inactive manager', { isActive: false, role: 'MANAGER' as const }, false, false],
    ['an employee', { isActive: true, role: 'EMPLOYEE' as const }, false, false],
    ['nobody', null, false, false],
  ])('%s', (_name, manager, inTeam, expected) => {
    expect(canManage(manager, inTeam)).toBe(expected);
  });
});

describe('reactivationManagerProblem', () => {
  const manager = { isActive: true, role: 'MANAGER' as const };
  it.each([
    ['a suitable old manager', false, { manager, inTeam: false }, null],
    ['a suitable chosen manager', true, { manager, inTeam: false }, null],
    [
      'an old manager who has left',
      false,
      { manager: { ...manager, isActive: false }, inTeam: false },
      OLD_MANAGER_INACTIVE,
    ],
    [
      'an old manager who is now an employee',
      false,
      { manager: { ...manager, role: 'EMPLOYEE' as const }, inTeam: false },
      OLD_MANAGER_CANT,
    ],
    [
      'an old manager who matches nobody',
      false,
      { manager: null, inTeam: false },
      OLD_MANAGER_CANT,
    ],
    [
      'an unsuitable chosen manager',
      true,
      { manager: { ...manager, isActive: false }, inTeam: false },
      MANAGER_OUTSIDE_TEAM,
    ],
    ['a chosen manager in their team', true, { manager, inTeam: true }, MANAGER_OUTSIDE_TEAM],
    ['no manager at all', false, null, CHOOSE_MANAGER],
  ])('%s', (_name, chosen, facts, expected) => {
    expect(reactivationManagerProblem(chosen, facts)).toBe(expected);
  });
});
