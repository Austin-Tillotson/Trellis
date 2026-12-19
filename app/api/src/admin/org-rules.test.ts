import { describe, expect, it } from 'vitest';
import { canChangeRole, canDeactivate, hasLogin, isHeadOfCompany } from './org-rules';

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
