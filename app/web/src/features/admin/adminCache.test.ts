import { InMemoryCache } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import { forgetAdminRecords, forgetOrgData } from './adminCache';

describe('forgetOrgData', () => {
  it('drops the lists an org change can make stale, keeping records and other data', () => {
    const cache = new InMemoryCache();
    cache.restore({
      ROOT_QUERY: {
        __typename: 'Query',
        'employees({"first":20})': { __typename: 'EmployeeConnection', edges: [] },
        orgChart: [{ __ref: 'Employee:e-1' }],
        me: { __ref: 'Employee:e-1' },
        'adminEmployees({"first":25})': { __typename: 'AdminEmployeeConnection', edges: [] },
        'managerCandidates({"search":null})': [],
        pendingApprovalCount: 2,
        'adminEmployee({"id":"e-1"})': { __ref: 'AdminEmployee:e-1' },
        pinnedAnnouncements: [],
      },
      'Employee:e-1': { __typename: 'Employee', id: 'e-1', displayName: 'Sam Chen' },
      'AdminEmployee:e-1': {
        __typename: 'AdminEmployee',
        id: 'e-1',
        employee: { __ref: 'Employee:e-1' },
      },
    });
    forgetOrgData(cache);
    const root = cache.extract().ROOT_QUERY ?? {};
    expect(Object.keys(root).sort()).toEqual([
      '__typename',
      'adminEmployee({"id":"e-1"})',
      'pinnedAnnouncements',
    ]);
    expect(cache.extract()['Employee:e-1']).toBeDefined();
  });
});

describe('forgetAdminRecords', () => {
  it("drops only these people's admin records, and the queries that load them", () => {
    const cache = new InMemoryCache();
    cache.restore({
      ROOT_QUERY: {
        __typename: 'Query',
        'adminEmployee({"id":"e-1"})': { __ref: 'AdminEmployee:e-1' },
        'adminEmployee({"id":"e-2"})': { __ref: 'AdminEmployee:e-2' },
      },
      'AdminEmployee:e-1': { __typename: 'AdminEmployee', id: 'e-1' },
      'AdminEmployee:e-2': { __typename: 'AdminEmployee', id: 'e-2' },
    });
    forgetAdminRecords(cache, ['e-2']);
    const data = cache.extract();
    expect(Object.keys(data.ROOT_QUERY ?? {}).sort()).toEqual([
      '__typename',
      'adminEmployee({"id":"e-1"})',
    ]);
    expect(data['AdminEmployee:e-1']).toBeDefined();
    expect(data['AdminEmployee:e-2']).toBeUndefined();
  });
});
