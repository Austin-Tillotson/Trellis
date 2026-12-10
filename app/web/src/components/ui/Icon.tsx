import type { LucideIcon } from 'lucide-react';

type IconProps = {
  /** A Lucide icon component, e.g. `Calendar` from `lucide-react` (https://lucide.dev/icons). */
  icon: LucideIcon;
  /** Width and height in pixels. */
  size?: number;
  strokeWidth?: number;
  className?: string;
};

/**
 * A Lucide line icon in the current text colour, at Trellis's default size and stroke (16px,
 * 1.75), so every icon in the app looks the same. Decorative, so it's hidden from screen readers:
 * put the meaning in nearby text, or in an `aria-label` on the button around it.
 *
 * Import icons by name from `lucide-react` (`import { Calendar } from 'lucide-react'`); only the
 * ones imported end up in the build. When you use an icon for the first time, add it to
 * `ICONS_IN_USE` in `features/dev/UiSandbox.tsx`, so it can be checked at the default size.
 */
export function Icon({ icon: Glyph, size = 16, strokeWidth = 1.75, className }: IconProps) {
  return (
    <Glyph
      className={className}
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      focusable="false"
    />
  );
}
