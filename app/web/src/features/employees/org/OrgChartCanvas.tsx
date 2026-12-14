import type { ReactNode, Ref } from 'react';
import styles from './OrgChartCanvas.module.css';

type OrgChartCanvasProps = {
  /** Marks the canvas as loading for screen readers (`aria-busy`). */
  busy?: boolean;
  /** The scrolling area, for centring a card and keeping the view steady while zooming. */
  ref?: Ref<HTMLDivElement>;
  /** Shown over the canvas rather than in it, so they don't scroll away (the legend). */
  overlays?: ReactNode;
  children: ReactNode;
};

/**
 * The bordered, dotted area the chart is drawn on. It scrolls both ways when the chart is bigger
 * than the window; narrower charts are centred. On phones it grows with the list instead, and the
 * page scrolls.
 */
export function OrgChartCanvas({ busy = false, ref, overlays, children }: OrgChartCanvasProps) {
  return (
    <div className={styles['org-chart-canvas']}>
      <div ref={ref} className={styles['org-chart-canvas__scroll']} aria-busy={busy || undefined}>
        <div className={styles['org-chart-canvas__content']}>{children}</div>
      </div>
      {overlays}
    </div>
  );
}
