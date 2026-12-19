// The dashboard's widget registry. Each feature adds its widgets here (Phase 2: leave balance,
// announcements, approvals...); DashboardPage lays out whatever this holds, so it never changes
// when a widget is added. With none to show, the dashboard shows its "getting started" state.
import type { ComponentType } from 'react';
import type { Role } from '../../gql/graphql';
import { isVisibleTo } from '../viewer/roles';
import { ApprovalsWidget } from './widgets/ApprovalsWidget';
import { LatestAnnouncementsWidget } from './widgets/LatestAnnouncementsWidget';
import { MyTeamWidget } from './widgets/MyTeamWidget';
import { TimeOffStatsWidget } from './widgets/TimeOffStatsWidget';
import { UnreadAnnouncementsWidget } from './widgets/UnreadAnnouncementsWidget';
import { WhosOutWidget } from './widgets/WhosOutWidget';

export type DashboardWidget = {
  /** Unique and stable, e.g. 'leave-balance'. Used as the React key. */
  id: string;
  /** Where it goes: the stats row on top, or the main or side column below it. */
  area: 'stats' | 'main' | 'side';
  /** Position within its area, lowest first. */
  order: number;
  /** Only these roles see it, e.g. approvals: ['MANAGER', 'ADMIN']. Leave out for everyone. */
  roles?: readonly Role[];
  /** Renders the widget, loading its own data. */
  component: ComponentType;
};

/** Every dashboard widget. */
export const DASHBOARD_WIDGETS: readonly DashboardWidget[] = [
  { id: 'time-off-stats', area: 'stats', order: 10, component: TimeOffStatsWidget },
  // The stats row's fourth column, after Time off's three tiles.
  {
    id: 'unread-announcements',
    area: 'stats',
    order: 40,
    component: UnreadAnnouncementsWidget,
  },
  // Above Who's out.
  { id: 'latest-announcements', area: 'main', order: 10, component: LatestAnnouncementsWidget },
  { id: 'whos-out', area: 'main', order: 20, component: WhosOutWidget },
  // Above My team, for the people who decide requests.
  {
    id: 'approvals',
    area: 'side',
    order: 5,
    roles: ['MANAGER', 'ADMIN'],
    component: ApprovalsWidget,
  },
  // Everyone has a manager or a team (the CEO, both), so no role limit.
  { id: 'my-team', area: 'side', order: 10, component: MyTeamWidget },
];

export type WidgetLayout = Record<DashboardWidget['area'], DashboardWidget[]>;

/**
 * The widgets `role` can see, sorted into their areas in `order`. Role-restricted widgets are
 * left out while the role isn't known.
 */
export function arrangeWidgets(
  widgets: readonly DashboardWidget[],
  role: Role | undefined,
): WidgetLayout {
  const layout: WidgetLayout = { stats: [], main: [], side: [] };
  const visible = widgets
    .filter((widget) => isVisibleTo(widget.roles, role))
    .toSorted((a, b) => a.order - b.order);
  for (const widget of visible) layout[widget.area].push(widget);
  return layout;
}
