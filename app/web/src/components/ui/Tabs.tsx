import { Link, useLocation } from 'react-router';
import { classNames } from '../../lib/classNames';
import { activeTabIndex, pathOf, type TabItem } from './activeTab';
import { Icon } from './Icon';
import styles from './Tabs.module.css';

type TabsProps = {
  /** Names the navigation for screen readers, e.g. "Employees views". */
  label: string;
  items: readonly TabItem[];
  className?: string;
};

/**
 * A row of underlined tabs that are links: each tab is its own URL, so this is navigation
 * (`<nav>` with `aria-current="page"` on the active link), not the ARIA tabs pattern. Back,
 * middle-click and shared links all work as they do for any link.
 *
 * Exactly one tab is active at a time (see `activeTabIndex`), which `NavLink` can't do
 * when one tab's path is inside another's, so plain `Link`s are marked here instead.
 */
export function Tabs({ label, items, className }: TabsProps) {
  const { pathname } = useLocation();
  const active = activeTabIndex(items, pathname);

  return (
    <nav aria-label={label} className={classNames(styles['tabs'], className)}>
      {items.map((item, index) => (
        <Link
          key={pathOf(item.to)}
          to={item.to}
          aria-current={index === active ? 'page' : undefined}
          className={classNames(
            styles['tabs__link'],
            index === active && styles['tabs__link--active'],
          )}
        >
          {item.icon && <Icon icon={item.icon} />}
          {item.label}
          {item.count && item.count.value > 0 && (
            <span className={styles['tabs__count']}>
              <span aria-hidden="true">{item.count.value}</span>
              <span className="visually-hidden">, {item.count.label}</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
