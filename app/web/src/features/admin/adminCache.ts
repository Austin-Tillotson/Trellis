// What the rest of the app must load again after an admin changes someone's record.
import type { ApolloCache } from '@apollo/client';

/**
 * The top-level fields that can show a changed name, job, department, manager or role: the
 * directory and its filters, profiles, the org chart (and My team, which reads it), the viewer,
 * who's out, approvals (a new manager takes over pending requests) and the admin's own lists.
 * The editor's form options (departments and locations) are refetched instead, so the form keeps
 * them while the new ones load.
 */
const ORG_FIELDS = [
  'adminEmployees',
  'managerCandidates',
  'employees',
  'employeeFilterOptions',
  'employee',
  'orgChart',
  'me',
  'whosOut',
  'approvalQueue',
  'pendingApprovalCount',
  'myLeaveRequests',
] as const;

/**
 * Drops every cached result an org change can make stale. Lists on screen load again straight
 * away; the rest load when next shown. The changed record itself comes back with the mutation,
 * so it updates everywhere it's cached without this.
 */
export function forgetOrgData(cache: ApolloCache) {
  for (const fieldName of ORG_FIELDS) cache.evict({ id: 'ROOT_QUERY', fieldName });
  cache.gc();
}

/**
 * Drops the cached admin records of these people, so their editors load them again: for the
 * reports a deactivation moved to a new manager. Only those, as dropping every record would
 * remount the open editor's form.
 */
export function forgetAdminRecords(cache: ApolloCache, ids: readonly string[]) {
  for (const id of ids) {
    cache.evict({ id: cache.identify({ __typename: 'AdminEmployee', id }) });
    cache.evict({ id: 'ROOT_QUERY', fieldName: 'adminEmployee', args: { id } });
  }
  cache.gc();
}
