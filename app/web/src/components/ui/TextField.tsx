import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { classNames } from '../../lib/classNames';
import { SuggestionList } from './SuggestionList';
import styles from './TextField.module.css';
import { useListAutocomplete } from './useListAutocomplete';

type CommonProps = {
  /** The visible label, tied to the field with `<label for>`. */
  label: string;
  /** Help shown under the field, e.g. "Shown instead of your first name". */
  hint?: ReactNode;
  /** A problem with the value. Shown under the field, which is then marked invalid. */
  error?: string;
  /** The most characters allowed. Also shows a "12 / 40" counter (needs a controlled `value`). */
  maxLength?: number;
  className?: string;
};

type InputFieldProps = CommonProps & {
  multiline?: false;
  /**
   * Values to offer as the visitor types, as `SearchField` does: those containing the text so far
   * drop down under the field, in this order. Free text is still allowed.
   */
  suggestions?: readonly string[];
  /** Called with a suggestion the visitor picks, to put it in the field (needed with `suggestions`). */
  onPick?: (value: string) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, keyof CommonProps>;

type TextareaFieldProps = CommonProps & {
  /** A multi-line `<textarea>` instead of an `<input>`. */
  multiline: true;
  suggestions?: never;
  onPick?: never;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, keyof CommonProps>;

export type TextFieldProps = InputFieldProps | TextareaFieldProps;

/**
 * A labelled text input or textarea, with an optional hint, error and character counter.
 *
 * The hint, error and counter are linked with `aria-describedby`, so screen readers read them
 * with the field, and an error sets `aria-invalid`. Any other props go to the input itself.
 *
 * With `suggestions` the input is a combobox with list autocomplete, behaving and looking like
 * `SearchField`'s (the same {@link useListAutocomplete} hook): ↓ and ↑ highlight a match, Enter
 * or a click picks it, Escape closes the list.
 */
export function TextField(props: TextFieldProps) {
  const {
    label,
    hint,
    error,
    maxLength,
    className,
    id: givenId,
    suggestions,
    onPick,
    ...rest
  } = props;
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const text = String(rest.value ?? '');
  const length = text.length;
  const autocomplete = useListAutocomplete({
    value: text,
    onChange: (value) => onPick?.(value),
    suggestions: rest.multiline ? undefined : suggestions,
  });
  const {
    onType,
    onKeyDown: suggestKey,
    onBlur: suggestBlur,
    ...comboboxProps
  } = autocomplete.inputProps ?? {};

  const describedBy =
    [hint && hintId, error && errorId, maxLength !== undefined && counterId]
      .filter(Boolean)
      .join(' ') || undefined;
  const fieldProps = {
    id,
    maxLength,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
  };

  return (
    <div className={classNames(styles['text-field'], className)}>
      <label htmlFor={id} className={styles['text-field__label']}>
        {label}
      </label>
      {rest.multiline ? (
        <textarea
          {...withoutMultiline(rest)}
          {...fieldProps}
          className={classNames(
            styles['text-field__control'],
            styles['text-field__control--multiline'],
          )}
        />
      ) : (
        <div className={styles['text-field__box']}>
          <input
            type="text"
            {...withoutMultiline(rest)}
            {...fieldProps}
            {...comboboxProps}
            onChange={(event) => {
              rest.onChange?.(event);
              onType?.();
            }}
            onKeyDown={(event) => {
              rest.onKeyDown?.(event);
              suggestKey?.(event);
            }}
            onBlur={(event) => {
              rest.onBlur?.(event);
              suggestBlur?.();
            }}
            className={styles['text-field__control']}
          />
          <SuggestionList autocomplete={autocomplete} />
        </div>
      )}
      {(hint || error || maxLength !== undefined) && (
        <div className={styles['text-field__footer']}>
          <div>
            {hint && (
              <p id={hintId} className={styles['text-field__hint']}>
                {hint}
              </p>
            )}
            {error && (
              <p id={errorId} className={styles['text-field__error']}>
                {error}
              </p>
            )}
          </div>
          {maxLength !== undefined && (
            <span id={counterId} className={styles['text-field__counter']}>
              {length} / {maxLength}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Drops the `multiline` switch, which isn't an HTML attribute. */
function withoutMultiline<T extends { multiline?: boolean }>(props: T): Omit<T, 'multiline'> {
  const { multiline: _multiline, ...rest } = props;
  return rest;
}
