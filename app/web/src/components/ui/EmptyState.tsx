import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './EmptyState.module.css';

type EmptyStateProps = {
  /** An icon from `lucide-react`. Defaults to an inbox. */
  icon?: LucideIcon;
  title: string;
  /** A sentence on why it's empty or what to do next. */
  children?: ReactNode;
  /** A button or link that fixes the emptiness, e.g. "Request time off". */
  action?: ReactNode;
};

/** What a list or page shows when there's nothing in it yet. */
export function EmptyState({ icon = Inbox, title, children, action }: EmptyStateProps) {
  return (
    <div className={styles['empty-state']}>
      <span className={styles['empty-state__icon']}>
        <Icon icon={icon} size={20} />
      </span>
      <p className={styles['empty-state__title']}>{title}</p>
      {children && <p className={styles['empty-state__text']}>{children}</p>}
      {action && <div className={styles['empty-state__action']}>{action}</div>}
    </div>
  );
}
