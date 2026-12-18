// The compose and edit dialog's form: its state, one reducer, and the checks that mirror the
// API's (app/api/src/announcements/input.ts). A copy, not an import: the web and the API build
// separately. Keep the limits and messages in step with the API.
import { CombinedGraphQLErrors } from '@apollo/client';
import type { AnnouncementInput } from '../../gql/graphql';

/** The longest title, in characters as the API counts them ("😀" is one), after trimming. */
export const MAX_TITLE_LENGTH = 120;
/** The longest body, counted the same way. */
export const MAX_BODY_LENGTH = 10_000;

export const TITLE_REQUIRED = 'Add a title.';
export const TITLE_TOO_LONG = 'Keep the title to 120 characters or fewer.';
export const BODY_REQUIRED = 'Write something.';
export const BODY_TOO_LONG = 'Keep the post to 10,000 characters or fewer.';
export const DRAFT_CANT_BE_PINNED = "Drafts can't be pinned. Publish it to pin it.";
const SAVE_FAILED = "Couldn't save the post. Check your connection and try again.";

export type FieldName = 'title' | 'body' | 'pinned';
/** In the order the fields appear, so the first problem is the first one on screen. */
export const FIELD_NAMES: readonly FieldName[] = ['title', 'body', 'pinned'];
export type FieldErrors = Partial<Record<FieldName, string>>;

export type ComposeValues = { title: string; body: string; pinned: boolean };

export type ComposeFormState = {
  values: ComposeValues;
  /** What the form started from, to tell whether anything changed. */
  initial: ComposeValues;
  errors: FieldErrors;
  /** A problem that isn't about one field (the pin limit, a lost connection), as a banner. */
  formError: string | null;
};

export type ComposeFormAction =
  | { type: 'reset'; values: ComposeValues }
  | { type: 'setTitle'; value: string }
  | { type: 'setBody'; value: string }
  | { type: 'setPinned'; value: boolean }
  | { type: 'fail'; errors: FieldErrors; formError: string | null };

export const EMPTY_VALUES: ComposeValues = { title: '', body: '', pinned: false };

export function initComposeForm(values: ComposeValues = EMPTY_VALUES): ComposeFormState {
  return { values, initial: values, errors: {}, formError: null };
}

/**
 * The form's changes. Editing a field clears its own problem (it's being fixed) and the banner;
 * other fields' problems stay until the next submit.
 */
export function composeFormReducer(
  state: ComposeFormState,
  action: ComposeFormAction,
): ComposeFormState {
  switch (action.type) {
    case 'reset':
      return initComposeForm(action.values);
    case 'setTitle':
      return edit(state, 'title', { title: action.value });
    case 'setBody':
      return edit(state, 'body', { body: action.value });
    case 'setPinned':
      return edit(state, 'pinned', { pinned: action.value });
    case 'fail':
      return { ...state, errors: action.errors, formError: action.formError };
  }
}

function edit(
  state: ComposeFormState,
  field: FieldName,
  change: Partial<ComposeValues>,
): ComposeFormState {
  const errors = { ...state.errors };
  delete errors[field];
  return { ...state, values: { ...state.values, ...change }, errors, formError: null };
}

/** Whether anything differs from where the form started, so closing should ask first. */
export function isDirty({ values, initial }: ComposeFormState): boolean {
  return (
    values.title !== initial.title ||
    values.body !== initial.body ||
    values.pinned !== initial.pinned
  );
}

/** Characters as the API counts them: "😀" is one, not two. */
export function characterCount(text: string): number {
  return Array.from(text).length;
}

/** The API's checks on the title and body, after trimming: each field's first problem. */
export function validate(values: ComposeValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  const body = values.body.trim();
  if (title === '') errors.title = TITLE_REQUIRED;
  else if (characterCount(title) > MAX_TITLE_LENGTH) errors.title = TITLE_TOO_LONG;
  if (body === '') errors.body = BODY_REQUIRED;
  else if (characterCount(body) > MAX_BODY_LENGTH) errors.body = BODY_TOO_LONG;
  return errors;
}

/** The first field with a problem, in screen order. */
export function firstErrorField(errors: FieldErrors): FieldName | undefined {
  return FIELD_NAMES.find((field) => errors[field] !== undefined);
}

/** The title and body as sent. The API trims them, so they go as typed. */
export function toInput(values: ComposeValues): AnnouncementInput {
  return { title: values.title, body: values.body };
}

/**
 * Where a failed save's problems go. `fieldErrors` (on `title`, `body` or `pinned`) go under
 * their fields. A refusal the form can't fix field by field (CONFLICT: the pin limit or already
 * published; FORBIDDEN; NOT_FOUND) is the API's message as a banner; anything else (no
 * connection) is a general banner.
 */
export function saveErrorsFrom(error: unknown): { errors: FieldErrors; formError: string | null } {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const { code, fieldErrors } = graphQLError.extensions ?? {};
      if (code === 'BAD_USER_INPUT') {
        const errors = fieldErrorsFrom(fieldErrors);
        if (firstErrorField(errors)) return { errors, formError: null };
        return { errors: {}, formError: graphQLError.message };
      }
      if (code === 'CONFLICT' || code === 'FORBIDDEN' || code === 'NOT_FOUND') {
        return { errors: {}, formError: graphQLError.message };
      }
    }
  }
  return { errors: {}, formError: SAVE_FAILED };
}

function fieldErrorsFrom(fieldErrors: unknown): FieldErrors {
  const errors: FieldErrors = {};
  if (typeof fieldErrors !== 'object' || fieldErrors === null) return errors;
  for (const [path, message] of Object.entries(fieldErrors)) {
    const field = FIELD_NAMES.find((name) => path.split('.').includes(name));
    if (field && typeof message === 'string') errors[field] ??= message;
  }
  return errors;
}
