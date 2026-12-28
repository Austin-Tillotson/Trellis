import type { ReactNode, Ref } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './PageHeader.module.css';

type PageHeaderProps = {
  /** The page's name, rendered as its one `<h1>`. */
  title: string;
  /** A line under the title, e.g. "50 people across 7 departments". */
  description?: ReactNode;
  /** Buttons or links at the right, e.g. "Request time off". */
  actions?: ReactNode;
  /**
   * For a page that moves focus to its title when it opens (call `focus()` on it). The title
   * then takes focus from script only (`tabIndex={-1}`), never from Tab.
   */
  titleRef?: Ref<HTMLHeadingElement>;
  className?: string;
};

/** The top of a page: its `<h1>`, an optional description and page-level actions. */
export function PageHeader({ title, description, actions, titleRef, className }: PageHeaderProps) {
  return (
    <header className={classNames(styles['page-header'], className)}>
      <div className={styles['page-header__text']}>
        <h1
          ref={titleRef}
          tabIndex={titleRef ? -1 : undefined}
          className={styles['page-header__title']}
        >
          {title}
        </h1>
        {description && <p className={styles['page-header__description']}>{description}</p>}
      </div>
      {actions && <div className={styles['page-header__actions']}>{actions}</div>}
    </header>
  );
}
