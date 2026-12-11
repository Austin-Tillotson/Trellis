// The viewer's team for web tests: people and `MyTeam` query mocks shaped like the API's.
import type { MockLink } from '@apollo/client/testing';
import { MyTeamQuery } from '../features/dashboard/widgets/queries';

/** Someone in a team list, as `PersonSummaryFields` returns them. */
export function teamPerson(key: string, displayName: string, jobTitle = 'Software Engineer') {
  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('');
  return {
    __typename: 'Employee',
    id: `e-${key}`,
    displayName,
    initials,
    avatarColor: '#7c83ff',
    jobTitle,
  };
}

export const MARCUS = teamPerson('marcus', 'Marcus Lee', 'VP of Engineering');
export const JORDAN = teamPerson('jordan', 'Jordan Reyes', 'Engineering Manager');
export const NINA = teamPerson('nina', 'Nina Alvarez', 'Senior Software Engineer');
export const SAM = teamPerson('sam', 'Sam Chen');
export const LEO = teamPerson('leo', 'Leo Park');

type Team = {
  manager?: ReturnType<typeof teamPerson> | null;
  directReports?: ReturnType<typeof teamPerson>[];
  peers?: ReturnType<typeof teamPerson>[];
};

/** A mock answering `MyTeam` for the viewer `id`. Defaults to Jordan's team: Marcus, then three reports. */
export function myTeamMock(
  id = 'e-jordan',
  { manager = MARCUS, directReports = [NINA, SAM, LEO], peers = [] }: Team = {},
): MockLink.MockedResponse {
  return {
    request: { query: MyTeamQuery },
    result: { data: { me: { __typename: 'Employee', id, manager, directReports, peers } } },
  };
}
