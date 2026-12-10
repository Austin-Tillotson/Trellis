import type { ReactNode } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Pill.module.css';

export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

type PillProps = {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
};

/** A small rounded label for a status or role, e.g. "Manager" or "Pending". */
export function Pill({ tone = 'neutral', children, className }: PillProps) {
  return (
    <span className={classNames(styles['pill'], styles[`pill--${tone}`], className)}>
      {children}
    </span>
  );
}
