import type { ReactNode, Ref } from 'react';
import { classNames } from '../../../lib/classNames';
import styles from './OrgChartCanvas.module.css';

type OrgChartCanvasProps = {
  /** Marks the canvas as loading for screen readers (`aria-busy`). */
  busy?: boolean;
  /** The scrolling area, for centring a card and keeping the view steady while zooming. */
  ref?: Ref<HTMLDivElement>;
  /** Shown over the canvas rather than in it, so they don't scroll away (the legend). */
  overlays?: ReactNode;
  /**
   * The person card is over the bottom-right corner: add scroll room on the right (on top of the
   * canvas's width, not out of it), so a card at the chart's right edge can still be scrolled out
   * from under it, while a chart that fits stays exactly where it was.
   */
  besideCard?: boolean;
  children: ReactNode;
};

/**
 * The bordered, dotted area the chart is drawn on. It scrolls both ways when the chart is bigger
 * than the window; narrower charts are centred. On phones it grows with the list instead, and the
 * page scrolls.
 */
export function OrgChartCanvas({
  busy = false,
  ref,
  overlays,
  besideCard = false,
  children,
}: OrgChartCanvasProps) {
  return (
    <div className={styles['org-chart-canvas']}>
      <div ref={ref} className={styles['org-chart-canvas__scroll']} aria-busy={busy || undefined}>
        <div
          className={classNames(
            styles['org-chart-canvas__content'],
            besideCard && styles['org-chart-canvas__content--beside-card'],
          )}
        >
          {children}
        </div>
      </div>
      {overlays}
    </div>
  );
}
