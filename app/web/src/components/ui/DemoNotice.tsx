import { Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import { Icon } from './Icon';
import styles from './DemoNotice.module.css';

export type DemoNoticeProps = {
  /** The notice: one short sentence. */
  children: ReactNode;
  /** Only `info` for now. */
  tone?: 'info';
  /** For pointing `aria-describedby` at the notice, e.g. from a dialog. */
  id?: string;
  className?: string;
};

/**
 * A quiet inline note that the site is a shared demo: what you change is seen by other visitors
 * and reset every night. Plain text in reading order, with a decorative Info icon; it isn't a
 * live region or landmark, because it never changes.
 */
export function DemoNotice({ children, tone = 'info', id, className }: DemoNoticeProps) {
  return (
    <p
      id={id}
      className={classNames(styles['demo-notice'], styles[`demo-notice--${tone}`], className)}
    >
      <span className={styles['demo-notice__icon']}>
        <Icon icon={Info} size={14} />
      </span>
      <span>{children}</span>
    </p>
  );
}
