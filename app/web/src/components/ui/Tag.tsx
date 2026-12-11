import { X } from 'lucide-react';
import { Link } from 'react-router';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './Tag.module.css';

type CommonProps = {
  /** The tag's text, e.g. a skill name. Also names the remove button ("Remove GraphQL"). */
  children: string;
  /** `neutral` (default) for skills; `accent` for active filters. */
  tone?: 'neutral' | 'accent';
  className?: string;
};

type StaticOrRemovableProps = CommonProps & {
  /** Adds a remove button that calls this. */
  onRemove?: () => void;
  to?: never;
  linkLabel?: never;
};

type LinkProps = CommonProps & {
  /** Makes the whole tag a link to this app path, e.g. the directory filtered by a skill. */
  to: string;
  /** The link's accessible name, if the text alone doesn't say where it goes. Must contain the text. */
  linkLabel?: string;
  onRemove?: never;
};

export type TagProps = StaticOrRemovableProps | LinkProps;

/** A small chip for a skill or an active filter: static, removable, or a link. */
export function Tag({ children, onRemove, to, linkLabel, tone = 'neutral', className }: TagProps) {
  const toneClass = classNames(styles['tag'], styles[`tag--${tone}`]);

  if (to !== undefined) {
    return (
      <Link
        to={to}
        aria-label={linkLabel}
        className={classNames(toneClass, styles['tag--link'], className)}
      >
        {children}
      </Link>
    );
  }

  return (
    <span className={classNames(toneClass, onRemove && styles['tag--removable'], className)}>
      {children}
      {onRemove && (
        <button
          type="button"
          className={styles['tag__remove']}
          aria-label={`Remove ${children}`}
          onClick={onRemove}
        >
          <Icon icon={X} size={12} />
        </button>
      )}
    </span>
  );
}
