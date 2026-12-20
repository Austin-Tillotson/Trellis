import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './DateField.module.css';

type DateFieldProps = {
  /** The visible label, tied to the field with `<label for>`. */
  label: string;
  /** The chosen day as an ISO date (`2027-02-15`), or `''` for none. */
  value: string;
  /** Called with the new ISO date, or `''` when the field is cleared. */
  onChange: (value: string) => void;
  /** The earliest and latest days the picker offers (ISO). */
  min?: string;
  max?: string;
  /** Help shown under the field. */
  hint?: ReactNode;
  /** A problem with the value. Shown under the field, which is then marked invalid. */
  error?: string;
  required?: boolean;
  disabled?: boolean;
  /** The input's ID, e.g. to move focus to it; one is made up otherwise. */
  id?: string;
  className?: string;
};

/**
 * A labelled day picker: the browser's own `<input type="date">`, so the calendar, keyboard
 * entry and phone pickers all come for free, styled like `TextField`. The hint and error are
 * linked with `aria-describedby`, and an error sets `aria-invalid`.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
  max,
  hint,
  error,
  required,
  disabled,
  id: givenId,
  className,
}: DateFieldProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={classNames(styles['date-field'], className)}>
      <label htmlFor={id} className={styles['date-field__label']}>
        {label}
      </label>
      <input
        id={id}
        type="date"
        className={styles['date-field__control']}
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && (
        <p id={hintId} className={styles['date-field__hint']}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles['date-field__error']}>
          {error}
        </p>
      )}
    </div>
  );
}
