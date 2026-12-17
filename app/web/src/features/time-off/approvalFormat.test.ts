import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import {
  approvalMeta,
  APPROVE_FAILED,
  balanceAfterText,
  decisionAnnouncement,
  decisionErrorFrom,
  hasStarted,
  submittedText,
  teamImpact,
} from './approvalFormat';

const TODAY = '2026-12-15';
// Noon in Denver on a day, as the API's timestamps would give it.
const at = (day: string) => `${day}T19:00:00.000Z`;

describe('submittedText', () => {
  it.each<[string, string]>([
    [at('2026-12-15'), 'submitted today'],
    [at('2026-12-14'), 'submitted yesterday'],
    [at('2026-12-13'), 'submitted 2 days ago'],
    [at('2026-11-15'), 'submitted 30 days ago'],
    [at('2026-11-14'), 'submitted Nov 14'],
    [at('2025-12-01'), 'submitted Dec 1, 2025'],
  ])('writes %s as %j', (submittedAt, text) => {
    expect(submittedText(submittedAt, TODAY)).toBe(text);
  });

  it('goes by the company’s date: late evening in Denver is still that day', () => {
    // 11pm in Denver on Dec 14 is 6am UTC on Dec 15.
    expect(submittedText('2026-12-15T06:00:00.000Z', TODAY)).toBe('submitted yesterday');
  });
});

describe('approval card lines', () => {
  it('joins the dates, working days and when it was submitted', () => {
    expect(
      approvalMeta(
        { startDate: '2026-12-21', endDate: '2026-12-31', days: 7, submittedAt: at('2026-12-13') },
        TODAY,
      ),
    ).toBe('Dec 21 – 31 · 7 working days · submitted 2 days ago');
    expect(
      approvalMeta(
        { startDate: '2027-01-04', endDate: '2027-01-04', days: 0.5, submittedAt: at(TODAY) },
        TODAY,
      ),
    ).toBe('Jan 4, 2027 · 0.5 working days · submitted today');
  });

  it('gives the balance after and the team’s busiest day, or nothing without one', () => {
    expect(balanceAfterText({ remainingAfter: 4, allowance: 20 })).toBe('4 of 20 days');
    expect(balanceAfterText({ remainingAfter: 2.5, allowance: 4 })).toBe('2.5 of 4 days');
    expect(teamImpact({ busiestDate: '2026-12-23', teamIn: 2, teamSize: 4 }, TODAY)).toEqual({
      label: 'Team on Dec 23',
      value: '2 of 4 in',
    });
    expect(teamImpact({ busiestDate: null, teamIn: 4, teamSize: 4 }, TODAY)).toBeNull();
  });

  it('marks requests starting today or earlier as started', () => {
    expect(hasStarted({ startDate: '2026-12-15' }, TODAY)).toBe(true);
    expect(hasStarted({ startDate: '2026-12-01' }, TODAY)).toBe(true);
    expect(hasStarted({ startDate: '2026-12-16' }, TODAY)).toBe(false);
  });
});

describe('decisions', () => {
  it('announce who and what', () => {
    const request = { type: 'SICK' as const, employee: { displayName: 'Ravi Kumar' } };
    expect(decisionAnnouncement('APPROVED', request)).toBe("Approved Ravi Kumar's sick");
    expect(decisionAnnouncement('DENIED', request)).toBe("Denied Ravi Kumar's sick");
  });

  it('use the API’s message for a conflict or a missing request, else the fallback', () => {
    const graphQLError = (code: string, message: string) =>
      new CombinedGraphQLErrors({ errors: [{ message, extensions: { code } }] });
    expect(decisionErrorFrom(graphQLError('CONFLICT', 'Already decided'), APPROVE_FAILED)).toEqual({
      message: 'Already decided',
      conflict: true,
    });
    expect(decisionErrorFrom(graphQLError('NOT_FOUND', 'Not found'), APPROVE_FAILED)).toEqual({
      message: 'Not found',
      conflict: true,
    });
    expect(decisionErrorFrom(graphQLError('INTERNAL', 'Boom'), APPROVE_FAILED)).toEqual({
      message: APPROVE_FAILED,
      conflict: false,
    });
    expect(decisionErrorFrom(new Error('offline'), APPROVE_FAILED).conflict).toBe(false);
  });
});
