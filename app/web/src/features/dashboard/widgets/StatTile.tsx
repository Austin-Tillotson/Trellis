import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../../components/ui/Icon';
import { Skeleton } from '../../../components/ui/Skeleton';
import { classNames } from '../../../lib/classNames';
import styles from './StatTile.module.css';

type StatTileProps = {
  /** Where the whole tile goes. */
  to: string;
  icon: LucideIcon;
  /** What the number is, e.g. "Vacation left". */
  label: string;
  /** The big number and its unit, e.g. "12.5" and " of 20 days". */
  value?: ReactNode;
  /** A line under the value, e.g. a meter or "Next: Dec 22 – Jan 2". */
  children?: ReactNode;
  /** The accent look, for the tile that starts something (Request time off). */
  highlight?: boolean;
};

/**
 * One tile in the dashboard's stats row: a label with an icon, a big value and a line under it.
 * The whole tile is a link, so its text is the link's name.
 */
export function StatTile({ to, icon, label, value, children, highlight = false }: StatTileProps) {
  return (
    <Link
      to={to}
      className={classNames(styles['stat-tile'], highlight && styles['stat-tile--highlight'])}
    >
      <span className={styles['stat-tile__label']}>
        <Icon icon={icon} size={14} />
        {label}
      </span>
      {value !== undefined && <span className={styles['stat-tile__value']}>{value}</span>}
      {children && <span className={styles['stat-tile__meta']}>{children}</span>}
    </Link>
  );
}

/** A placeholder in a tile's shape while its numbers load. Hidden from screen readers. */
export function StatTileSkeleton() {
  return (
    <span className={styles['stat-tile']} aria-hidden="true">
      <Skeleton width={96} height={12} />
      <Skeleton width={120} height={26} />
      <Skeleton width={140} height={10} />
    </span>
  );
}
