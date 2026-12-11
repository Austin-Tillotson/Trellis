// The edit-profile form's state: its values, what they started as, and the problems to show.
// One reducer, so every change goes through the same place; the helpers below read it.
import { CombinedGraphQLErrors } from '@apollo/client';
import type { ProfileFieldsFragment, UpdateMyProfileInput } from '../../gql/graphql';
import {
  lengthProblem,
  MAX_BIO_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
  phoneProblem,
} from './profileRules';

/** The text fields, as typed. Blank means "not set". */
export type TextFieldName = 'preferredName' | 'pronouns' | 'phone' | 'bio';
export type FieldName = TextFieldName | 'skills';

export type ProfileValues = Record<TextFieldName, string> & { skills: string[] };
export type FieldErrors = Partial<Record<FieldName, string>>;

export type EditProfileState = {
  /** The values when the form opened, to tell what changed. */
  initial: ProfileValues;
  values: ProfileValues;
  /** One problem per field, shown under it. */
  errors: FieldErrors;
  /** A problem that isn't about one field (e.g. the network), shown as a banner. */
  formError: string | null;
};

export type EditProfileAction =
  | { type: 'reset'; values: ProfileValues }
  | { type: 'edit'; field: TextFieldName; value: string }
  | { type: 'setSkills'; skills: string[] }
  | { type: 'fail'; errors: FieldErrors; formError?: string | null };

const TEXT_FIELDS: readonly TextFieldName[] = ['preferredName', 'pronouns', 'phone', 'bio'];
const FIELD_NAMES: readonly FieldName[] = [...TEXT_FIELDS, 'skills'];

/** The values a profile starts the form with. */
export function initialValues(
  profile: Pick<ProfileFieldsFragment, TextFieldName | 'skills'>,
): ProfileValues {
  return {
    preferredName: profile.preferredName ?? '',
    pronouns: profile.pronouns ?? '',
    phone: profile.phone ?? '',
    bio: profile.bio ?? '',
    skills: profile.skills.map((skill) => skill.name),
  };
}

/** The starting state for a profile: its values, no problems. */
export function initEditProfile(values: ProfileValues): EditProfileState {
  return { initial: values, values, errors: {}, formError: null };
}

export function editProfileReducer(
  state: EditProfileState,
  action: EditProfileAction,
): EditProfileState {
  switch (action.type) {
    case 'reset':
      return initEditProfile(action.values);
    case 'edit':
      return {
        ...state,
        values: { ...state.values, [action.field]: action.value },
        errors: withoutKey(state.errors, action.field),
      };
    case 'setSkills':
      return {
        ...state,
        values: { ...state.values, skills: action.skills },
        errors: withoutKey(state.errors, 'skills'),
      };
    case 'fail':
      return { ...state, errors: action.errors, formError: action.formError ?? null };
  }
}

/** Whether a text field changed, ignoring spaces at the ends (the API trims them). */
function textChanged(state: EditProfileState, field: TextFieldName): boolean {
  return state.values[field].trim() !== state.initial[field].trim();
}

function skillsChanged(state: EditProfileState): boolean {
  const { skills } = state.values;
  const before = state.initial.skills;
  return skills.length !== before.length || skills.some((skill, i) => skill !== before[i]);
}

/** Whether anything would be saved. Save stays disabled, and closing doesn't ask, until it is. */
export function isDirty(state: EditProfileState): boolean {
  return TEXT_FIELDS.some((field) => textChanged(state, field)) || skillsChanged(state);
}

/** The same checks the API makes, so problems show before a round trip. */
export function validate(values: ProfileValues): FieldErrors {
  const errors: FieldErrors = {};
  const preferredName = lengthProblem(
    'Preferred name',
    values.preferredName,
    MAX_PREFERRED_NAME_LENGTH,
  );
  const pronouns = lengthProblem('Pronouns', values.pronouns, MAX_PRONOUNS_LENGTH);
  const phone = values.phone.trim() ? phoneProblem(values.phone.trim()) : null;
  const bio = lengthProblem('Bio', values.bio, MAX_BIO_LENGTH);
  if (preferredName) errors.preferredName = preferredName;
  if (pronouns) errors.pronouns = pronouns;
  if (phone) errors.phone = phone;
  if (bio) errors.bio = bio;
  return errors;
}

/**
 * The mutation's input: only the fields that changed, so a save can't undo someone else's edit
 * to another field. Text is trimmed; blank becomes `null` (clears it).
 */
export function toInput(state: EditProfileState): UpdateMyProfileInput {
  const input: UpdateMyProfileInput = {};
  for (const field of TEXT_FIELDS) {
    if (textChanged(state, field)) input[field] = state.values[field].trim() || null;
  }
  if (skillsChanged(state)) input.skills = state.values.skills;
  return input;
}

const SAVE_FAILED = "Couldn't save your profile. Check your connection and try again.";

/**
 * What a failed save should show. The API's `BAD_USER_INPUT` errors carry `fieldErrors`
 * (`{ phone: "..." }`, nested paths joined with dots, e.g. `skills.3`), which go under their
 * fields; anything else becomes the banner.
 */
export function saveErrorsFrom(error: unknown): { errors: FieldErrors; formError: string | null } {
  if (CombinedGraphQLErrors.is(error)) {
    for (const graphQLError of error.errors) {
      const { code, fieldErrors } = graphQLError.extensions ?? {};
      if (code !== 'BAD_USER_INPUT') continue;
      const errors = fieldErrorsFrom(fieldErrors);
      if (Object.keys(errors).length > 0) return { errors, formError: null };
      return { errors: {}, formError: graphQLError.message };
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

/** The first field with a problem, in form order, to move focus to. */
export function firstErrorField(errors: FieldErrors): FieldName | undefined {
  return FIELD_NAMES.find((field) => errors[field]);
}

function withoutKey<T extends object>(object: T, key: keyof T): T {
  if (!(key in object)) return object;
  const copy = { ...object };
  delete copy[key];
  return copy;
}
