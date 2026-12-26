import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import styles from './EmptyState.module.css';

export type EmptyStateProps = {
  /** An icon from `lucide-react`. Defaults to an inbox. */
  icon?: LucideIcon;
  title: string;
  /**
   * Makes the title a heading of this level, when the state stands in for a whole page or
   * region (a guarded page's "Couldn't load your account" is its `h1`). A paragraph otherwise.
   */
  headingLevel?: 1 | 2 | 3;
  /** The title, for moving focus to it; it's then focusable from script only. */
  titleRef?: Ref<HTMLElement>;
  /** A sentence on why it's empty or what to do next. */
  children?: ReactNode;
  /** A button or link that fixes the emptiness, e.g. "Request time off". */
  action?: ReactNode;
};

/** What a list or page shows when there's nothing in it yet. */
export function EmptyState({
  icon = Inbox,
  title,
  headingLevel,
  titleRef,
  children,
  action,
}: EmptyStateProps) {
  const Title = headingLevel ? (`h${headingLevel}` as const) : 'p';
  return (
    <div className={styles['empty-state']}>
      <span className={styles['empty-state__icon']}>
        <Icon icon={icon} size={20} />
      </span>
      <Title
        ref={titleRef as Ref<HTMLHeadingElement & HTMLParagraphElement>}
        tabIndex={titleRef ? -1 : undefined}
        className={styles['empty-state__title']}
      >
        {title}
      </Title>
      {children && <p className={styles['empty-state__text']}>{children}</p>}
      {action && <div className={styles['empty-state__action']}>{action}</div>}
    </div>
  );
}
