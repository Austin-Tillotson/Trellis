import { describe, expect, it } from 'vitest';
import { ENGINEERING, PEOPLE_OPS } from '../../test/employees';
import {
  buildAdminEmployeeFilter,
  showingLabel,
  statusLabel,
  statusOptionLabel,
} from './adminEmployeeList';

const DEPARTMENTS = [ENGINEERING, PEOPLE_OPS];

describe('buildAdminEmployeeFilter', () => {
  it('always sends the status, and a trimmed search from one letter', () => {
    expect(
      buildAdminEmployeeFilter(undefined, { status: 'ACTIVE', department: undefined }, undefined),
    ).toEqual({
      status: 'ACTIVE',
    });
    expect(
      buildAdminEmployeeFilter('  a ', { status: 'ALL', department: undefined }, undefined),
    ).toEqual({
      status: 'ALL',
      search: 'a',
    });
    expect(
      buildAdminEmployeeFilter('   ', { status: 'ACTIVE', department: undefined }, undefined),
    ).toEqual({
      status: 'ACTIVE',
    });
  });

  it('looks the department up by slug, waiting for the departments first', () => {
    const params = { status: 'DEACTIVATED' as const, department: 'people-ops' };
    expect(buildAdminEmployeeFilter(undefined, params, undefined)).toBeUndefined();
    expect(buildAdminEmployeeFilter(undefined, params, DEPARTMENTS)).toEqual({
      status: 'DEACTIVATED',
      departmentId: PEOPLE_OPS.id,
    });
  });

  it('ignores a department that matches none', () => {
    expect(
      buildAdminEmployeeFilter(undefined, { status: 'ACTIVE', department: 'gone' }, DEPARTMENTS),
    ).toEqual({ status: 'ACTIVE' });
  });
});

describe('statusLabel', () => {
  const now = new Date('2026-12-19T18:00:00Z');
  it('says Active, or when they were deactivated, with the year outside this one', () => {
    expect(statusLabel('ACTIVE', null, now)).toBe('Active');
    expect(statusLabel('DEACTIVATED', '2026-09-03T23:00:00Z', now)).toBe('Deactivated Sep 3');
    expect(statusLabel('DEACTIVATED', '2025-07-22T23:00:00Z', now)).toBe(
      'Deactivated Jul 22, 2025',
    );
    expect(statusLabel('DEACTIVATED', null, now)).toBe('Deactivated');
  });

  it('uses the company’s day, not UTC’s', () => {
    // 3am UTC on Sep 4 is still Sep 3 in Denver.
    expect(statusLabel('DEACTIVATED', '2026-09-04T03:00:00Z', now)).toBe('Deactivated Sep 3');
  });
});

describe('labels', () => {
  it('adds each status’s count once known', () => {
    const counts = { active: 50, deactivated: 2, all: 52 };
    expect(statusOptionLabel('ACTIVE', 'Active', undefined)).toBe('Active');
    expect(statusOptionLabel('ACTIVE', 'Active', counts)).toBe('Active (50)');
    expect(statusOptionLabel('DEACTIVATED', 'Deactivated', counts)).toBe('Deactivated (2)');
    expect(statusOptionLabel('ALL', 'All', counts)).toBe('All (52)');
  });

  it('says how many are shown of how many', () => {
    expect(showingLabel(25, 48)).toBe('Showing 25 of 48');
  });
});
