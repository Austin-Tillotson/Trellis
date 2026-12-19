import type { ApolloCache } from '@apollo/client';
import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import { CircleExclamationPoint, Info } from 'lucide-react';
import { useId, useReducer, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Icon } from '../../components/ui/Icon';
import { TextField } from '../../components/ui/TextField';
import type { ProfileFieldsFragment } from '../../gql/graphql';
import {
  editProfileReducer,
  firstErrorField,
  initEditProfile,
  initialValues,
  isDirty,
  saveErrorsFrom,
  toInput,
  validate,
  type FieldErrors,
  type FieldName,
  type TextFieldName,
} from './editProfileForm';
import styles from './EditProfileDialog.module.css';
import {
  MAX_BIO_LENGTH,
  MAX_PHONE_LENGTH,
  MAX_PREFERRED_NAME_LENGTH,
  MAX_PRONOUNS_LENGTH,
} from './profileRules';
import { EmployeeFilterOptionsQuery, UpdateMyProfileMutation } from './queries';
import { SkillsInput } from './SkillsInput';

type EditProfileDialogProps = {
  open: boolean;
  /** The viewer's own profile, as shown. The form starts from it each time it opens. */
  profile: ProfileFieldsFragment;
  /** Closes the dialog: after a save, or when the visitor gives up. */
  onClose: () => void;
  /** Called after a save, e.g. to announce "Profile saved". */
  onSaved: () => void;
};

/**
 * "Edit profile": the viewer's own preferred name, pronouns, phone, bio and skills.
 *
 * The form's state is one reducer (`editProfileForm.ts`), reset from the profile each time the
 * dialog opens. Problems show under their fields, from the same checks the API makes before
 * saving and from the API's `fieldErrors` after; anything else shows as a banner. Save stays
 * disabled until something changes, and closing with unsaved changes asks first. On success the
 * mutation's result updates the cache, so everywhere showing the viewer updates at once.
 */
export function EditProfileDialog({ open, profile, onClose, onSaved }: EditProfileDialogProps) {
  const formId = useId();
  const [state, dispatch] = useReducer(editProfileReducer, initialValues(profile), initEditProfile);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) dispatch({ type: 'reset', values: initialValues(profile) });
  }

  const [save, { loading: saving }] = useMutation(UpdateMyProfileMutation);
  const { data: options } = useQuery(EmployeeFilterOptionsQuery, open ? {} : skipToken);
  const suggestions = options?.employeeFilterOptions.skills.map(({ skill }) => skill.name) ?? [];
  const dirty = isDirty(state);
  const fieldId = (field: FieldName) => `${formId}-${field}`;

  const leave = () => {
    if (!dirty || window.confirm('Discard changes?')) onClose();
  };

  /** Shows the problems and moves focus to the first, so it's read out and can be fixed. */
  const fail = (errors: FieldErrors, formError: string | null = null) => {
    dispatch({ type: 'fail', errors, formError });
    const field = firstErrorField(errors);
    if (field) document.getElementById(fieldId(field))?.focus();
  };

  const submit = async () => {
    // Save stays focusable while loading, so this doesn't rely on it being disabled.
    if (saving) return;
    const errors = validate(state.values);
    if (firstErrorField(errors)) {
      fail(errors);
      return;
    }
    const input = toInput(state);
    try {
      await save({
        variables: { input },
        // The result updates `Employee:<id>` everywhere it's shown. Skills and the preferred
        // name also decide the filter options and who matches a search or skill filter, so those
        // results are refreshed too; pronouns, phone and bio need nothing more.
        refetchQueries: input.skills !== undefined ? [EmployeeFilterOptionsQuery] : [],
        update:
          input.skills !== undefined || input.preferredName !== undefined
            ? forgetDirectoryLists
            : undefined,
      });
      onClose();
      onSaved();
    } catch (error) {
      const failure = saveErrorsFrom(error);
      fail(failure.errors, failure.formError);
    }
  };

  /** The props every text field shares: its ID, value, problem and change handler. */
  const textField = (field: TextFieldName) => ({
    id: fieldId(field),
    value: state.values[field],
    error: state.errors[field],
    onChange: (event: { target: { value: string } }) =>
      dispatch({ type: 'edit', field, value: event.target.value }),
  });

  return (
    <Dialog
      open={open}
      onClose={leave}
      title="Edit profile"
      footer={
        <>
          <Button onClick={leave}>Cancel</Button>
          <Button type="submit" form={formId} variant="primary" disabled={!dirty} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <p className={styles['edit-profile__managed']}>
        <Icon icon={Info} size={14} />
        Name, job title, department and manager are managed by HR.
      </p>
      {state.formError && (
        <p role="alert" className={styles['edit-profile__banner']}>
          <Icon icon={CircleExclamationPoint} size={16} />
          {state.formError}
        </p>
      )}
      <form
        id={formId}
        className={styles['edit-profile__form']}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Preferred name"
          hint="Shown instead of your first name"
          maxLength={MAX_PREFERRED_NAME_LENGTH}
          autoComplete="nickname"
          {...textField('preferredName')}
        />
        <TextField label="Pronouns" maxLength={MAX_PRONOUNS_LENGTH} {...textField('pronouns')} />
        <TextField
          label="Phone"
          type="tel"
          maxLength={MAX_PHONE_LENGTH}
          autoComplete="tel"
          {...textField('phone')}
        />
        <TextField
          label="Bio"
          multiline
          rows={4}
          maxLength={MAX_BIO_LENGTH}
          {...textField('bio')}
        />
        <SkillsInput
          id={fieldId('skills')}
          label="Skills"
          value={state.values.skills}
          onChange={(skills) => dispatch({ type: 'setSkills', skills })}
          suggestions={suggestions}
          error={state.errors.skills}
        />
      </form>
      <p className={styles['edit-profile__note']}>
        Demo accounts are shared, and changes reset nightly.
      </p>
    </Dialog>
  );
}

/**
 * Drops every cached directory list (`employees`, all filters and pages), as the viewer may now
 * match different ones. The list on screen loads again straight away; others load when next shown.
 */
function forgetDirectoryLists(cache: ApolloCache) {
  cache.evict({ id: 'ROOT_QUERY', fieldName: 'employees' });
  cache.gc();
}
