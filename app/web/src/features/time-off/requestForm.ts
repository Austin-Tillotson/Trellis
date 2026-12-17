// The request dialog's form: its values, the problems found when submitting, and the rules for
// how fields change together. Kept apart from the component so it's easy to test.
import { CombinedGraphQLErrors } from '@apollo/client';
import type { LeaveRequestInput } from '../../gql/graphql';
import type { LeaveTypeName } from '../../components/time-off/leaveTypes';
import { addDays } from '../../lib/dates';

/** The API's limit on a note. */
export const MAX_NOTE_LENGTH = 500;

/** How far back sick leave may start, as the API allows. */
export const SICK_BACKDATE_DAYS = 30;

/** The form fields a problem can belong to, named as the API names them. */
export type FieldName = 'type' | 'startDate' | 'endDate' | 'startsMidday' | 'endsMidday' | 'note';
export const FIELD_NAMES: readonly FieldName[] = [
  'type',
  'startDate',
  'endDate',
  'startsMidday',
  'endsMidday',
  'note',
];

export type FieldErrors = Partial<Record<FieldName, string>>;

export type RequestValues = {
  type: LeaveTypeName;
  /** ISO dates, or '' until picked. */
  startDate: string;
  endDate: string;
  /** The first day is the afternoon only. */
  startsMidday: boolean;
  /** The last day is the morning only. */
  endsMidday: boolean;
  note: string;
};

export type RequestFormState = {
  values: RequestValues;
  /** Problems from the last submit (the API's), each cleared when its field changes. */
  submitErrors: FieldErrors;
  /** A problem that belongs to no field, from the last submit. */
  formError: string | null;
};

/** For a single day: the whole day, the morning only, or the afternoon only. */
export type DayPart = 'FULL' | 'MORNING' | 'AFTERNOON';

export type RequestFormAction =
  | { type: 'reset' }
  | { type: 'setType'; value: LeaveTypeName }
  | { type: 'setStartDate'; value: string }
  | { type: 'setEndDate'; value: string }
  | { type: 'setStartsMidday'; value: boolean }
  | { type: 'setEndsMidday'; value: boolean }
  | { type: 'setDayPart'; value: DayPart }
  | { type: 'setNote'; value: string }
  | { type: 'fail'; errors: FieldErrors; formError: string | null };

/** What the dialog starts with: Vacation, no dates, whole days, no note. */
export const INITIAL_VALUES: RequestValues = {
  type: 'VACATION',
  startDate: '',
  endDate: '',
  startsMidday: false,
  endsMidday: false,
  note: '',
};

export function initRequestForm(values: RequestValues = INITIAL_VALUES): RequestFormState {
  return { values, submitErrors: {}, formError: null };
}

/** Whether the range is one day (both dates set and equal). */
export function isSingleDay(values: Pick<RequestValues, 'startDate' | 'endDate'>): boolean {
  return values.startDate !== '' && values.startDate === values.endDate;
}

/**
 * A single day can't start and end at midday. When the dates become one day with both set, the
 * day becomes whole again rather than keeping a choice the form can't show.
 */
function normalized(values: RequestValues): RequestValues {
  return isSingleDay(values) && values.startsMidday && values.endsMidday
    ? { ...values, startsMidday: false, endsMidday: false }
    : values;
}

/** The changed values, with the problems of the fields that changed dropped. */
function change(
  state: RequestFormState,
  values: RequestValues,
  fields: readonly FieldName[],
): RequestFormState {
  const submitErrors = { ...state.submitErrors };
  for (const field of fields) delete submitErrors[field];
  return { values: normalized(values), submitErrors, formError: null };
}

export function requestFormReducer(
  state: RequestFormState,
  action: RequestFormAction,
): RequestFormState {
  const { values } = state;
  switch (action.type) {
    case 'reset':
      return initRequestForm();
    case 'setType':
      // The type changes which dates are allowed (sick may start in the past) and the balance.
      return change(state, { ...values, type: action.value }, ['type', 'startDate']);
    case 'setStartDate': {
      const startDate = action.value;
      // Choosing From when To is empty or earlier makes it a one-day request.
      const endDate =
        startDate !== '' && (values.endDate === '' || values.endDate < startDate)
          ? startDate
          : values.endDate;
      return change(state, { ...values, startDate, endDate }, ['startDate', 'endDate']);
    }
    case 'setEndDate':
      return change(state, { ...values, endDate: action.value }, ['endDate', 'startDate']);
    case 'setStartsMidday':
      return change(state, { ...values, startsMidday: action.value }, ['startsMidday']);
    case 'setEndsMidday':
      return change(state, { ...values, endsMidday: action.value }, ['endsMidday']);
    case 'setDayPart':
      return change(
        state,
        {
          ...values,
          startsMidday: action.value === 'AFTERNOON',
          endsMidday: action.value === 'MORNING',
        },
        ['startsMidday', 'endsMidday'],
      );
    case 'setNote':
      return change(state, { ...values, note: action.value }, ['note']);
    case 'fail':
      return { ...state, submitErrors: action.errors, formError: action.formError };
  }
}

/** A single day's part, from its midday flags. */
export function dayPartOf(values: Pick<RequestValues, 'startsMidday' | 'endsMidday'>): DayPart {
  if (values.startsMidday) return 'AFTERNOON';
  if (values.endsMidday) return 'MORNING';
  return 'FULL';
}

/** Whether anything differs from how the dialog opened, so closing should ask first. */
export function isDirty(values: RequestValues): boolean {
  return (Object.keys(INITIAL_VALUES) as (keyof RequestValues)[]).some(
    (key) => values[key] !== INITIAL_VALUES[key],
  );
}

/** Whether both dates are picked, so the request can be previewed and submitted. */
export function hasDates(values: RequestValues): boolean {
  return values.startDate !== '' && values.endDate !== '';
}

/** The API's input: the note trimmed, and left out when blank. */
export function toInput(values: RequestValues): LeaveRequestInput {
  const note = values.note.trim();
  return {
    type: values.type,
    startDate: values.startDate,
    endDate: values.endDate,
    startsMidday: values.startsMidday,
    endsMidday: values.endsMidday,
    note: note === '' ? null : note,
  };
}

/** The earliest day the date pickers offer: 30 days ago for sick leave, else today. */
export function earliestStart(type: LeaveTypeName, today: string): string {
  return type === 'SICK' ? addDays(today, -SICK_BACKDATE_DAYS) : today;
}

/** Problems for dates not picked yet, which the API can't be asked about. */
export function missingDateProblems(values: RequestValues): FieldErrors {
  const errors: FieldErrors = {};
  if (values.startDate === '') errors.startDate = 'Pick a start date.';
  if (values.endDate === '') errors.endDate = 'Pick an end date.';
  return errors;
}

/** The year whose balances apply: From's year once it's set (a request counts there), else today's. */
export function balanceYear(values: Pick<RequestValues, 'startDate'>, today: string): number {
  return Number((values.startDate || today).slice(0, 4));
}

/** The latest day the date pickers offer: the end of next year, as the API allows. */
export function latestDay(today: string): string {
  return `${Number(today.slice(0, 4)) + 1}-12-31`;
}

/** A field's name from an error path (`input.startDate` gives `startDate`), if it's a form field. */
function fieldOf(path: string): FieldName | undefined {
  return FIELD_NAMES.find((field) => path.split('.').includes(field));
}

/** The preview's problems by field, the first message for each. */
export function problemsByField(
  problems: readonly { field: string; message: string }[],
): FieldErrors {
  const errors: FieldErrors = {};
  for (const { field, message } of problems) {
    const name = fieldOf(field);
    if (name) errors[name] ??= message;
  }
  return errors;
}

export const SUBMIT_FAILED = "Couldn't send the request. Check your connection and try again.";

/**
 * What a failed submit means for the form: the API's field problems (a race the preview couldn't
 * see, say), its message when it names no field, or a general message for anything else.
 */
export function submitErrorsFrom(error: unknown): {
  errors: FieldErrors;
  formError: string | null;
} {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const { code, fieldErrors } = graphQLError.extensions ?? {};
      if (code !== 'BAD_USER_INPUT') continue;
      const errors =
        typeof fieldErrors === 'object' && fieldErrors !== null
          ? problemsByField(
              Object.entries(fieldErrors).flatMap(([field, message]) =>
                typeof message === 'string' ? [{ field, message }] : [],
              ),
            )
          : {};
      if (Object.keys(errors).length > 0) return { errors, formError: null };
      return { errors: {}, formError: graphQLError.message };
    }
  }
  return { errors: {}, formError: SUBMIT_FAILED };
}

/** The first field with a problem, in form order, to move focus to. */
export function firstErrorField(errors: FieldErrors): FieldName | undefined {
  return FIELD_NAMES.find((field) => errors[field]);
}
