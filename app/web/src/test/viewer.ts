// The signed-in person for web tests: `me` query mocks for each demo account.
import type { MockLink } from '@apollo/client/testing';
import { ViewerQuery } from '../features/viewer/queries';
import type { Role } from '../gql/graphql';

/** The demo people as the API's `me` returns them (matching the seed data). */
export const VIEWERS = {
  EMPLOYEE: {
    __typename: 'Employee',
    id: 'e-sam',
    displayName: 'Sam Chen',
    initials: 'SC',
    avatarColor: '#60a5fa',
    jobTitle: 'Software Engineer',
    role: 'EMPLOYEE',
  },
  MANAGER: {
    __typename: 'Employee',
    id: 'e-jordan',
    displayName: 'Jordan Reyes',
    initials: 'JR',
    avatarColor: '#7c83ff',
    jobTitle: 'Engineering Manager',
    role: 'MANAGER',
  },
  ADMIN: {
    __typename: 'Employee',
    id: 'e-priya',
    displayName: 'Priya Shah',
    initials: 'PS',
    avatarColor: '#4ade80',
    jobTitle: 'Head of People',
    role: 'ADMIN',
  },
} as const satisfies Record<Role, object>;

/** A mock answering the `me` query as the demo person for `role`. */
export function viewerMock(role: Role = 'EMPLOYEE'): MockLink.MockedResponse {
  return { request: { query: ViewerQuery }, result: { data: { me: VIEWERS[role] } } };
}
