import type { CSSProperties } from 'react';
import { classNames } from '../../lib/classNames';
import styles from './Skeleton.module.css';

type SkeletonProps = {
  /** Any CSS width: `120` (pixels), `'60%'`. Defaults to the full width. */
  width?: CSSProperties['width'];
  /** Any CSS height. Defaults to one line of text; for a circle, the width. */
  height?: CSSProperties['height'];
  /** `line` (default) for text, `circle` for an avatar. */
  shape?: 'line' | 'circle';
  className?: string;
};

/**
 * A grey placeholder in the shape of content that's still loading, with a gentle shimmer that
 * stops under `prefers-reduced-motion`. Hidden from screen readers: announce loading elsewhere, for
 * example with `aria-busy` on the region being loaded.
 */
export function Skeleton({ width, height, shape = 'line', className }: SkeletonProps) {
  return (
    <span
      className={classNames(styles['skeleton'], styles[`skeleton--${shape}`], className)}
      style={{ width, height: height ?? (shape === 'circle' ? width : undefined) }}
      aria-hidden="true"
    />
  );
}
