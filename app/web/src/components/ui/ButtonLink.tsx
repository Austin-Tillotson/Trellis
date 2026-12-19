import type { LucideIcon } from 'lucide-react';
import type { AnchorHTMLAttributes } from 'react';
import { Link } from 'react-router';
import { classNames } from '../../lib/classNames';
import styles from './Button.module.css';
import { Icon } from './Icon';

type ButtonLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'sm' | 'md';
  /** An icon before the label, from `lucide-react`. */
  icon?: LucideIcon;
} & (
    | {
        /** A page outside the app (`mailto:`, `tel:`, another site): a plain `<a>`. */
        href: string;
        to?: never;
        state?: never;
      }
    | {
        /** A page in the app, such as `/employees/:id`: a router `Link`, so the app doesn't reload. */
        to: string;
        href?: never;
        /** Router state for the page, e.g. what should take focus there. */
        state?: unknown;
      }
  );

/**
 * A link that looks like a {@link Button}, for actions that go somewhere, such as "Email" (a
 * `mailto:` link, with `href`) or "Full profile" (a page in the app, with `to`). Being a real
 * link, it can be middle-clicked, copied and opened in a new tab.
 */
export function ButtonLink({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  href,
  to,
  state,
  ...rest
}: ButtonLinkProps) {
  const classes = classNames(
    styles['button'],
    styles[`button--${variant}`],
    size === 'sm' && styles['button--sm'],
    className,
  );
  const content = (
    <>
      {icon && <Icon icon={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </>
  );
  if (to !== undefined) {
    return (
      <Link to={to} state={state} className={classes} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <a href={href} className={classes} {...rest}>
      {content}
    </a>
  );
}
