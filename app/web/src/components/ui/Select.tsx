import { ChevronDown } from 'lucide-react';
import { useId } from 'react';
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
  className,
}: SelectProps) {
  const id = useId();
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
            value === '' && styles['select__control--placeholder'],
          )}
          value={value}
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
    </div>
  );
}
