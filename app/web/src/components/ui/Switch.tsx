import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Switch.module.css';

type SwitchProps = {
  /** What it turns on, e.g. "Pin to top". Clicking it toggles the switch. */
  label: ReactNode;
  /** A line under the label, e.g. "Stays first until unpinned", linked with `aria-describedby`. */
  description?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * An on/off setting drawn as a toggle, with its label and description on the left. Underneath
 * it's the browser's own checkbox with `role="switch"`, so Space toggles it, it works in forms,
 * and screen readers announce it as a switch that is on or off.
 */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
  className,
}: SwitchProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  return (
    <label
      htmlFor={id}
      className={classNames(styles['switch'], disabled && styles['switch--disabled'], className)}
    >
      <span className={styles['switch__text']}>
        <span id={labelId} className={styles['switch__label']}>
          {label}
        </span>
        {description && (
          <span id={descriptionId} className={styles['switch__description']}>
            {description}
          </span>
        )}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        // Named by the label alone: the row's <label> also holds the description.
        aria-labelledby={labelId}
        aria-describedby={description ? descriptionId : undefined}
        onChange={(event) => onChange(event.target.checked)}
        className={classNames('visually-hidden', styles['switch__input'])}
      />
      <span
        className={classNames(styles['switch__track'], checked && styles['switch__track--on'])}
        aria-hidden="true"
      >
        <span className={styles['switch__thumb']} />
      </span>
    </label>
  );
}
