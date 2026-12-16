import { useId } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './SegmentedControl.module.css';

export type SegmentedOption<V extends string> = { value: V; label: string };

type SegmentedControlProps<V extends string> = {
  /** Names the group for screen readers; not shown. */
  label: string;
  options: readonly SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  className?: string;
};

/**
 * A small switch between a few views (Upcoming / Past / All). It's a radio group underneath, so
 * Tab enters it at the chosen option and the arrow keys move between options, as in any radio
 * group; only the look is a segmented switch.
 */
export function SegmentedControl<V extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<V>) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={classNames(styles['segmented'], className)}
    >
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={classNames(
              styles['segmented__option'],
              checked && styles['segmented__option--checked'],
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
              className={classNames('visually-hidden', styles['segmented__input'])}
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
