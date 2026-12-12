import type { ReactNode } from 'react';
import styles from './OrgChartCanvas.module.css';

type OrgChartCanvasProps = {
  /** Marks the canvas as loading for screen readers (`aria-busy`). */
  busy?: boolean;
  children: ReactNode;
};

/**
 * The bordered, dotted area the chart is drawn on. It scrolls both ways when the chart is bigger
 * than the window; narrower charts are centred. On phones it grows with the list instead, and the
 * page scrolls.
 */
export function OrgChartCanvas({ busy = false, children }: OrgChartCanvasProps) {
  return (
    <div className={styles['org-chart-canvas']} aria-busy={busy || undefined}>
      <div className={styles['org-chart-canvas__content']}>{children}</div>
    </div>
  );
}
