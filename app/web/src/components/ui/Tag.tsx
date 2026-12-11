import { X } from 'lucide-react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './Tag.module.css';

type TagProps = {
  /** The tag's text, e.g. a skill name. Also names the remove button ("Remove GraphQL"). */
  children: string;
  /** Adds a remove button that calls this. */
  onRemove?: () => void;
  /** `neutral` (default) for skills; `accent` for active filters. */
  tone?: 'neutral' | 'accent';
  className?: string;
};

/** A small chip for a skill or an active filter, optionally removable. */
export function Tag({ children, onRemove, tone = 'neutral', className }: TagProps) {
  return (
    <span
      className={classNames(
        styles['tag'],
        styles[`tag--${tone}`],
        onRemove && styles['tag--removable'],
        className,
      )}
    >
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
