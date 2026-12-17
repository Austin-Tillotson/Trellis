import { CombinedGraphQLErrors } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import {
  dayPartOf,
  earliestStart,
  firstErrorField,
  INITIAL_VALUES,
  initRequestForm,
  isDirty,
  latestDay,
  problemsByField,
  requestFormReducer,
  SUBMIT_FAILED,
  submitErrorsFrom,
  toInput,
  type RequestFormAction,
  type RequestFormState,
} from './requestForm';

const run = (...actions: RequestFormAction[]): RequestFormState =>
  actions.reduce(requestFormReducer, initRequestForm());

describe('requestFormReducer', () => {
  it('starts as Vacation, with no dates, whole days and no note', () => {
    expect(initRequestForm().values).toEqual({
      type: 'VACATION',
      startDate: '',
      endDate: '',
      startsMidday: false,
      endsMidday: false,
      note: '',
    });
  });

  it('fills To with From when To is empty or earlier, and keeps a later To', () => {
    expect(run({ type: 'setStartDate', value: '2027-02-15' }).values.endDate).toBe('2027-02-15');
    const later = run(
      { type: 'setStartDate', value: '2027-02-15' },
      { type: 'setEndDate', value: '2027-02-19' },
      { type: 'setStartDate', value: '2027-02-17' },
    );
    expect(later.values).toMatchObject({ startDate: '2027-02-17', endDate: '2027-02-19' });
    const earlier = run(
      { type: 'setStartDate', value: '2027-02-15' },
      { type: 'setEndDate', value: '2027-02-16' },
      { type: 'setStartDate', value: '2027-02-20' },
    );
    expect(earlier.values.endDate).toBe('2027-02-20');
  });

  it('leaves To alone when From is cleared', () => {
    const state = run(
      { type: 'setStartDate', value: '2027-02-15' },
      { type: 'setStartDate', value: '' },
    );
    expect(state.values).toMatchObject({ startDate: '', endDate: '2027-02-15' });
  });

  it('sets a single day’s part from both midday flags', () => {
    const day = run({ type: 'setStartDate', value: '2027-02-15' });
    const morning = requestFormReducer(day, { type: 'setDayPart', value: 'MORNING' });
    expect(morning.values).toMatchObject({ startsMidday: false, endsMidday: true });
    expect(dayPartOf(morning.values)).toBe('MORNING');
    const afternoon = requestFormReducer(morning, { type: 'setDayPart', value: 'AFTERNOON' });
    expect(afternoon.values).toMatchObject({ startsMidday: true, endsMidday: false });
    expect(dayPartOf(afternoon.values)).toBe('AFTERNOON');
    const full = requestFormReducer(afternoon, { type: 'setDayPart', value: 'FULL' });
    expect(dayPartOf(full.values)).toBe('FULL');
  });

  it('makes the day whole when a range with both half days becomes one day', () => {
    const state = run(
      { type: 'setStartDate', value: '2027-02-15' },
      { type: 'setEndDate', value: '2027-02-17' },
      { type: 'setStartsMidday', value: true },
      { type: 'setEndsMidday', value: true },
    );
    expect(state.values).toMatchObject({ startsMidday: true, endsMidday: true });
    const single = requestFormReducer(state, { type: 'setEndDate', value: '2027-02-15' });
    expect(single.values).toMatchObject({ startsMidday: false, endsMidday: false });
  });

  it('keeps one half day when a range becomes one day', () => {
    const state = run(
      { type: 'setStartDate', value: '2027-02-15' },
      { type: 'setEndDate', value: '2027-02-17' },
      { type: 'setEndsMidday', value: true },
      { type: 'setEndDate', value: '2027-02-15' },
    );
    expect(dayPartOf(state.values)).toBe('MORNING');
  });

  it('clears a submit problem when its field changes, and keeps the others', () => {
    const failed = run({
      type: 'fail',
      errors: { startDate: 'Overlaps.', type: 'Not enough left.', note: 'Too long.' },
      formError: null,
    });
    const typed = requestFormReducer(failed, { type: 'setNote', value: 'Shorter' });
    expect(typed.submitErrors).toEqual({ startDate: 'Overlaps.', type: 'Not enough left.' });
    // The type changes which dates are allowed, so it clears the start date's problem too.
    const retyped = requestFormReducer(typed, { type: 'setType', value: 'SICK' });
    expect(retyped.submitErrors).toEqual({});
  });

  it('clears the form-wide problem on any change, and resets to the start', () => {
    const failed = run({ type: 'fail', errors: {}, formError: 'Offline.' });
    expect(requestFormReducer(failed, { type: 'setNote', value: 'x' }).formError).toBeNull();
    const changed = run({ type: 'setType', value: 'SICK' }, { type: 'reset' });
    expect(changed).toEqual(initRequestForm());
  });
});

describe('isDirty', () => {
  it('is false as opened, and true once anything changes', () => {
    expect(isDirty(INITIAL_VALUES)).toBe(false);
    expect(isDirty({ ...INITIAL_VALUES, type: 'SICK' })).toBe(true);
    expect(isDirty({ ...INITIAL_VALUES, startDate: '2027-02-15' })).toBe(true);
    expect(isDirty({ ...INITIAL_VALUES, note: ' ' })).toBe(true);
  });
});

describe('toInput', () => {
  it('trims the note and leaves a blank one out', () => {
    const values = { ...INITIAL_VALUES, startDate: '2027-02-15', endDate: '2027-02-16' };
    expect(toInput({ ...values, note: '  Ski trip  ' })).toEqual({
      type: 'VACATION',
      startDate: '2027-02-15',
      endDate: '2027-02-16',
      startsMidday: false,
      endsMidday: false,
      note: 'Ski trip',
    });
    expect(toInput({ ...values, note: '   ' }).note).toBeNull();
  });
});

describe('date limits', () => {
  it('lets sick leave start 30 days back, other types today, all up to the end of next year', () => {
    expect(earliestStart('SICK', '2026-12-15')).toBe('2026-11-15');
    expect(earliestStart('VACATION', '2026-12-15')).toBe('2026-12-15');
    expect(earliestStart('PERSONAL', '2026-12-15')).toBe('2026-12-15');
    expect(latestDay('2026-12-15')).toBe('2027-12-31');
  });
});

describe('problems', () => {
  it('maps the preview’s problems to fields, the first for each, ignoring unknown ones', () => {
    expect(
      problemsByField([
        { field: 'startDate', message: 'Overlaps.' },
        { field: 'startDate', message: 'Second.' },
        { field: 'input.type', message: 'Not enough left.' },
        { field: 'somethingElse', message: 'Ignored.' },
      ]),
    ).toEqual({ startDate: 'Overlaps.', type: 'Not enough left.' });
  });

  it('reads a failed submit: field problems, a message without fields, or a general message', () => {
    const badInput = (fieldErrors: Record<string, string>) =>
      new CombinedGraphQLErrors({
        errors: [
          { message: 'Check the request.', extensions: { code: 'BAD_USER_INPUT', fieldErrors } },
        ],
      });
    expect(submitErrorsFrom(badInput({ 'input.startDate': 'Overlaps.' }))).toEqual({
      errors: { startDate: 'Overlaps.' },
      formError: null,
    });
    expect(submitErrorsFrom(badInput({}))).toEqual({
      errors: {},
      formError: 'Check the request.',
    });
    expect(submitErrorsFrom(new Error('offline'))).toEqual({
      errors: {},
      formError: SUBMIT_FAILED,
    });
  });

  it('finds the first field with a problem, in form order', () => {
    expect(firstErrorField({ note: 'x', endDate: 'y' })).toBe('endDate');
    expect(firstErrorField({})).toBeUndefined();
  });
});
