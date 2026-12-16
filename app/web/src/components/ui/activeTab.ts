// Which of a set of tabs is active for a path. Kept apart from Tabs.tsx, which exports only the
// component (so React Fast Refresh keeps working).
import type { LucideIcon } from 'lucide-react';
import { matchPath } from 'react-router';

export type TabItem = {
  label: string;
  /** Where the tab goes. May carry a search string (`/employees?q=nina`); only the path decides
      whether the tab is active. */
  to: string;
  /** An icon before the label, from `lucide-react`. */
  icon?: LucideIcon;
  /** Active only on exactly this path, not on paths below it. */
  end?: boolean;
  /**
   * A count after the label, e.g. requests waiting for approval. Shown only above zero, with
   * `label` as its text for screen readers ("3 waiting"), since a bare number says nothing.
   */
  count?: { value: number; label: string };
};

/** The path part of a link target: `/employees?q=a#b` gives `/employees`. */
export function pathOf(to: string): string {
  return to.split(/[?#]/, 1)[0] ?? to;
}

/**
 * Which item is active for `pathname`: of the items whose path matches it (or a path below it,
 * unless `end`), the one with the longest path. So on `/employees/org`, "Org chart"
 * (`/employees/org`) wins over "Directory" (`/employees`), while `/employees/<id>` still
 * belongs to "Directory".
 *
 * @returns The active item's index, or -1 if none matches.
 */
export function activeTabIndex(items: readonly TabItem[], pathname: string): number {
  let best = -1;
  let bestLength = -1;
  items.forEach((item, index) => {
    const path = pathOf(item.to);
    if (matchPath({ path, end: item.end ?? false }, pathname) && path.length > bestLength) {
      best = index;
      bestLength = path.length;
    }
  });
  return best;
}
