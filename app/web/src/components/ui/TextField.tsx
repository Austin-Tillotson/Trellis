import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { classNames } from '../../lib/classNames';
import styles from './TextField.module.css';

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
} & Omit<InputHTMLAttributes<HTMLInputElement>, keyof CommonProps>;

type TextareaFieldProps = CommonProps & {
  /** A multi-line `<textarea>` instead of an `<input>`. */
  multiline: true;
} & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, keyof CommonProps>;

export type TextFieldProps = InputFieldProps | TextareaFieldProps;

/**
 * A labelled text input or textarea, with an optional hint, error and character counter.
 *
 * The hint, error and counter are linked with `aria-describedby`, so screen readers read them
 * with the field, and an error sets `aria-invalid`. Any other props go to the input itself.
 */
export function TextField(props: TextFieldProps) {
  const { label, hint, error, maxLength, className, id: givenId, ...rest } = props;
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const length = String(rest.value ?? '').length;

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
        <input
          type="text"
          {...withoutMultiline(rest)}
          {...fieldProps}
          className={styles['text-field__control']}
        />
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
