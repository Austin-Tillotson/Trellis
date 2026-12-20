// The sidebar's navigation, in one place. Adding a page to the nav means adding one entry here;
// which roles see it is decided here too (see navForRole and isVisibleTo).
import { CalendarDays, House, Megaphone, UserCog, Users, type LucideIcon } from 'lucide-react';
import type { Role } from '../../gql/graphql';
import { isVisibleTo } from '../../features/viewer/roles';

export type NavItem = {
  label: string;
  path: string;
  /** An icon from `lucide-react`. */
  icon: LucideIcon;
  /** Only these roles see the item. Leave out for everyone. */
  roles?: readonly Role[];
  /**
   * Which count to show at the right of the item, when it's above zero. The sidebar looks it up
   * in the viewer's data (see `NavBadgeKey`).
   */
  badgeKey?: NavBadgeKey;
};

/**
 * The counts a nav item can show. `pendingApprovals`: requests waiting on the viewer.
 * `unreadAnnouncements`: posts by others the viewer hasn't opened.
 */
export type NavBadgeKey = 'pendingApprovals' | 'unreadAnnouncements';

/** What a badge's count means, for its link's accessible name: "Time off, 3 waiting for approval". */
export const BADGE_TEXT: Readonly<Record<NavBadgeKey, (count: number) => string>> = {
  pendingApprovals: (count) => `${count} waiting for approval`,
  unreadAnnouncements: (count) => `${count} unread`,
};

export type NavSection = {
  id: string;
  /** Shown above the section's items. The first section has none. */
  label?: string;
  items: readonly NavItem[];
};

/**
 * Every nav item, by section. Phase 2 adds Employees, Time off and Announcements to the main
 * section, and Admin's Employees (2.5) for admins. Sections with nothing for the viewer aren't
 * shown.
 */
export const NAV_SECTIONS: readonly NavSection[] = [
  {
    id: 'main',
    items: [
      { label: 'Home', path: '/', icon: House },
      { label: 'Employees', path: '/employees', icon: Users },
      { label: 'Time off', path: '/time-off', icon: CalendarDays, badgeKey: 'pendingApprovals' },
      {
        label: 'Announcements',
        path: '/announcements',
        icon: Megaphone,
        badgeKey: 'unreadAnnouncements',
      },
    ],
  },
  { id: 'manage', label: 'Manage', items: [] },
  {
    id: 'admin',
    label: 'Admin',
    items: [{ label: 'Employees', path: '/admin/employees', icon: UserCog, roles: ['ADMIN'] }],
  },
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
