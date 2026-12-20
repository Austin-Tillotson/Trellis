import { InMemoryCache } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import { forgetOrgData } from './adminCache';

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
