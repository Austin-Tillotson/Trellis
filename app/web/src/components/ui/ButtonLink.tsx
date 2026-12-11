import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Button.module.css';
import { Icon } from './Icon';

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  /** Where it goes. A plain `<a>`, for `mailto:`, `tel:` and other pages outside the app. */
  href: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  /** An icon before the label, from `lucide-react`. */
  icon?: LucideIcon;
};

/**
 * A link that looks like a {@link Button}, for actions that go somewhere, such as "Email" (a
 * `mailto:` link). Being a real link, it can be middle-clicked, copied and opened in a new tab.
 */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <a
      className={classNames(
        styles['button'],
        styles[`button--${variant}`],
        size === 'sm' && styles['button--sm'],
        className,
      )}
      {...rest}
    >
      {icon && <Icon icon={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </a>
  );
}
