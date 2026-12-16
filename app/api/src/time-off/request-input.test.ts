// The request rules on their own, one test per rule in the design's table. These are pure, so the
// dates here are fixed; the database-backed tests (requests.test.ts) work relative to today.
import { describe, expect, it } from 'vitest';
import {
  costProblems,
  dateProblems,
  datesUsable,
  formatRuleDate,
  noteProblems,
  requestInputSchema,
  type RequestFacts,
  type RequestInput,
} from './request-input';

const TODAY = '2026-12-15';

function input(fields: Partial<RequestInput> = {}): RequestInput {
  return {
    type: 'VACATION',
    startDate: '2027-01-04',
    endDate: '2027-01-08',
    startsMidday: false,
    endsMidday: false,
    note: null,
    ...fields,
  };
}

const fine: RequestFacts = { halfDays: 10, overlap: null, remainingHalfDays: 40 };

describe('requestInputSchema', () => {
  it('defaults the midday flags to false, also when sent as null', () => {
    const base = { type: 'SICK', startDate: '2027-01-04', endDate: '2027-01-04' };
    expect(requestInputSchema.parse(base)).toMatchObject({
      startsMidday: false,
      endsMidday: false,
    });
    expect(
      requestInputSchema.parse({ ...base, startsMidday: null, endsMidday: null }),
    ).toMatchObject({ startsMidday: false, endsMidday: false });
  });

  it('trims the note, and treats blank as no note', () => {
    const base = { type: 'SICK', startDate: '2027-01-04', endDate: '2027-01-04' };
    expect(requestInputSchema.parse({ ...base, note: '  Dentist  ' }).note).toBe('Dentist');
    expect(requestInputSchema.parse({ ...base, note: '   ' }).note).toBeNull();
    expect(requestInputSchema.parse({ ...base, note: null }).note).toBeNull();
    expect(requestInputSchema.parse(base).note).toBeNull();
  });
});

describe('dateProblems', () => {
  it('accepts a normal request', () => {
    expect(dateProblems(input(), TODAY)).toEqual({});
  });

  it('rejects an end before the start', () => {
    expect(dateProblems(input({ endDate: '2027-01-03' }), TODAY)).toEqual({
      endDate: "The end date can't be before the start date.",
    });
  });

  it('allows today but not yesterday, except for sick days', () => {
    expect(dateProblems(input({ startDate: TODAY }), TODAY)).toEqual({});
    expect(dateProblems(input({ startDate: '2026-12-14' }), TODAY)).toEqual({
      startDate: 'Pick today or a later date.',
    });
    expect(dateProblems(input({ type: 'PERSONAL', startDate: '2026-12-14' }), TODAY)).toEqual({
      startDate: 'Pick today or a later date.',
    });
  });

  it('lets a sick day start up to 30 days ago', () => {
    const sick = (startDate: string) => input({ type: 'SICK', startDate, endDate: '2026-12-15' });
    expect(dateProblems(sick('2026-11-15'), TODAY)).toEqual({});
    expect(dateProblems(sick('2026-11-14'), TODAY)).toEqual({
      startDate: 'Sick days can start up to 30 days ago.',
    });
  });

  it('allows a start up to the end of next year', () => {
    const at = (startDate: string) => input({ startDate, endDate: startDate });
    expect(dateProblems(at('2027-12-31'), TODAY)).toEqual({});
    expect(dateProblems(at('2028-01-03'), TODAY)).toEqual({
      startDate: 'You can request up to the end of next year.',
    });
  });

  it('allows 60 calendar days, counting both ends, but not 61', () => {
    expect(dateProblems(input({ startDate: '2027-01-01', endDate: '2027-03-01' }), TODAY)).toEqual(
      {},
    );
    expect(dateProblems(input({ startDate: '2027-01-01', endDate: '2027-03-02' }), TODAY)).toEqual({
      endDate: 'Requests can be at most 60 days long. Split longer leave.',
    });
  });

  it('rejects a single day that starts and ends at midday, but not two days that do', () => {
    const day = { startDate: '2027-01-04', startsMidday: true, endsMidday: true };
    expect(dateProblems(input({ ...day, endDate: '2027-01-04' }), TODAY)).toEqual({
      endsMidday: "A single day can't start and end at midday. Choose a half day instead.",
    });
    expect(dateProblems(input({ ...day, endDate: '2027-01-05' }), TODAY)).toEqual({});
  });

  it('reports one problem per field, and problems on different fields together', () => {
    const problems = dateProblems(input({ startDate: '2026-12-01', endDate: '2026-11-30' }), TODAY);
    expect(problems).toEqual({
      endDate: "The end date can't be before the start date.",
      startDate: 'Pick today or a later date.',
    });
    expect(datesUsable(problems)).toBe(false);
    expect(datesUsable({ note: 'Too long' })).toBe(true);
  });
});

describe('noteProblems', () => {
  it('allows 500 characters but not 501', () => {
    expect(noteProblems(input({ note: 'a'.repeat(500) }))).toEqual({});
    expect(noteProblems(input({ note: 'a'.repeat(501) }))).toEqual({
      note: 'Keep the note under 500 characters.',
    });
    expect(noteProblems(input())).toEqual({});
  });
});

describe('costProblems', () => {
  it('accepts a request that costs something, overlaps nothing and fits', () => {
    expect(costProblems(input(), fine, TODAY)).toEqual({});
  });

  it('rejects dates that are all weekends or holidays, and stops there', () => {
    expect(costProblems(input(), { ...fine, halfDays: 0, remainingHalfDays: 0 }, TODAY)).toEqual({
      endDate: 'These dates are all weekends or holidays.',
    });
  });

  it('names the first day both requests share, with the type and status', () => {
    const overlap = (startDate: string, endDate: string) =>
      costProblems(
        input({ startDate: '2026-12-21', endDate: '2026-12-28' }),
        { ...fine, overlap: { startDate, endDate, type: 'VACATION', status: 'PENDING' } },
        TODAY,
      );
    // Starts before the new request: the shared day is the new request's start.
    expect(overlap('2026-12-18', '2026-12-22')).toEqual({
      startDate: 'You already have time off on Dec 21 (Vacation, pending).',
    });
    // Starts inside it: its own start.
    expect(overlap('2026-12-23', '2026-12-23')).toEqual({
      startDate: 'You already have time off on Dec 23 (Vacation, pending).',
    });
  });

  it('adds the year when the shared day is in another year', () => {
    expect(
      costProblems(
        input({ type: 'SICK', startDate: '2028-01-04', endDate: '2028-01-05' }),
        {
          ...fine,
          overlap: {
            startDate: '2028-01-03',
            endDate: '2028-01-04',
            type: 'SICK',
            status: 'APPROVED',
          },
        },
        TODAY,
      ),
    ).toEqual({ startDate: 'You already have time off on Jan 4, 2028 (Sick, approved).' });
  });

  it.each<[number, number, string]>([
    [4, 6, 'You have 2 personal days left; this needs 3.'],
    [2, 3, 'You have 1 personal day left; this needs 1.5.'],
    [1, 2, 'You have 0.5 personal days left; this needs 1.'],
    [0, 1, 'You have 0 personal days left; this needs 0.5.'],
    [-2, 2, 'You have 0 personal days left; this needs 1.'],
  ])('rejects %i half-days left for %i: %s', (remainingHalfDays, halfDays, message) => {
    expect(
      costProblems(
        input({ type: 'PERSONAL' }),
        { halfDays, overlap: null, remainingHalfDays },
        TODAY,
      ),
    ).toEqual({ type: message });
  });

  it('allows a request that uses exactly what is left', () => {
    expect(costProblems(input(), { ...fine, halfDays: 6, remainingHalfDays: 6 }, TODAY)).toEqual(
      {},
    );
  });

  it('reports an overlap and the balance together', () => {
    const problems = costProblems(
      input(),
      {
        halfDays: 10,
        overlap: {
          startDate: '2027-01-04',
          endDate: '2027-01-04',
          type: 'PERSONAL',
          status: 'APPROVED',
        },
        remainingHalfDays: 4,
      },
      TODAY,
    );
    expect(Object.keys(problems)).toEqual(['startDate', 'type']);
  });
});

describe('formatRuleDate', () => {
  it('leaves out the year only for dates in the same year as today', () => {
    expect(formatRuleDate('2026-12-23', TODAY)).toBe('Dec 23');
    expect(formatRuleDate('2027-01-04', TODAY)).toBe('Jan 4, 2027');
  });
});
