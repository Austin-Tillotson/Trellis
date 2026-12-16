import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './Checkbox.module.css';

type CheckboxProps = {
  /** Shown beside the box; clicking it toggles the box. */
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Help shown under the label, linked with `aria-describedby`. */
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
};

/**
 * A labelled checkbox: the browser's own checkbox (so Space, forms and screen readers all work),
 * visually hidden behind a drawn box that matches the theme.
 */
export function Checkbox({ label, checked, onChange, hint, disabled, className }: CheckboxProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div
      className={classNames(
        styles['checkbox'],
        disabled && styles['checkbox--disabled'],
        className,
      )}
    >
      <label htmlFor={id} className={styles['checkbox__row']}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={hint ? hintId : undefined}
          onChange={(event) => onChange(event.target.checked)}
          className={classNames('visually-hidden', styles['checkbox__input'])}
        />
        <span
          className={classNames(
            styles['checkbox__box'],
            checked && styles['checkbox__box--checked'],
          )}
          aria-hidden="true"
        >
          {checked && <Icon icon={Check} size={12} strokeWidth={2.5} />}
        </span>
        <span className={styles['checkbox__label']}>{label}</span>
      </label>
      {hint && (
        <p id={hintId} className={styles['checkbox__hint']}>
          {hint}
        </p>
      )}
    </div>
  );
}
