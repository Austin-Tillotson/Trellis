import { describe, expect, it } from 'vitest';
import {
  describeRequest,
  detailQuotes,
  halfDayText,
  holidayParts,
  parseWhen,
  requestDetail,
  requestTimeOffHref,
  timeOffDescription,
} from './timeOffFormat';

const TODAY = '2026-12-15';
const MARCUS = { id: 'e-marcus', preferredFirstName: 'Marcus' };
const MARCUS_DECIDER = { id: 'e-marcus', displayName: 'Marcus Lee' };
const BASE = {
  note: null,
  // 17:00 UTC is 10:00 in Denver, Nov 28.
  submittedAt: '2026-11-28T17:00:00.000Z',
  approver: MARCUS,
  decidedBy: null,
  decisionNote: null,
  cancelledAt: null,
};

describe('requestDetail', () => {
  it.each<[string, Parameters<typeof requestDetail>[0], string, boolean]>([
    [
      'pending with a note',
      { ...BASE, status: 'PENDING', note: 'Family trip' },
      'Submitted Nov 28 · “Family trip”',
      true,
    ],
    ['pending without a note', { ...BASE, status: 'PENDING' }, 'Submitted Nov 28', false],
    [
      'approved',
      { ...BASE, status: 'APPROVED', decidedBy: MARCUS_DECIDER },
      'Approved by Marcus Lee',
      false,
    ],
    [
      'approved with a note',
      { ...BASE, status: 'APPROVED', decidedBy: MARCUS_DECIDER, decisionNote: 'Enjoy!' },
      'Approved by Marcus Lee · “Enjoy!”',
      true,
    ],
    [
      'approved automatically',
      { ...BASE, status: 'APPROVED', approver: null },
      'Approved automatically',
      false,
    ],
    [
      'denied',
      {
        ...BASE,
        status: 'DENIED',
        decidedBy: MARCUS_DECIDER,
        decisionNote: 'Release week, can we move this?',
      },
      'Denied · “Release week, can we move this?”',
      true,
    ],
    // 06:30 UTC on Dec 3 is still Dec 2 in Denver.
    [
      'cancelled',
      { ...BASE, status: 'CANCELLED', cancelledAt: '2026-12-03T06:30:00.000Z' },
      'Cancelled Dec 2',
      false,
    ],
    ['cancelled without a time', { ...BASE, status: 'CANCELLED' }, 'Cancelled', false],
    [
      'submitted last year',
      { ...BASE, status: 'PENDING', submittedAt: '2025-12-30T17:00:00.000Z' },
      'Submitted Dec 30, 2025',
      false,
    ],
  ])('reads %s', (_name, request, text, quotes) => {
    expect(requestDetail(request, TODAY)).toBe(text);
    expect(detailQuotes(request)).toBe(quotes);
  });
});

describe('halfDayText', () => {
  const days = {
    startDate: '2027-02-15',
    endDate: '2027-02-17',
    startsMidday: false,
    endsMidday: false,
  };
  it.each<[Partial<typeof days>, string | null]>([
    [{}, null],
    [{ startsMidday: true }, 'Starts at midday'],
    [{ endsMidday: true }, 'Ends at midday'],
    [{ startsMidday: true, endsMidday: true }, 'Starts and ends at midday'],
    [{ endDate: '2027-02-15', startsMidday: true }, 'Afternoon only'],
    [{ endDate: '2027-02-15', endsMidday: true }, 'Morning only'],
  ])('describes %o as %j', (change, text) => {
    expect(halfDayText({ ...days, ...change })).toBe(text);
  });
});

describe('parseWhen', () => {
  it.each<[string | null, string]>([
    [null, 'UPCOMING'],
    ['past', 'PAST'],
    ['ALL', 'ALL'],
    ['upcoming', 'UPCOMING'],
    ['soon', 'UPCOMING'],
  ])('reads %j as %s', (param, when) => {
    expect(parseWhen(param)).toBe(when);
  });
});

describe('timeOffDescription', () => {
  it('mentions reviewing only for reviewers', () => {
    expect(timeOffDescription(true)).toBe("Plan leave and review your team's requests");
    expect(timeOffDescription(false)).toBe('Plan and track your leave');
  });
});

describe('requestTimeOffHref', () => {
  it('adds request=new and keeps the rest of the search', () => {
    expect(requestTimeOffHref('')).toBe('?request=new');
    expect(requestTimeOffHref('?when=past')).toBe('?when=past&request=new');
    expect(requestTimeOffHref(new URLSearchParams('request=new'))).toBe('?request=new');
  });
});

describe('describeRequest and holidayParts', () => {
  it('write a request and a holiday date', () => {
    expect(
      describeRequest({ type: 'VACATION', startDate: '2026-12-22', endDate: '2027-01-02' }, TODAY),
    ).toBe('your vacation request for Dec 22, 2026 – Jan 2, 2027');
    expect(holidayParts('2026-12-24')).toEqual({ month: 'Dec', day: '24', weekday: 'Thursday' });
  });
});
