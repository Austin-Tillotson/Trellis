import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { classNames } from '../../lib/classNames';
import { Avatar } from '../ui/Avatar';
import styles from './PersonSummary.module.css';

/** The fields a summary needs. Any query result with these fields fits. */
export type PersonSummaryData = {
  displayName: string;
  initials: string;
  avatarColor: string;
  jobTitle?: string | null;
};

type PersonSummaryProps = {
  person: PersonSummaryData;
  /** Makes the name a link to this path, e.g. their profile. */
  to?: string;
  /** Marks the link as the current one (`aria-current`), e.g. the open profile's row. */
  current?: boolean;
  /** `sm` for lists and table rows (28px avatar), `md` (default, 32px) elsewhere. */
  size?: 'sm' | 'md';
  /** Shown on the name's line, after it, e.g. a "Demo account" tag. */
  nameAddon?: ReactNode;
  /** Shown under the job title, e.g. a status pill. */
  children?: ReactNode;
  className?: string;
};

/**
 * Someone at a glance: their avatar, name and job title. With `to`, the name is a real link (so
 * middle-click, keyboard and screen readers all work); the avatar stays decorative.
 */
export function PersonSummary({
  person,
  to,
  current = false,
  size = 'md',
  nameAddon,
  children,
  className,
}: PersonSummaryProps) {
  const nameElement = to ? (
    <Link
      to={to}
      aria-current={current ? 'true' : undefined}
      className={classNames(styles['person-summary__name'], styles['person-summary__name--link'])}
    >
      {person.displayName}
    </Link>
  ) : (
    <strong className={styles['person-summary__name']}>{person.displayName}</strong>
  );
  return (
    <span className={classNames(styles['person-summary'], className)}>
      <Avatar initials={person.initials} color={person.avatarColor} size={size} />
      <span className={styles['person-summary__text']}>
        {nameAddon ? (
          <span className={styles['person-summary__name-line']}>
            {nameElement}
            {nameAddon}
          </span>
        ) : (
          nameElement
        )}
        {person.jobTitle && (
          <span className={styles['person-summary__title']}>{person.jobTitle}</span>
        )}
        {children}
      </span>
    </span>
  );
}
