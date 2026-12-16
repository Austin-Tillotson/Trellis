// The sidebar's navigation, in one place. Adding a page to the nav means adding one entry here;
// which roles see it is decided here too (see navForRole and isVisibleTo).
import { CalendarDays, House, Users, type LucideIcon } from 'lucide-react';
import type { Role } from '../../gql/graphql';
import { isVisibleTo } from '../../features/viewer/roles';

export type NavItem = {
  label: string;
  path: string;
  /** An icon from `lucide-react`. */
  icon: LucideIcon;
  /** Only these roles see the item. Leave out for everyone. */
  roles?: readonly Role[];
  /** A count shown at the right of the item, e.g. requests waiting for approval. */
  badge?: number;
};

export type NavSection = {
  id: string;
  /** Shown above the section's items. The first section has none. */
  label?: string;
  items: readonly NavItem[];
};

/**
 * Every nav item, by section. Phase 2 adds Employees now, then Time off and Announcements to the
 * main section, and fills Manage and Admin. Empty sections aren't shown.
 */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'main',
    items: [
      { label: 'Home', path: '/', icon: House },
      { label: 'Employees', path: '/employees', icon: Users },
      { label: 'Time off', path: '/time-off', icon: CalendarDays },
    ],
  },
  { id: 'manage', label: 'Manage', items: [] },
  { id: 'admin', label: 'Admin', items: [] },
];

/**
 * The nav a person with `role` sees: items for other roles removed, then empty sections removed.
 * While the role isn't known yet (the `me` query is loading), only items for everyone are shown.
 */
export function navForRole(
  role: Role | undefined,
  sections: readonly NavSection[] = NAV_SECTIONS,
): NavSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => isVisibleTo(item.roles, role)),
    }))
    .filter((section) => section.items.length > 0);
}
