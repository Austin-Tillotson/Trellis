import { describe, expect, it } from 'vitest';
import { ENGINEERING, FILTER_OPTIONS, GRAPHQL_SKILL } from '../../test/employees';
import {
  buildEmployeeFilter,
  countLabel,
  describeCompany,
  resolveFilters,
} from './directoryFilter';
import type { DirectoryParams } from './useDirectoryParams';

const NONE: DirectoryParams = {
  q: undefined,
  department: undefined,
  location: undefined,
  skill: undefined,
};

describe('buildEmployeeFilter', () => {
  it('is empty with nothing set', () => {
    expect(buildEmployeeFilter(undefined, NONE, undefined)).toEqual({});
  });

  it('sends a trimmed search of at least 2 characters, without waiting for the options', () => {
    expect(buildEmployeeFilter('  graph ', NONE, undefined)).toEqual({ search: 'graph' });
    expect(buildEmployeeFilter(' g ', NONE, undefined)).toEqual({});
  });

  it('maps the select filters to IDs and names from the options', () => {
    const params = {
      q: 'graph',
      department: 'engineering',
      location: 'Denver',
      skill: GRAPHQL_SKILL.id,
    };
    expect(buildEmployeeFilter('graph', params, FILTER_OPTIONS)).toEqual({
      search: 'graph',
      departmentIds: [ENGINEERING.id],
      locations: ['Denver'],
      skillIds: [GRAPHQL_SKILL.id],
    });
  });

  it('is not ready while a select filter waits for the options', () => {
    expect(
      buildEmployeeFilter(undefined, { ...NONE, location: 'Denver' }, undefined),
    ).toBeUndefined();
  });

  it('drops values the options do not have', () => {
    const params = {
      ...NONE,
      department: 'marketing',
      location: 'Paris',
      skill: '99999999-9999-4999-8999-999999999999',
    };
    expect(buildEmployeeFilter(undefined, params, FILTER_OPTIONS)).toEqual({});
  });
});

describe('resolveFilters', () => {
  it('labels the active filters in a fixed order', () => {
    const params = { ...NONE, skill: GRAPHQL_SKILL.id, department: 'engineering' };
    expect(resolveFilters(params, FILTER_OPTIONS).active).toEqual([
      { key: 'department', label: 'Engineering' },
      { key: 'skill', label: 'GraphQL' },
    ]);
  });
});

describe('labels', () => {
  it('describes the company from the department counts', () => {
    expect(describeCompany(FILTER_OPTIONS)).toBe('20 people across 2 departments');
  });

  it('counts employees', () => {
    expect(countLabel(14)).toBe('14 employees');
    expect(countLabel(1)).toBe('1 employee');
    expect(countLabel(0)).toBe('0 employees');
  });
});
