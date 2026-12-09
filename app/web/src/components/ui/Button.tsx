import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Button.module.css';
import { Icon } from './Icon';
import { Spinner } from './Spinner';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** `primary` for the main action on a page, `secondary` (default) for the rest. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  /** An icon before the label, from `lucide-react`. */
  icon?: LucideIcon;
  /** Shows a spinner in place of the icon, and blocks clicks until it's done. */
  loading?: boolean;
};

/** A button. Defaults to `type="button"`, so it never submits a form by accident. */
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  type = 'button',
  className,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={classNames(
        styles['button'],
        styles[`button--${variant}`],
        size === 'sm' && styles['button--sm'],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : icon && <Icon icon={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}
