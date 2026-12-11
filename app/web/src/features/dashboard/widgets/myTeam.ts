import type { PersonSummaryFieldsFragment } from '../../../gql/graphql';

/** How many teammates the widget lists before "+N more". */
export const MAX_TEAM_SHOWN = 5;

type TeamData = {
  id: string;
  manager?: PersonSummaryFieldsFragment | null;
  directReports: readonly PersonSummaryFieldsFragment[];
  peers: readonly PersonSummaryFieldsFragment[];
};

export type TeamSummary = {
  manager: PersonSummaryFieldsFragment | null;
  /** Managers see their direct reports; everyone else, their peers. */
  team: readonly PersonSummaryFieldsFragment[];
  /** The first {@link MAX_TEAM_SHOWN} of `team`. */
  shown: readonly PersonSummaryFieldsFragment[];
  /** How many of `team` aren't shown. */
  more: number;
  /**
   * Whose profile lists the whole team under "Direct reports": a manager's own, otherwise their
   * manager's. `null` for someone with neither (no "View team" link).
   */
  teamOwnerId: string | null;
};

/** What the My team widget shows for the viewer. */
export function summariseTeam(me: TeamData): TeamSummary {
  const manages = me.directReports.length > 0;
  const team = manages ? me.directReports : me.peers;
  const manager = me.manager ?? null;
  return {
    manager,
    team,
    shown: team.slice(0, MAX_TEAM_SHOWN),
    more: Math.max(0, team.length - MAX_TEAM_SHOWN),
    teamOwnerId: manages ? me.id : (manager?.id ?? null),
  };
}
