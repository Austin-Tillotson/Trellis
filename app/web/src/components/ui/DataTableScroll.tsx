import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import table from './DataTable.module.css';

type DataTableScrollProps = {
  /** Names the box for screen readers while it scrolls, e.g. the table's caption. */
  label: string;
  /** The table. */
  children: ReactNode;
};

/**
 * The box around a data table: when the table is wider than its card, it scrolls sideways inside
 * the box instead of widening the page. While it scrolls, the box is a named region in the tab
 * order (WCAG 2.1.1), so the hidden columns can be reached with the arrow keys in every browser,
 * even when the table has no links. When the table fits, it adds no tab stop and no landmark.
 */
export function DataTableScroll({ label, children }: DataTableScrollProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const check = () => setScrolls(box.scrollWidth > box.clientWidth);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(check);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={table['data-table-scroll']}
      {...(scrolls && { role: 'region', 'aria-label': label, tabIndex: 0 })}
    >
      {children}
    </div>
  );
}
