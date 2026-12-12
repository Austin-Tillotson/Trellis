import { Skeleton } from '../../../components/ui/Skeleton';
import styles from './OrgTreeSkeleton.module.css';

/** How many placeholder cards each row has: a CEO, their reports, and a few of those's. */
const ROWS = [1, 3, 4];

/** Placeholder cards in three rows while the chart loads. Hidden from screen readers. */
export function OrgTreeSkeleton() {
  return (
    <>
      <p className="visually-hidden">Loading the org chart…</p>
      <div className={styles['org-tree-skeleton']} aria-hidden="true">
        {ROWS.map((count, row) => (
          <div key={row} className={styles['org-tree-skeleton__row']}>
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className={styles['org-tree-skeleton__card']}>
                <Skeleton shape="circle" width={28} />
                <span className={styles['org-tree-skeleton__text']}>
                  <Skeleton width="80%" height={12} />
                  <Skeleton width="60%" height={10} />
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
