import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './Select.module.css';

export type SelectOption = {
  value: string;
  label: string;
};

type SelectProps = {
  /** Names the select. Shown above it unless `hideLabel` is set. */
  label: string;
  /** Keeps the label for screen readers only, for compact filter bars. */
  hideLabel?: boolean;
  options: readonly SelectOption[];
  /** The chosen option's value, or `''` for the placeholder. */
  value: string;
  onChange: (value: string) => void;
  /** A first option with the value `''`, e.g. "All departments". */
  placeholder?: string;
  /** The select's ID, e.g. to move focus to it; one is made up otherwise. */
  id?: string;
  /** Help shown under the select. */
  hint?: ReactNode;
  /** A problem with the choice. Shown under the select, which is then marked invalid. */
  error?: string;
  disabled?: boolean;
  /** `md` (the default) for filter bars; `lg` beside text fields in a form, to match their height. */
  size?: 'md' | 'lg';
  className?: string;
};

/**
 * A native `<select>` styled to match the inputs, with a chevron. Being native, it works with the
 * keyboard, screen readers and phone pickers without any extra code.
 */
export function Select({
  label,
  hideLabel = false,
  options,
  value,
  onChange,
  placeholder,
  id: givenId,
  hint,
  error,
  disabled,
  size = 'md',
  className,
}: SelectProps) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={classNames(styles['select'], className)}>
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : styles['select__label']}>
        {label}
      </label>
      <div className={styles['select__box']}>
        <select
          id={id}
          className={classNames(
            styles['select__control'],
            size === 'lg' && styles['select__control--lg'],
            value === '' && styles['select__control--placeholder'],
          )}
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon icon={ChevronDown} size={14} className={styles['select__chevron']} />
      </div>
      {hint && (
        <p id={hintId} className={styles['select__hint']}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles['select__error']}>
          {error}
        </p>
      )}
    </div>
  );
}
