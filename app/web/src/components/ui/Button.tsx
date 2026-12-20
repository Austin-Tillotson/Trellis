import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, MouseEvent } from 'react';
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
  /**
   * Shows a spinner in place of the icon, and blocks clicks (and so form submits) until it's
   * done. The button stays focusable meanwhile, so pressing it from the keyboard doesn't drop
   * focus to the page: it's marked `aria-disabled`, not `disabled`.
   */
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
  onClick,
  children,
  ...rest
}: ButtonProps) {
  /** While loading: no handler, and no default action either (a submit button's submit). */
  const blockClick = (event: MouseEvent<HTMLButtonElement>) => event.preventDefault();
  return (
    <button
      type={type}
      className={classNames(
        styles['button'],
        styles[`button--${variant}`],
        size === 'sm' && styles['button--sm'],
        className,
      )}
      {...rest}
      disabled={disabled}
      aria-disabled={(loading && !disabled) || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? blockClick : onClick}
    >
      {loading ? <Spinner /> : icon && <Icon icon={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}
