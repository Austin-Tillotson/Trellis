import { describe, expect, it } from 'vitest';
import { JORDAN, LEO, MARCUS, NINA, SAM, teamPerson } from '../../../test/team';
import { MAX_TEAM_SHOWN, summariseTeam } from './myTeam';

describe('summariseTeam', () => {
  it('shows an employee their manager and peers, with View team on the manager', () => {
    const summary = summariseTeam({
      id: SAM.id,
      manager: JORDAN,
      directReports: [],
      peers: [NINA, LEO],
    });
    expect(summary.manager).toBe(JORDAN);
    expect(summary.team).toEqual([NINA, LEO]);
    expect(summary.more).toBe(0);
    expect(summary.teamOwnerId).toBe(JORDAN.id);
  });

  it('shows a manager their reports, not their peers, with View team on themselves', () => {
    const summary = summariseTeam({
      id: JORDAN.id,
      manager: MARCUS,
      directReports: [NINA, SAM, LEO],
      peers: [teamPerson('ravi', 'Ravi Kumar')],
    });
    expect(summary.team).toEqual([NINA, SAM, LEO]);
    expect(summary.teamOwnerId).toBe(JORDAN.id);
  });

  it('gives the CEO no manager, only their team', () => {
    const summary = summariseTeam({
      id: 'e-helen',
      manager: null,
      directReports: [MARCUS],
      peers: [],
    });
    expect(summary.manager).toBeNull();
    expect(summary.team).toEqual([MARCUS]);
    expect(summary.teamOwnerId).toBe('e-helen');
  });

  it(`lists the first ${MAX_TEAM_SHOWN}, then counts the rest`, () => {
    const team = Array.from({ length: 8 }, (_, i) => teamPerson(`p${i}`, `Person ${i}`));
    const summary = summariseTeam({
      id: JORDAN.id,
      manager: MARCUS,
      directReports: team,
      peers: [],
    });
    expect(summary.shown).toEqual(team.slice(0, 5));
    expect(summary.more).toBe(3);
  });

  it('has no team or View team for someone with neither manager nor reports', () => {
    const summary = summariseTeam({ id: 'e-solo', manager: null, directReports: [], peers: [] });
    expect(summary.team).toEqual([]);
    expect(summary.teamOwnerId).toBeNull();
  });
});
