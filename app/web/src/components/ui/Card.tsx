import { useId, type ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Card.module.css';

type CardProps = {
  /** Shown in the card's header, as an `<h2>`. */
  title?: ReactNode;
  /** Shown at the right of the header, e.g. a "View all" link. */
  actions?: ReactNode;
  /** Leave out the body padding, for content with its own, such as a list of rows. */
  flush?: boolean;
  children: ReactNode;
  className?: string;
};

/**
 * A bordered panel, with an optional header. A `<section>` named by its title (via
 * `aria-labelledby`), so screen readers list it as a region; without a title it has no name.
 */
export function Card({ title, actions, flush = false, children, className }: CardProps) {
  const titleId = useId();
  return (
    <section
      className={classNames(styles['card'], className)}
      aria-labelledby={title ? titleId : undefined}
    >
      {(title || actions) && (
        // A <div>: a <header> adds nothing here, and some tools count it as a page banner.
        <div className={styles['card__header']}>
          {title && (
            <h2 id={titleId} className={styles['card__title']}>
              {title}
            </h2>
          )}
          {actions && <div className={styles['card__actions']}>{actions}</div>}
        </div>
      )}
      <div className={classNames(styles['card__body'], flush && styles['card__body--flush'])}>
        {children}
      </div>
    </section>
  );
}
