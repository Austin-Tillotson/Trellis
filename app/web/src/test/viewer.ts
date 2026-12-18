// The signed-in person for web tests: `me` query mocks for each demo account.
import type { MockLink } from '@apollo/client/testing';
import { ViewerQuery } from '../features/viewer/queries';
import type { Role } from '../gql/graphql';

/** The demo people as the API's `me` returns them (matching the seed data). */
export const VIEWERS = {
  EMPLOYEE: {
    __typename: 'Employee',
    id: 'e-sam',
    preferredFirstName: 'Sam',
    displayName: 'Sam Chen',
    initials: 'SC',
    avatarColor: '#60a5fa',
    jobTitle: 'Software Engineer',
    role: 'EMPLOYEE',
    department: { __typename: 'Department', id: 'd-engineering', name: 'Engineering' },
  },
  MANAGER: {
    __typename: 'Employee',
    id: 'e-jordan',
    preferredFirstName: 'Jordan',
    displayName: 'Jordan Reyes',
    initials: 'JR',
    avatarColor: '#7c83ff',
    jobTitle: 'Engineering Manager',
    role: 'MANAGER',
    department: { __typename: 'Department', id: 'd-engineering', name: 'Engineering' },
  },
  ADMIN: {
    __typename: 'Employee',
    id: 'e-priya',
    preferredFirstName: 'Priya',
    displayName: 'Priya Shah',
    initials: 'PS',
    avatarColor: '#4ade80',
    jobTitle: 'Head of People',
    role: 'ADMIN',
    department: { __typename: 'Department', id: 'd-people-ops', name: 'People Ops' },
  },
} as const satisfies Record<Role, object>;

/**
 * A mock answering the `me` query as the demo person for `role`, with `pendingApprovalCount`
 * requests waiting on them and `unreadAnnouncementCount` posts unread (both 0 by default).
 */
export function viewerMock(
  role: Role = 'EMPLOYEE',
  pendingApprovalCount = 0,
  unreadAnnouncementCount = 0,
): MockLink.MockedResponse {
  return {
    request: { query: ViewerQuery },
    result: { data: { me: VIEWERS[role], pendingApprovalCount, unreadAnnouncementCount } },
  };
}
